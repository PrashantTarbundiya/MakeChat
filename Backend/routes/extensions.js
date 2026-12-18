import express from 'express';
import multer from 'multer';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';
import { authenticate } from '../middleware/auth.js';
import { Skill, Connector, McpServer, ToolExecutionLog } from '../models/extensions.js';
import Chat from '../models/Chat.js';
import { builtins, normalizeSkill, parseSkill, exportSkill, compile } from '../services/skillResolver.js';
import { appAvailability, appConfig, appKey, returnOrigin, tokenApps } from '../services/appDirectory.js';
import {
  prepareSource,
  sourceModel,
  publicSource,
  storeSource,
  getSource,
  blueprint,
} from '../services/sourceStore.js';
import { discover, parseMcpConfig } from '../services/mcpManager.js';
import { openApi, introspect } from '../services/importers.js';
import { authHeaders } from '../services/connectorRegistry.js';
import {
  callback,
  currentSecret,
  startOAuth,
  finishOAuth,
  appReturn,
  completeApp,
} from '../services/oauth.js';
import { chatPreferences } from '../services/chatPreferences.js';
import { invoke } from '../services/toolRunner.js';
import { nonce, digest, vaultReady } from '../utils/crypto.js';
import { guardedFetch } from '../utils/ssrfGuard.js';

const pdf = createRequire(import.meta.url)('pdf-parse');
const router = express.Router();
const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    const message =
      err.code === 11000
        ? req.path === '/skills' ? 'That slash command is already in use. Choose another.' : 'That name is in use.'
        : err.name === 'ZodError'
          ? 'Check field ' + err.issues[0].path.join('.')
          : err.expose || err.message?.startsWith('Configure CONNECTOR')
            ? err.message
            : 'Operation failed. Check settings, credentials and access.';
    res.status(400).json({ error: message });
  }
};

router.get('/oauth/callback', async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  try {
    const target = await appReturn(req.query);
    if (target) return res.redirect(303, target);
    await finishOAuth(req.query.state, req.query.code);
    res.type('text').send('Connected. Close this window and refresh Extensions.');
  } catch {
    res.status(400).type('text').send('Connection failed or expired. Start again from MakeChat.');
  }
});
router.use(authenticate);
router.post(
  '/apps/:key/connect',
  wrap(async ({ userId, params: { key }, body, headers }) => {
    const origin = returnOrigin(headers.origin);
    if (appAvailability(callback(origin))[key] !== true) throw new Error('App unavailable');
    const source = body.id ? await getSource(body.id, userId) : prepareSource(appConfig(key), userId);
    if (appKey(source) !== key) throw new Error('App mismatch');
    const url = await startOAuth(source, { key, origin, create: !body.id });
    return { url };
  }),
);
router.post(
  '/apps/:key/token',
  wrap(async ({ userId, params: { key }, body }) => {
    if (!tokenApps.has(key)) throw new Error('Token login not supported for this app');
    if (!vaultReady())
      throw new Error('Configure CONNECTOR_ENCRYPTION_KEY on the backend to store credentials.');
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token || token.length > 4096) {
      throw Object.assign(new Error('Enter a valid access token.'), { expose: true });
    }
    let account = '';
    if (key === 'github') {
      try {
        const res = await guardedFetch('https://api.github.com/user', {
          headers: {
            accept: 'application/vnd.github+json',
            authorization: 'Bearer ' + token,
            'user-agent': 'MakeChat/1.0',
            'x-github-api-version': '2022-11-28',
          },
        });
        if (!res.ok) {
          await res.body?.cancel();
          throw Object.assign(new Error(`GitHub rejected this token (HTTP ${res.status}).`), {
            expose: true,
          });
        }
        const profile = await res.json();
        account = profile?.login ? '@' + profile.login : '';
      } catch (err) {
        if (err.expose) throw err;
        throw Object.assign(new Error('Could not verify GitHub token. Check network and token scopes.'), {
          expose: true,
        });
      }
    } else if (key === 'slack') {
      try {
        const res = await guardedFetch('https://slack.com/api/auth.test', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            authorization: 'Bearer ' + token,
          },
        });
        const info = await res.json();
        if (!res.ok || info?.ok !== true) {
          throw Object.assign(
            new Error(`Slack rejected this token${info?.error ? ': ' + String(info.error) : ''}.`),
            { expose: true },
          );
        }
        account = [info.user, info.team].filter(Boolean).join(' · ');
      } catch (err) {
        if (err.expose) throw err;
        throw Object.assign(new Error('Could not verify Slack token. Check network and token.'), {
          expose: true,
        });
      }
    }
    const existing = body.id
      ? await getSource(String(body.id), userId)
      : await Connector.findOne({ userId, kind: 'builtin', provider: key }).select('+encrypted').lean();
    if (existing && appKey(existing) !== key) throw new Error('App mismatch');
    const base = appConfig(key);
    const saved = await storeSource(
      {
        ...base,
        enabled: existing ? existing.enabled : true,
        policy: existing?.policy || base.policy,
        disabledTools: existing?.disabledTools || [],
        credentials: { value: token },
      },
      userId,
      existing || undefined,
    );
    return { ...saved, account };
  }),
);
router.post(
  '/apps/complete',
  wrap(({ userId, body }) => completeApp(userId, body.receipt)),
);
router.get(
  '/',
  wrap(async ({ userId, query, headers }) => {
    const oauthCallback = query.full ? callback(headers.origin) : undefined;
    const skillFields = query.full
      ? 'data'
      : 'data.name data.slug data.description data.icon data.variables data.triggers data.enabledByDefault';
    const sourceFields = query.full
      ? ''
      : 'name kind provider config.auth config.url config.transport config.oauth.clientId enabled disabledTools catalog.prompts catalog.resources';
    const [skills, connectors, servers, chat] = await Promise.all([
      Skill.find({ userId }).select(skillFields).lean(),
      Connector.find({ userId }).select(sourceFields).lean(),
      McpServer.find({ userId }).select(sourceFields).lean(),
      query.chatId && typeof query.chatId === 'string'
        ? Chat.findOne({ _id: query.chatId, userId })
            .select('activeSkills enabledMcpIds enabledConnectorIds toolsEnabled alwaysAllowedTools')
            .lean()
        : null,
    ]);
    const all = [...builtins, ...skills.map((s) => ({ ...s.data, _id: s._id }))];
    const sources = [...connectors, ...servers].map((source) => ({
      ...publicSource(source),
      app: appKey(source),
    }));
    return {
      skills: query.full
        ? all
        : all.map(({ name, slug, description, icon, variables, triggers, enabledByDefault }) => ({
            name,
            slug,
            description,
            icon,
            variables,
            triggers,
            enabledByDefault,
          })),
      sources: query.full
        ? sources
        : sources.map(({ _id, name, kind, app, enabled, catalog, disabledTools }) => ({
            _id,
            app,
            name,
            kind,
            enabled,
            disabledTools,
            catalog: { prompts: catalog?.prompts, resources: catalog?.resources },
          })),
      chat,
      vault: vaultReady(),
      apps: query.full ? appAvailability(oauthCallback) : undefined,
      oauthCallback,
    };
  }),
);
router.get(
  '/logs',
  wrap(({ userId }) => ToolExecutionLog.find({ userId }).sort({ createdAt: -1 }).limit(100).lean()),
);
router.put(
  '/chat/:id',
  wrap(async ({ userId, params, body }) => {
    const change = chatPreferences(body);
    if (body.revoke === true) change.alwaysAllowedTools = [];
    const result = await Chat.updateOne({ _id: params.id, userId }, { $set: change });
    if (!result.matchedCount) throw new Error('Missing chat');
    return { ok: true };
  }),
);

router.post(
  '/skills/import',
  wrap(({ body }) => parseSkill(body.text)),
);
router.post(
  '/skills/export',
  wrap(({ body }) => ({ text: exportSkill(body) })),
);
router.post(
  '/skills/preview',
  wrap(({ body }) => ({ text: compile(normalizeSkill(body.skill), body.values) })),
);
router.post(
  '/skills',
  wrap(async ({ userId, body }) => {
    const data = normalizeSkill(body);
    if (builtins.some((b) => b.slug === data.slug)) throw Object.assign(new Error('That command is built in. Choose a different command.'), { expose: true });
    const row = body._id ? await Skill.findOne({ _id: String(body._id), userId }) : new Skill({ userId });
    if (!row) throw new Error('Skill missing');
    if (row.data) row.versions = [row.data, ...row.versions].slice(0, 5);
    row.slug = data.slug;
    row.data = data;
    await row.save();
    return { ...data, _id: row._id };
  }),
);
router.get(
  '/skills/:id/versions',
  wrap(async ({ userId, params }) => (await Skill.findOne({ _id: params.id, userId }).lean()).versions),
);
router.delete(
  '/skills/:id',
  wrap(({ userId, params }) => Skill.deleteOne({ _id: params.id, userId })),
);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3000000, files: 1 } });
router.post(
  '/reference',
  upload.single('file'),
  wrap(async ({ file }) => {
    let text;
    const ext = file.originalname.split('.').pop().toLowerCase();
    if (ext === 'pdf') text = (await pdf(file.buffer, { max: 40 })).text;
    else if (ext === 'docx') text = (await mammoth.extractRawText({ buffer: file.buffer })).value;
    else if (['txt', 'md'].includes(ext)) text = file.buffer.toString('utf8');
    else throw new Error('Unsupported type');
    return { text: text.slice(0, 16000), truncated: text.length > 16000 };
  }),
);

router.post(
  '/openapi',
  wrap(async ({ body }) => {
    const spec = body.url ? await (await guardedFetch(body.url)).text() : body.text;
    if (typeof spec !== 'string' || spec.length > 1000000) throw new Error('Invalid specification');
    return openApi(spec);
  }),
);
router.post(
  '/mcp/import',
  wrap(async ({ body, userId }) => {
    const list = parseMcpConfig(body, userId);
    const created = [];
    for (const row of list) created.push(await storeSource(row, userId));
    return created;
  }),
);
router.post(
  '/sources',
  wrap(async ({ userId, body }) =>
    storeSource(body, userId, body._id ? await getSource(String(body._id), userId) : undefined),
  ),
);
router.delete(
  '/sources/:id',
  wrap(async ({ userId, params }) => {
    const source = await getSource(params.id, userId);
    return sourceModel(source.kind).deleteOne({ _id: params.id, userId });
  }),
);
router.get(
  '/sources/:id/export',
  wrap(async ({ userId, params }) => blueprint(await getSource(params.id, userId))),
);
router.post(
  '/sources/:id/oauth',
  wrap(async ({ userId, params, headers }) => ({
    url: await startOAuth(await getSource(params.id, userId), undefined, returnOrigin(headers.origin)),
  })),
);
router.post(
  '/sources/:id/sync',
  wrap(async ({ userId, params }) => {
    const source = await getSource(params.id, userId);
    const secret = await currentSecret(source);
    if (source.kind === 'graphql')
      return { actions: await introspect(source.config.url, authHeaders(source.config, secret)) };
    if (!['remote', 'stdio'].includes(source.kind)) throw new Error('Not remote');
    const catalog = await discover(source, secret);
    const synced = await McpServer.updateOne(
      {
        _id: source._id,
        userId,
        revision: source.revision,
        $or: [{ refreshUntil: null }, { refreshUntil: { $lte: new Date() } }],
      },
      { $set: { catalog, status: 'ready', lastSyncedAt: new Date() }, $inc: { revision: 1 } },
    );
    if (!synced.matchedCount) throw new Error('Source changed');
    return catalog;
  }),
);
router.post(
  '/sources/:id/test',
  wrap(async ({ userId, params, body }) => {
    const source = await getSource(params.id, userId);
    const tool = source.catalog?.tools.find((t) => t.name === body.name);
    if (!tool || body.confirm !== true) throw new Error('Explicit confirmation required');
    return { text: await invoke(source, tool, body.args || {}, null) };
  }),
);
router.post(
  '/sources/:id/expose',
  wrap(async ({ userId, params, body }) => {
    const token = 'mc_mcp_' + nonce();
    const expose = body.expose === true;
    const result = await McpServer.updateOne(
      { _id: params.id, userId, kind: 'hosted' },
      { $set: { exposed: expose, tokenHash: expose ? digest(token) : null } },
    );
    if (!result.matchedCount) throw new Error('Unknown server');
    return { token: expose ? token : null, path: '/api/mcp/hosted/' + params.id };
  }),
);
export default router;
