import express from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { McpServer } from '../models/extensions.js';
import { digest } from '../utils/crypto.js';
import { actionsFor, credentials, executeAction } from '../services/connectorRegistry.js';
import { localCatalog, localContext } from '../services/mcpManager.js';

export function hostedServer(source) {
  const server = new Server(
    { name: 'makechat-hosted', version: '1.0.0' },
    { capabilities: { tools: {}, resources: {}, prompts: {} } },
  );
  const catalog = localCatalog(source);
  const allowed = catalog.tools.filter((t) => t.readOnly && !source.disabledTools.includes(t.name));
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allowed }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    if (!allowed.some((t) => t.name === params.name)) throw new Error('Unavailable tool');
    const action = actionsFor(source).find((a) => a.name === params.name);
    try {
      const text = await executeAction(source, action, params.arguments || {}, credentials(source));
      return { content: [{ type: 'text', text }] };
    } catch {
      return { isError: true, content: [{ type: 'text', text: 'Action failed' }] };
    }
  });
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: catalog.resources }));
  server.setRequestHandler(ReadResourceRequestSchema, async ({ params }) => {
    const resource = catalog.resources.find((r) => r.uri === params.uri);
    if (!resource) throw new Error('Unknown resource');
    return {
      contents: [
        { uri: params.uri, text: localContext(source, 'resources', resource.name), mimeType: 'text/plain' },
      ],
    };
  });
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: catalog.prompts }));
  server.setRequestHandler(GetPromptRequestSchema, async ({ params }) => ({
    messages: [
      {
        role: 'user',
        content: { type: 'text', text: localContext(source, 'prompts', params.name, params.arguments) },
      },
    ],
  }));
  return server;
}

const router = express.Router();
router.get('/:id', (_, res) => res.set('Allow', 'POST').sendStatus(405));
router.post('/:id', async (req, res) => {
  if (
    req.headers.origin &&
    req.headers.origin !== process.env.PUBLIC_APP_URL &&
    req.headers.origin !== 'https://make-chat.vercel.app'
  )
    return res.sendStatus(403);
  const token = req.headers.authorization?.match(/^Bearer (mc_mcp_[\w-]+)$/)?.[1];
  if (!token || !/^[a-f0-9]{24}$/.test(req.params.id)) return res.sendStatus(401);
  try {
    const source = await McpServer.findOne({
      _id: req.params.id,
      kind: 'hosted',
      exposed: true,
      enabled: true,
      tokenHash: digest(token),
    })
      .select('+encrypted')
      .lean();
    if (!source) return res.sendStatus(401);
    const server = hostedServer(source);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once('close', () => server.close().catch(() => {}));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    if (!res.headersSent) res.sendStatus(400);
  }
});
export default router;
