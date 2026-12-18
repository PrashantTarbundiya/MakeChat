import { z } from 'zod';

const ids = z.array(z.string().max(100)).max(30).default([]);
export const preferenceSchema = z.object({
  skills: ids,
  connectors: ids,
  mcp: ids,
  tools: z.boolean().default(false),
  values: z.record(z.string().max(64), z.string().max(2000)).default({}),
});

export function chatPreferences(input) {
  const prefs = preferenceSchema.parse(input);
  return {
    activeSkills: prefs.skills,
    enabledMcpIds: prefs.mcp,
    enabledConnectorIds: prefs.connectors,
    toolsEnabled: prefs.tools,
  };
}
