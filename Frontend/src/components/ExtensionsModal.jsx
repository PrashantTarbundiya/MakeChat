import { useCallback, useEffect, useState, useRef } from 'react';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  Blocks,
  Plus,
  X,
  RefreshCw,
  ExternalLink,
  LayoutGrid,
  Activity,
  BookOpen,
  SlidersHorizontal,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { extensionApi as api, toggle } from '../utils/extensions';
import { prepareSkill, skillCommand } from '../utils/skillDraft';
import { AppDirectory } from './AppDirectory';
import './extensions.css';
import './apps.css';

const types = {
  builtin: 'Service',
  rest: 'REST / OpenAPI',
  webhook: 'Webhook',
  graphql: 'GraphQL',
  database: 'Read-only database',
  remote: 'Remote MCP',
  stdio: 'Local stdio',
  hosted: 'Hosted MCP',
};
const services = ['github', 'google', 'notion', 'slack', 'linear'];
const fresh = {
  name: '',
  slug: '',
  category: 'Custom',
  icon: '✦',
  description: '',
  instructions: '',
  triggers: [],
  variables: [],
  bindings: [],
  references: [],
};
const actionTemplate = {
  name: '',
  method: 'GET',
  path: '',
  description: '',
  readOnly: false,
  inputSchema: { type: 'object', properties: {} },
};
const tabs = ['Apps', 'Skills', 'Activity', 'Advanced'];
const tabIcons = { Apps: LayoutGrid, Skills: BookOpen, Activity, Advanced: SlidersHorizontal };
const advancedTabs = ['MCP servers', 'Connectors', 'Studio'];
const serviceNames = {
  github: 'GitHub',
  google: 'Google Workspace',
  notion: 'Notion',
  slack: 'Slack',
  linear: 'Linear',
};
const optionLabels = {
  ask_all: 'Ask before every tool call',
  ask_write: 'Ask before changes and unverified tools',
  none: 'None',
  bearer: 'Bearer token',
  headers: 'Custom headers',
  header: 'API key in header',
  query: 'API key in URL',
  basic: 'Basic authentication',
  oauth: 'OAuth',
  http: 'Streamable HTTP',
  sse: 'Server-sent events',
};

function download(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function Field({ label, value, change, options, lines, placeholder, secret, disabled }) {
  const attrs = { value: value ?? '', onChange: (e) => change(e.target.value), placeholder, disabled };
  return (
    <label className="ext-field">
      {label}
      {options ? (
        <select {...attrs}>
          {options.map((o) => (
            <option key={o} value={o}>
              {optionLabels[o] || o}
            </option>
          ))}
        </select>
      ) : lines ? (
        <textarea {...attrs} rows={lines} />
      ) : (
        <input type={secret ? 'password' : 'text'} autoComplete="off" {...attrs} />
      )}
    </label>
  );
}
function Check({ label, value, change }) {
  return (
    <label className="flex gap-2 items-center py-1">
      <input type="checkbox" checked={!!value} onChange={() => change(!value)} />
      {label}
    </label>
  );
}
function JsonEditor({ label, value, apply }) {
  const [text, setText] = useState(null);
  const [error, setError] = useState('');
  return (
    <>
      <Field
        label={label}
        lines={5}
        value={text ?? JSON.stringify(value, null, 2)}
        change={(v) => {
          setText(v);
          try {
            apply(JSON.parse(v));
            setError('');
          } catch {
            setError('Invalid JSON. Fix before saving.');
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function AddDocument({ done, run }) {
  return (
    <label className="ext-field">
      Add reference · PDF, Word, TXT or Markdown
      <input
        type="file"
        accept=".pdf,.docx,.md,.txt"
        onChange={(e) => {
          const file = e.target.files[0];
          if (!file) return;
          const data = new FormData();
          data.append('file', file);
          run(async () => {
            const ref = await api('/reference', data);
            if (ref.truncated) toast('Using the first 16,000 characters.');
            done(ref.text);
          });
        }}
      />
    </label>
  );
}

function SkillEditor({ draft, setDraft, sources, run }) {
  const [preview, setPreview] = useState('');
  const [history, setHistory] = useState([]);
  const [values, setValues] = useState({});
  const patch = (update) => setDraft({ ...draft, ...update });
  const variables = [...new Set([...draft.instructions.matchAll(/\{\{([a-z][\w-]*)\}\}/g)].map((m) => m[1]))];
  const bind = (id, label) => (
    <Check
      key={id}
      label={label}
      value={draft.bindings.includes(id)}
      change={() => patch({ bindings: toggle(draft.bindings, id) })}
    />
  );
  return (
    <>
      <div className="ext-grid">
        {['name', 'slug', 'category', 'icon', 'description'].map((key) => (
          <Field
            key={key}
            label={key === 'slug' ? 'Slash command (optional)' : key}
            placeholder={key === 'slug' ? skillCommand({ name: draft.name }) || 'Generated from name' : undefined}
            value={draft[key]}
            change={(v) => patch({ [key]: v })}
          />
        ))}
        <Field
          label="Suggest when text includes"
          value={draft.triggers.join(',')}
          placeholder="issues,release"
          change={(v) => patch({ triggers: v.split(',') })}
        />
      </div>
      {skillCommand(draft) && <p>Run in chat with <code>/{skillCommand(draft)}</code></p>}
      <Field
        label="Instructions · Markdown"
        value={draft.instructions}
        lines={7}
        placeholder="Write a {{tone}} summary of {{repo}}."
        change={(instructions) =>
          patch({
            instructions,
            variables: [
              ...new Set([...instructions.matchAll(/\{\{([a-z][\w-]*)\}\}/g)].map((m) => m[1])),
            ].map((key) => draft.variables.find((v) => v.key === key) || { key, defaultValue: '' }),
          })
        }
      />
      {variables.map((key) => (
        <div className="ext-grid" key={key}>
          <Field
            label={key + ' default'}
            value={draft.variables.find((v) => v.key === key)?.defaultValue}
            change={(v) =>
              patch({
                variables: draft.variables.map((item) =>
                  item.key === key ? { ...item, defaultValue: v } : item,
                ),
              })
            }
          />
          <Field
            label={key + ' preview value'}
            value={values[key]}
            change={(v) => setValues({ ...values, [key]: v })}
          />
        </div>
      ))}
      <Check
        label="Apply automatically to every text chat"
        value={draft.enabledByDefault}
        change={(enabledByDefault) => patch({ enabledByDefault })}
      />
      <details>
        <summary>References · {draft.references.length}</summary>
        {draft.references.map((r, i) => (
          <div key={i}>
            <Field
              label={'Reference ' + (i + 1)}
              value={r}
              lines={3}
              change={(v) => patch({ references: draft.references.map((s, j) => (i === j ? v : s)) })}
            />
            <button onClick={() => patch({ references: draft.references.filter((_, j) => i !== j) })}>
              Remove reference
            </button>
          </div>
        ))}
        <button onClick={() => patch({ references: [...draft.references, ''] })}>Add text</button>
        <AddDocument run={run} done={(text) => patch({ references: [...draft.references, text] })} />
      </details>
      <details>
        <summary>Bound sources and actions · {draft.bindings.length}</summary>
        <p>Bindings activate a source for this skill even with Tools off. Approval policies still apply.</p>
        {sources.map((s) => (
          <div key={s._id}>
            {bind(s._id, s.name)}
            <div className="ml-5">{s.catalog?.tools.map((t) => bind(s._id + ':' + t.name, t.name))}</div>
          </div>
        ))}
      </details>
      <div className="ext-row">
        <button
          onClick={() =>
            run(async () => setPreview((await api('/skills/preview', { skill: prepareSkill(draft), values })).text))
          }
        >
          Preview instructions
        </button>
        <button
          onClick={() => run(async () => download('SKILL.md', (await api('/skills/export', prepareSkill(draft))).text))}
        >
          Export SKILL.md
        </button>
        {draft._id && (
          <button
            onClick={() => run(async () => setHistory(await api('/skills/' + draft._id + '/versions')))}
          >
            Last five edits
          </button>
        )}
      </div>
      {preview && <pre>{preview}</pre>}
      {history.map((v, i) => (
        <button key={i} onClick={() => setDraft({ ...v, _id: draft._id })}>
          Restore {v.name} · {i + 1} edits ago
        </button>
      ))}
    </>
  );
}

function ActionDetails({ initialOpen, children }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {children}
    </details>
  );
}

function Actions({ config, patch, studio, run, choices, setChoices }) {
  const [spec, setSpec] = useState('');
  const [revision, setRevision] = useState(0);
  const rows = config.actions || [];
  const update = (i, delta) => patch({ actions: rows.map((r, j) => (i === j ? { ...r, ...delta } : r)) });
  return (
    <>
      <details>
        <summary>Import OpenAPI 3</summary>
        <Field label="Paste JSON, YAML or an HTTPS URL" value={spec} change={setSpec} lines={4} />
        <button
          onClick={() =>
            run(async () => {
              const { url, actions } = await api(
                '/openapi',
                spec.trim().startsWith('https://') ? { url: spec.trim() } : { text: spec },
              );
              if (url) patch({ url });
              setChoices(actions);
            })
          }
        >
          Read endpoints
        </button>
      </details>
      {choices.length > 0 && (
        <div className="max-h-52 overflow-auto">
          <p>Choose operations, then save the source.</p>
          {choices.map((action, i) => (
            <Check
              key={i}
              label={action.method + ' ' + action.name}
              value={rows.some((r) => r.name === action.name)}
              change={(checked) =>
                patch({ actions: checked ? [...rows, action] : rows.filter((r) => r.name !== action.name) })
              }
            />
          ))}
        </div>
      )}
      {rows.map((a, i) => (
        <ActionDetails key={`${revision}-${i}`} initialOpen={!a.name}>
          <summary>
            {a.name || 'New action'} · {a.code !== undefined ? 'JavaScript' : a.method}
          </summary>
          <div className="ext-grid">
            <Field label="Action name" value={a.name} change={(name) => update(i, { name })} />
            <Field
              label="Description"
              value={a.description}
              change={(description) => update(i, { description })}
            />
          </div>
          {a.code !== undefined ? (
            <Field
              label="Isolated JavaScript · return JSON using input"
              lines={5}
              value={a.code}
              change={(code) => update(i, { code })}
            />
          ) : (
            <>
              <div className="ext-grid">
                <Field
                  label="Method"
                  options={['GET', 'POST', 'PATCH', 'PUT', 'DELETE']}
                  value={a.method}
                  change={(method) => update(i, { method })}
                />
                <Field
                  label="Path template"
                  value={a.path}
                  placeholder="/orders/{{id}}"
                  change={(path) => update(i, { path })}
                />
              </div>
              <Field
                label="Response field path"
                value={a.pick}
                placeholder="data.items"
                change={(pick) => update(i, { pick })}
              />
              <Field
                label="GraphQL operation (optional)"
                value={a.query}
                change={(query) => update(i, { query })}
                lines={2}
              />
              <Check
                label="Read only · GET or GraphQL query"
                value={a.readOnly}
                change={(readOnly) => update(i, { readOnly })}
              />
            </>
          )}
          <JsonEditor
            label="Input JSON schema"
            value={a.inputSchema}
            apply={(inputSchema) => update(i, { inputSchema })}
          />
          <button
            onClick={() => {
              setRevision((rev) => rev + 1);
              patch({ actions: rows.filter((_, j) => j !== i) });
            }}
          >
            Remove action
          </button>
        </ActionDetails>
      ))}
      <div className="ext-row">
        <button onClick={() => patch({ actions: [...rows, actionTemplate] })}>Add HTTP action</button>
        {studio && (
          <button
            onClick={() =>
              patch({ actions: [...rows, { ...actionTemplate, code: 'return { result: input };' }] })
            }
          >
            Add JS transform
          </button>
        )}
      </div>
    </>
  );
}

function SourceEditor({ draft, setDraft, run, refresh }) {
  const [choices, setChoices] = useState([]);
  const [args, setArgs] = useState('{}');
  const [name, setName] = useState('');
  const [output, setOutput] = useState('');
  const [token, setToken] = useState('');
  const { kind, config, credentials: secret = {}, _id: id, catalog } = draft;
  const patch = (change) => setDraft({ ...draft, config: { ...config, ...change } });
  const changeSecret = (update) => setDraft({ ...draft, credentials: { ...secret, ...update } });
  const path = '/sources/' + id;
  const studio = kind === 'hosted';
  const remote = ['remote', 'stdio'].includes(kind);
  const actions = catalog?.tools || [];
  const oauth = id && (kind === 'builtin' || config.auth === 'oauth');
  const isHTTP = ['rest', 'graphql', 'hosted', 'remote'].includes(kind);
  const textItems = (key) => (
    <details>
      <summary>
        {key} · {config[key]?.length || 0}
      </summary>
      {(config[key] || []).map((entry, i) => {
        const update = (change) =>
          patch({ [key]: config[key].map((r, j) => (i === j ? { ...r, ...change } : r)) });
        return (
          <div key={i}>
            <Field label="Name" value={entry.name} change={(name) => update({ name })} />
            <Field
              lines={4}
              label={key === 'prompts' ? 'Template with {{variables}}' : 'Text or JSON'}
              value={entry.text}
              change={(text) => update({ text })}
            />
            {key === 'resources' && <AddDocument run={run} done={(text) => update({ text })} />}
            <button onClick={() => patch({ [key]: config[key].filter((_, j) => j !== i) })}>Remove</button>
          </div>
        );
      })}
      <button onClick={() => patch({ [key]: [...(config[key] || []), { name: '', text: '' }] })}>
        Add {key.slice(0, -1)}
      </button>
    </details>
  );
  return (
    <>
      <div className="ext-grid">
        <Field label="Name" value={draft.name} change={(name) => setDraft({ ...draft, name })} />
        <Field
          label="Approval policy"
          options={['ask_all', 'ask_write']}
          value={draft.policy}
          change={(policy) => setDraft({ ...draft, policy })}
        />
      </div>
      <p>Unverified remote tools always require approval unless you grant access in this chat.</p>
      <Check
        label="Available when Tools is on"
        value={draft.enabled}
        change={(enabled) => setDraft({ ...draft, enabled })}
      />
      {isHTTP && (
        <>
          <Field
            label={studio ? 'Base URL for HTTP actions' : 'HTTPS endpoint'}
            placeholder="https://api.example.com"
            value={config.url}
            change={(url) => patch({ url })}
          />
          {kind === 'remote' && (
            <Field
              label="Transport"
              options={['http', 'sse']}
              value={config.transport}
              change={(transport) => patch({ transport })}
            />
          )}
          <Field
            label="Authentication"
            options={['none', 'bearer', 'header', 'query', 'basic', 'headers', ...(studio ? [] : ['oauth'])]}
            value={config.auth}
            change={(auth) => patch({ auth })}
          />
          {['query', 'header'].includes(config.auth) && (
            <Field label="Key name" value={config.keyName} change={(keyName) => patch({ keyName })} />
          )}
          {config.auth === 'headers' && (
            <JsonEditor
              label="Private headers · enter JSON"
              value={{}}
              apply={(headers) => changeSecret({ headers })}
            />
          )}
          {config.auth === 'oauth' && (
            <details>
              <summary>
                Custom OAuth endpoints {kind === 'remote' ? '· leave empty for discovery' : ''}
              </summary>
              {['clientId', 'authorize', 'token', 'scopes'].map((k) => (
                <Field
                  key={k}
                  label={k}
                  value={config.oauth?.[k]}
                  change={(v) => patch({ oauth: { scopes: '', ...config.oauth, [k]: v } })}
                />
              ))}
              <Field
                label="Client secret"
                secret
                value={secret.clientSecret}
                change={(clientSecret) => changeSecret({ clientSecret })}
              />
            </details>
          )}
        </>
      )}
      {(['basic', 'query', 'header', 'bearer'].includes(config.auth) ||
        ['builtin', 'webhook'].includes(kind)) && (
        <Field
          label={
            kind === 'webhook'
              ? 'Private webhook URL'
              : config.auth === 'basic'
                ? 'username:password'
                : 'Access token or API key'
          }
          placeholder={draft.hasSecret ? 'Saved · leave empty to keep' : 'Enter credential'}
          secret
          value={secret.value}
          change={(value) => changeSecret({ value })}
        />
      )}
      {kind === 'webhook' && (
        <Field
          label="Optional HMAC signing key"
          secret
          value={secret.signingKey}
          change={(signingKey) => changeSecret({ signingKey })}
        />
      )}
      {['database', 'stdio'].includes(kind) && (
        <Field
          label="Operator-approved profile name"
          value={config.profile}
          change={(profile) => patch({ profile })}
        />
      )}
      {['rest', 'graphql', 'hosted'].includes(kind) && (
        <Actions {...{ config, patch, studio, run, choices, setChoices }} />
      )}
      {studio && (
        <>
          {textItems('resources')}
          {textItems('prompts')}
        </>
      )}
      {!id && <p>Save first to test actions, discover tools or authorize an account.</p>}
      {id && (
        <>
          <div className="ext-row">
            {oauth && (
              <button
                onClick={() => {
                  const popup = window.open('about:blank', '_blank', 'width=620,height=720');
                  if (!popup) return toast.error('Allow popups for this page.');
                  popup.opener = null;
                  run(async () => {
                    try {
                      popup.location.href = (await api(path + '/oauth', {})).url;
                    } catch (error) {
                      popup.close();
                      throw error;
                    }
                  });
                }}
              >
                <ExternalLink size={14} /> Connect OAuth
              </button>
            )}
            {(remote || kind === 'graphql') && (
              <button
                onClick={() =>
                  run(async () => {
                    const result = await api(path + '/sync', {});
                    if (remote) {
                      setDraft({ ...draft, catalog: result });
                      await refresh();
                    } else setChoices(result.actions);
                  })
                }
              >
                {remote ? 'Sync server' : 'Discover GraphQL'}
              </button>
            )}
            {!remote && (
              <button
                onClick={() =>
                  run(async () =>
                    download('connector.json', JSON.stringify(await api(path + '/export'), null, 2)),
                  )
                }
              >
                Export blueprint
              </button>
            )}
          </div>
          {studio && (
            <details>
              <summary>Hosted endpoint · {draft.exposed ? 'Exposed' : 'Private'}</summary>
              <p>Exposes enabled read actions, resources and prompts. Saving edits revokes the key.</p>
              <button
                onClick={() =>
                  run(async () => {
                    if (
                      !draft.exposed &&
                      !window.confirm(
                        'Allow token holders to read this server’s resources, prompts and read actions?',
                      )
                    )
                      return;
                    const result = await api(path + '/expose', { expose: !draft.exposed });
                    setToken(
                      result.token ? import.meta.env.VITE_API_URL + result.path + '\n' + result.token : '',
                    );
                    setDraft({ ...draft, exposed: !draft.exposed });
                    await refresh();
                  })
                }
              >
                {draft.exposed ? 'Revoke endpoint' : 'Expose and issue token'}
              </button>
              {token && (
                <>
                  <p>Copy this key now. It is shown once.</p>
                  <pre>{token}</pre>
                </>
              )}
            </details>
          )}
          {catalog && (
            <details>
              <summary>Tools ({actions.length}), resources and prompts</summary>
              {actions.map((tool) => (
                <Check
                  key={tool.name}
                  label={tool.name + (tool.readOnly ? ' · Read' : ' · Confirm')}
                  value={!draft.disabledTools.includes(tool.name)}
                  change={() => setDraft({ ...draft, disabledTools: toggle(draft.disabledTools, tool.name) })}
                />
              ))}
              {catalog.resources?.map((r) => (
                <p key={r.uri}>
                  {'@'}
                  {r.name}
                </p>
              ))}
              {catalog.prompts?.map((p) => (
                <p key={p.name}>/{p.name}</p>
              ))}
            </details>
          )}
          {!!actions.length && (
            <details>
              <summary>Test saved action</summary>
              <Field
                label="Tool"
                options={actions.map((a) => a.name)}
                value={name || actions[0].name}
                change={setName}
              />
              <Field label="Sample arguments · JSON" value={args} lines={4} change={setArgs} />
              <button
                onClick={() =>
                  run(async () => {
                    const selected = name || actions[0].name;
                    if (
                      !window.confirm(
                        'Execute the saved ' +
                          selected +
                          ' action now? This may change external data.\n' +
                          args,
                      )
                    )
                      return;
                    setOutput(
                      (await api(path + '/test', { name: selected, args: JSON.parse(args), confirm: true }))
                        .text,
                    );
                  })
                }
              >
                Run test
              </button>
              {output && <pre>{output}</pre>}
            </details>
          )}
        </>
      )}
    </>
  );
}

export default function ExtensionsModal({ ext, chatId }) {
  const [data, setData] = useState({ skills: [], sources: [], logs: [] });
  const [tab, setTab] = useState('Apps');
  const [connecting, setConnecting] = useState(false);
  const advanced = advancedTabs.includes(tab);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveCount, setSaveCount] = useState(0);
  const [paste, setPaste] = useState('');
  const [problem, setProblem] = useState('');
  const dialog = useRef(null);
  const reduced = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const close = (event) => {
    event.preventDefault();
    if (reduced || !dialog.current?.getAnimations) {
      dialog.current?.close();
      ext.close();
    } else setClosing(true);
  };
  useEffect(() => {
    if (!closing) return;
    // Keep the native dialog modal through its exit, including the Escape key path.
    const node = dialog.current;
    const animation = node.getAnimations().find((a) => a.animationName === 'ext-out');
    let cancelled = false;
    const finish = () => {
      if (!cancelled) {
        node.close();
        ext.close();
      }
    };
    if (animation) animation.finished.then(finish, finish);
    else finish();
    return () => {
      cancelled = true;
    };
  }, [closing, ext]);
  const skill = tab === 'Skills';
  const refresh = useCallback(async (signal) => {
    const [index, logs] = await Promise.all([
      api('?full=1', null, 'GET', signal),
      api('/logs', null, 'GET', signal).catch(() => null),
    ]);
    setData({ ...index, logs });
  }, []);
  const run = async (task) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await task();
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    const controller = new AbortController();
    refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setProblem('Could not load Apps. Check the backend connection.');
    });
    return () => {
      controller.abort();
      el.close();
    };
  }, [refresh]);
  const changeTab = (t) => {
    setDraft(null);
    setTab(t);
    setProblem('');
    setPaste('');
  };
  const update = async () => {
    await refresh();
    ext.refresh();
  };
  const save = () =>
    run(async () => {
      if (dialog.current.querySelector('[role="alert"]')) throw new Error('Correct invalid JSON first.');
      const saved = skill ? await api('/skills', prepareSkill(draft, data.skills)) : await api('/sources', draft);
      await update();
      setSaveCount((count) => count + 1);
      setDraft(skill || tab === 'Apps' ? null : saved);
      toast.success('Saved');
    });
  function create(kind, provider) {
    setDraft({
      kind,
      provider,
      config: { auth: 'none', actions: [] },
      name: provider || '',
      enabled: false,
      disabledTools: [],
      policy: 'ask_all',
    });
  }
  const importText = async (text) => {
    if (skill) {
      if (!text.trim()) throw new Error('Paste instructions or choose a Markdown file.');
      setDraft(await api('/skills/import', { text }));
    } else {
      const value = JSON.parse(text);
      if (value.mcpServers) {
        await api('/mcp/import', value);
        await update();
        setPaste('');
      } else {
        if (!Object.hasOwn(types, value.kind)) throw new Error('Unknown blueprint type.');
        setDraft({
          kind: value.kind,
          provider: value.provider,
          config: value.config,
          name: value.name,
          enabled: false,
          policy: 'ask_all',
          disabledTools: [],
        });
      }
    }
  };
  const rows = skill
    ? data.skills
    : data.sources.filter((s) =>
        tab === 'Studio'
          ? s.kind === 'hosted'
          : tab === 'MCP servers'
            ? ['remote', 'stdio'].includes(s.kind)
            : !['remote', 'stdio', 'hosted'].includes(s.kind),
      );
  return (
    <dialog
      ref={dialog}
      className="ext-shell"
      aria-label="Apps and extensions"
      data-closing={closing}
      onCancel={close}
    >
      <header className="ext-row">
        {draft ? (
          <button aria-label="Back" onClick={() => changeTab(tab)}>
            <ArrowLeft size={17} />
          </button>
        ) : (
          <span className="ext-brand">
            <Blocks size={21} />
          </span>
        )}
        <h2 className="font-semibold text-lg mr-auto">
          {draft ? (skill ? 'Skill editor' : types[draft.kind]) : 'Apps and extensions'}
        </h2>
        {!draft && (
          <button disabled={connecting || busy} aria-label="Refresh" onClick={() => run(update)}>
            <RefreshCw className={busy ? 'app-spinner' : undefined} size={17} />
          </button>
        )}
        <button aria-label="Close extensions" onClick={close}>
          <X size={17} />
        </button>
      </header>
      {!draft && (
        <nav aria-label="Extension sections">
          {tabs.map((t) => {
            const active = t === 'Advanced' ? advanced : tab === t;
            const Icon = tabIcons[t];
            return (
              <button
                key={t}
                disabled={connecting}
                aria-pressed={active}
                onClick={() => changeTab(t === 'Advanced' ? advancedTabs[0] : t)}
              >
                <Icon size={16} aria-hidden="true" />
                {t}
                {active && (
                  <Motion.span
                    className="ext-indicator"
                    layoutId={reduced ? undefined : 'ext-active-tab'}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      )}
      {!draft && advanced && (
        <nav aria-label="Advanced options">
          {advancedTabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => changeTab(t)}>
              {t}
            </button>
          ))}
        </nav>
      )}
      {problem && <p role="status" className="ext-error">{problem}</p>}
      <section className="ext-body" key={tab + (draft ? draft._id || 'new' : 'home')}>
        {data.vault === false && !skill && tab !== 'Apps' && (
          <p className="ext-warning">
            Configure CONNECTOR_ENCRYPTION_KEY on the backend to store credentials and request approvals.
          </p>
        )}
        {draft ? (
          skill ? (
            <SkillEditor {...{ draft, setDraft, run }} sources={data.sources} />
          ) : (
            <SourceEditor key={saveCount} {...{ draft, setDraft, run }} refresh={update} />
          )
        ) : tab === 'Apps' ? (
          problem && data.vault === undefined ? (
            <button onClick={() => run(update)}>Retry</button>
          ) : (
            <AppDirectory
              data={data}
              update={update}
              ext={ext}
              edit={setDraft}
              onBusy={setConnecting}
              advanced={() => changeTab('MCP servers')}
            />
          )
        ) : tab === 'Activity' ? (
          <>
            <p>Last 100 actions over seven days. Arguments and results stay out of this log.</p>
            {chatId && (
              <button
                onClick={() =>
                  run(async () => {
                    await api('/chat/' + chatId, { ...ext.prefs, values: {}, revoke: true }, 'PUT');
                    toast.success('Chat permissions cleared');
                  })
                }
              >
                Revoke tools always allowed in this chat
              </button>
            )}
            {!data.logs ? <p>Unable to load activity.</p> : !data.logs.length && <p>No tool activity yet.</p>}
            {data.logs?.map((log) => (
              <article key={log._id}>
                <b>
                  {log.sourceName} · {log.toolName}
                </b>
                <p>
                  {log.status} · {log.durationMs} ms · {new Date(log.createdAt).toLocaleString()}
                </p>
              </article>
            ))}
          </>
        ) : (
          <>
            <p>
              {
                {
                  Skills: 'Create reusable instructions. Type / in a chat to choose a skill.',
                  Connectors:
                    'Configure a token manually or build a custom connector. For direct sign-in, open Apps.',
                  'MCP servers':
                    'Import a configuration or add a server. Sync to discover its tools and context.',
                  Studio: 'Build a private MCP server with actions, resources and prompt templates.',
                }[tab]
              }
            </p>
            <div className="ext-row">
              {skill && (
                <button className="primary" onClick={() => setDraft(fresh)}>
                  <Plus size={15} /> New skill
                </button>
              )}
              {tab === 'Connectors' &&
                services.map((s) => (
                  <button key={s} onClick={() => create('builtin', s)}>
                    <Plus size={14} />
                    {serviceNames[s]}
                  </button>
                ))}
              {Object.keys(types)
                .filter((k) =>
                  tab === 'Connectors'
                    ? ['rest', 'webhook', 'graphql', 'database'].includes(k)
                    : tab === 'Studio'
                      ? k === 'hosted'
                      : tab === 'MCP servers' && ['remote', 'stdio'].includes(k),
                )
                .map((k) => (
                  <button key={k} onClick={() => create(k)}>
                    <Plus size={14} />
                    {types[k]}
                  </button>
                ))}
            </div>
            <details
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file) run(async () => importText(await file.text()));
              }}
            >
              <summary>
                Import {skill ? 'SKILL.md or plain Markdown' : tab === 'MCP servers' ? 'mcp.json' : 'blueprint'} · drop file or
                paste
              </summary>
              <input
                aria-label="Choose import file"
                type="file"
                accept={skill ? '.md,.txt' : '.json'}
                onChange={(e) => {
                  const file = e.target.files[0];
                  if (file) run(async () => importText(await file.text()));
                }}
              />
              <Field label="File contents" lines={4} value={paste} change={setPaste} />
              <button onClick={() => run(() => importText(paste))}>Import</button>
            </details>
            <div className="ext-grid">
              {rows.map((item) => (
                <article key={item._id || item.slug}>
                  <div className="flex gap-2">
                    <b>
                      {item.icon} {item.name}
                    </b>
                    <span className="ml-auto text-xs text-emerald-300">
                      {skill ? '/' + item.slug : item.status}
                    </span>
                  </div>
                  <p>
                    {skill
                      ? item.description || item.instructions.slice(0, 95)
                      : types[item.kind] +
                        ' · ' +
                        (item.enabled ? 'Enabled' : 'Off') +
                        ' · ' +
                        (item.catalog?.tools.length || 0) +
                        ' tools'}
                  </p>
                  <div className="ext-row">
                    {!item.builtin && <button onClick={() => setDraft(item)}>Edit</button>}
                    {skill && (
                      <button
                        onClick={() =>
                          setDraft({
                            ...item,
                            _id: undefined,
                            builtin: false,
                            name: item.name + ' copy',
                            slug: item.slug + '-copy',
                            enabledByDefault: false,
                          })
                        }
                      >
                        Clone
                      </button>
                    )}
                    {item.builtin && (
                      <button
                        onClick={() =>
                          run(async () => download('SKILL.md', (await api('/skills/export', item)).text))
                        }
                      >
                        Export
                      </button>
                    )}
                    {!item.builtin && (
                      <button
                        onClick={() =>
                          run(async () => {
                            if (!window.confirm('Remove ' + item.name + '?')) return;
                            await api((skill ? '/skills/' : '/sources/') + item._id, null, 'DELETE');
                            await update();
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
      {draft && (
        <footer className="ext-row justify-end">
          {busy && <span role="status">Working…</span>}
          <button disabled={busy} className="primary" onClick={save}>
            Save {skill ? 'skill' : 'source'}
          </button>
        </footer>
      )}
    </dialog>
  );
}
