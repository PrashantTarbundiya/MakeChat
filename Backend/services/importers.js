import YAML from 'yaml';
import {
  getIntrospectionQuery,
  buildClientSchema,
  getNamedType,
  isLeafType,
  isListType,
  isNonNullType,
} from 'graphql';
import { schema } from './catalog.js';
import { destination, request } from '../utils/ssrfGuard.js';

// Only a bounded subset of JSON schema is accepted from untrusted specifications.
export function cleanSchema(raw, depth = 0) {
  if (depth > 5 || !raw) return {};
  const type = ['object', 'array', 'boolean', 'number', 'integer', 'string'].includes(raw.type)
    ? raw.type
    : 'string';
  const out = { type };
  if (raw.description) out.description = String(raw.description).slice(0, 250);
  if (type === 'array') out.items = cleanSchema(raw.items, depth + 1);
  if (type === 'object') {
    const fields = Object.entries(raw.properties || {})
      .filter(
        ([key]) => /^[\w.-]{1,64}$/.test(key) && !['constructor', 'prototype', '__proto__'].includes(key),
      )
      .slice(0, 50);
    out.properties = Object.fromEntries(fields.map(([key, value]) => [key, cleanSchema(value, depth + 1)]));
    out.required = fields
      .map(([k]) => k)
      .filter((k) => Array.isArray(raw.required) && raw.required.includes(k));
    out.additionalProperties = fields.length === 0;
  }
  return out;
}

export function openApi(text) {
  const doc = YAML.parse(text, { maxAliasCount: 0 });
  if (!/^3\./.test(doc?.openapi)) throw new Error('OpenAPI 3 required');
  const resolve = (node) =>
    node?.$ref?.startsWith('#/')
      ? node.$ref
          .slice(2)
          .split('/')
          .reduce((obj, key) => (obj && Object.hasOwn(obj, key) ? obj[key] : null), doc)
      : node;
  const actions = [];
  for (const [path, item] of Object.entries(doc.paths || {})) {
    for (const [verb, op] of Object.entries(item)) {
      if (!['get', 'post', 'patch', 'put', 'delete'].includes(verb)) continue;
      const method = verb.toUpperCase();
      const body = resolve(resolve(op.requestBody)?.content?.['application/json']?.schema);
      const properties = { ...body?.properties },
        required = new Set(body?.required || []),
        queryKeys = [];
      for (const param of [...(item.parameters || []), ...(op.parameters || [])].map(resolve)) {
        if (!['path', 'query'].includes(param?.in)) continue;
        if (param.in === 'query') queryKeys.push(param.name);
        properties[param.name] = resolve(param.schema);
        if (param.required || param.in === 'path') required.add(param.name);
      }
      const name = (op.operationId || verb + path).replace(/[^\w-]/g, '_').slice(0, 48);
      actions.push({
        name,
        method,
        path,
        queryKeys,
        readOnly: verb === 'get',
        description: String(op.summary || name).slice(0, 350),
        inputSchema: cleanSchema({ type: 'object', properties, required: [...required] }),
      });
      if (actions.length >= 80) break;
    }
    if (actions.length >= 80) break;
  }
  return { url: doc.servers?.[0]?.url || '', actions };
}

function graphqlType(t) {
  if (isNonNullType(t)) return graphqlType(t.ofType);
  if (isListType(t)) return 'array';
  if (!isLeafType(t)) return 'object';
  return { Int: 'integer', Float: 'number', Boolean: 'boolean' }[t.name] || 'string';
}
export async function introspect(url, headers) {
  const response = await request(destination(url), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: getIntrospectionQuery({ descriptions: false }) }),
  });
  const graph = buildClientSchema(response.data);
  const actions = [];
  for (const [kind, root] of [
    ['query', graph.getQueryType()],
    ['mutation', graph.getMutationType()],
  ]) {
    if (!root) continue;
    for (const field of Object.values(root.getFields())) {
      const vars = field.args.map((a) => `$${a.name}:${a.type}`).join(',');
      const args = field.args.map((a) => `${a.name}:$${a.name}`).join(',');
      const type = getNamedType(field.type);
      const select = isLeafType(type)
        ? ''
        : '{ __typename ' +
          Object.values(type.getFields?.() || {})
            .filter((f) => isLeafType(getNamedType(f.type)) && !f.args.length)
            .slice(0, 12)
            .map((f) => f.name)
            .join(' ') +
          ' }';
      const query = `${kind}${vars ? '(' + vars + ')' : ''}{${field.name}${args ? '(' + args + ')' : ''}${select}}`;
      const spec = Object.fromEntries(
        field.args.map((a) => [a.name, graphqlType(a.type) + (isNonNullType(a.type) ? '' : '?')]),
      );
      actions.push({
        name: field.name,
        method: 'POST',
        path: '',
        query,
        readOnly: kind === 'query',
        inputSchema: schema(spec),
      });
    }
  }
  return actions.slice(0, 200);
}
