import YAML from 'yaml';
import { z } from 'zod';
import { Skill } from '../models/extensions.js';

export const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,49}$/);
const strings = z.array(z.string().max(150)).max(40).default([]);
export const skillSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(''),
  icon: z.string().max(24).default('✦'),
  category: z.string().max(40).default('Custom'),
  instructions: z.string().trim().min(1).max(20000),
  triggers: strings,
  variables: z
    .array(
      z.object({
        key: slug,
        label: z.string().max(64).optional(),
        defaultValue: z.string().max(1000).default(''),
      }),
    )
    .max(24)
    .default([]),
  references: z.array(z.string().max(16000)).max(5).default([]),
  bindings: strings,
  enabledByDefault: z.boolean().default(false),
});

export const builtins = [
  [
    'summarize',
    'Summarize',
    'Summarize the main findings, open questions and next steps. Use a {{tone}} tone.',
    'tone',
    'concise',
  ],
  [
    'review',
    'Code review',
    'Review the provided {{language}} code for correctness and performance. Prioritize concrete findings.',
    'language',
    'source',
  ],
  [
    'release-notes',
    'Release notes',
    'Prepare release notes for {{repo}}. Separate features, fixes, and migration steps. Use only supported facts.',
    'repo',
    'this project',
  ],
].map(([slug, name, instructions, key, defaultValue]) => ({
  ...skillSchema.parse({
    slug,
    name,
    category: 'Built in',
    instructions,
    variables: [{ key, defaultValue }],
  }),
  builtin: true,
}));

export function skillCommand({ name, slug }) {
  const explicit = slug?.trim();
  let command = (explicit || name || '').trim().replace(/^\/+/, '').normalize('NFKD')
    .replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  if (!explicit) {
    command = command.replace(/^[-_]+/, '');
    if (/^\d/.test(command)) command = 'skill-' + command;
    command = command.slice(0, 50).replace(/[-_]+$/, '');
  }
  return command;
}

function invalidSkill(message) {
  return Object.assign(new Error(message), { expose: true });
}

export function normalizeSkill(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalidSkill('Expected a skill.');
  const data = { ...input };
  if (typeof data.name === 'string' && (data.slug == null || typeof data.slug === 'string'))
    data.slug = skillCommand(data);
  if (Array.isArray(data.triggers))
    data.triggers = data.triggers.map(t => typeof t === 'string' ? t.trim() : t).filter(t => t !== '');
  const result = skillSchema.safeParse(data);
  if (result.success) return result.data;
  const field = result.error.issues[0].path[0];
  const message = {
    name: 'Enter a skill name of 1–80 characters.',
    instructions: 'Enter instructions of 1–20,000 characters.',
    slug: 'Enter a command starting with a letter. Use up to 50 letters, digits, hyphens or underscores.',
    description: 'Limit the description to 500 characters.',
    variables: 'Check variable names and defaults. Use at most 24 variables.',
    references: 'Use up to five references of at most 16,000 characters each.',
  }[field];
  throw invalidSkill(message || 'Check the skill field ' + field + '.');
}

export function parseSkill(text) {
  if (typeof text !== 'string' || !text.trim()) throw invalidSkill('Paste instructions or choose a Markdown file.');
  if (text.length > 130000) throw invalidSkill('The skill file exceeds 130,000 characters.');
  const source = text.trim();
  let instructions = source;
  let meta = {};
  if (/^---[ \t]*(?:\r?\n|$)/.test(source)) {
    const match = source.match(/^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)([\s\S]*)$/m);
    if (!match) throw invalidSkill('Close the YAML header with a second --- line.');
    try {
      meta = YAML.parse(match[1], { maxAliasCount: 0 }) ?? {};
    } catch {
      throw invalidSkill('Invalid SKILL.md YAML. Check indentation and quote values containing colons.');
    }
    if (typeof meta !== 'object' || Array.isArray(meta)) throw invalidSkill('Use name and description fields in the YAML header.');
    instructions = match[2].trim();
  }
  const heading = instructions.split(/\r?\n/, 1)[0].replace(/^#{1,6}\s+/, '').trim();
  const name = meta.name ?? (heading.slice(0, 80) || 'Imported skill');
  const variables = meta.variables ?? [...new Set(Array.from(instructions.matchAll(/\{\{([a-z][a-z0-9_-]{0,49})\}\}/g), m => m[1]))].map(key => ({ key }));
  // Imports are always drafts. Never accept activation, ownership or bindings from a file.
  return normalizeSkill({ ...meta, name, instructions, variables, bindings: [], enabledByDefault: false });
}
export function exportSkill(skill) {
  const { instructions, ...meta } = normalizeSkill({ ...skill, bindings: [], enabledByDefault: false });
  delete meta.bindings;
  delete meta.enabledByDefault;
  return `---\n${YAML.stringify(meta)}---\n\n${instructions}\n`;
}
export function substitute(text, values) {
  return text.replace(/\{\{([\w-]+)\}\}/g, (_, key) =>
    Object.hasOwn(values, key) ? String(values[key]).slice(0, 2000) : '',
  );
}
export function compile(skill, values = {}) {
  const vars = Object.fromEntries(skill.variables.map((v) => [v.key, values[v.key] ?? v.defaultValue]));
  return [substitute(skill.instructions, vars), ...skill.references.map((r) => 'Reference material:\n' + r)]
    .join('\n\n')
    .slice(0, 32000);
}
function commandFor(text) {
  return text.match(/^(?:\[(?:Search|Canvas|Think):\s*)?\/([\w-]+)(?:\s|$|\])/i)?.[1];
}

export async function skillsFor(userId, text, pins) {
  const slugs = [...new Set([...pins, commandFor(text)].filter(Boolean))];
  const rows = await Skill.find({
    userId,
    $or: [{ slug: { $in: slugs } }, { 'data.enabledByDefault': true }],
  })
    .select('data')
    .lean();
  return [...builtins, ...rows.map((row) => row.data)];
}
export function resolveSkills(list, text, pins = [], values = {}) {
  const command = commandFor(text);
  const selected = list.filter((s) => s.enabledByDefault || pins.includes(s.slug) || s.slug === command);
  return {
    instructions: selected
      .map((s) => compile(s, values))
      .join('\n\n')
      .slice(0, 48000),
    bindings: [...new Set(selected.flatMap((s) => s.bindings))],
  };
}
