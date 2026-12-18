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

export function parseSkill(text) {
  const match = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\s*\n([\s\S]+)$/);
  if (!match || text.length > 130000) throw new Error('Expected SKILL.md frontmatter');
  const meta = YAML.parse(match[1], { maxAliasCount: 0 });
  const data = skillSchema.parse({
    ...meta,
    slug: meta.slug || meta.name?.toLowerCase().replace(/\s+/g, '-'),
    instructions: match[2],
    bindings: [],
    enabledByDefault: false,
  });
  return data;
}
export function exportSkill(skill) {
  const { instructions, ...meta } = skillSchema.omit({ bindings: true, enabledByDefault: true }).parse(skill);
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
