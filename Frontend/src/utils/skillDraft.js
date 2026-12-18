// The frontend and API deploy independently. The API also normalizes older clients.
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

export function prepareSkill(draft, existing = []) {
  const slug = skillCommand(draft);
  if (!draft.name?.trim()) throw new Error('Enter a skill name.');
  if (draft.name.trim().length > 80) throw new Error('Shorten the skill name to 80 characters.');
  if (!/^[a-z][a-z0-9_-]{0,49}$/.test(slug))
    throw new Error('Enter a command starting with a letter. Use up to 50 letters, digits, hyphens or underscores.');
  if (existing.some(item => item.slug === slug && (!draft._id || item._id !== draft._id)))
    throw new Error('The command /' + slug + ' is already in use. Choose a different command.');
  if (!draft.instructions?.trim()) throw new Error('Enter instructions for the skill.');
  if (draft.instructions.trim().length > 20000) throw new Error('Shorten the instructions to 20,000 characters.');
  if (draft.description?.length > 500) throw new Error('Shorten the description to 500 characters.');
  if (draft.category?.length > 40) throw new Error('Shorten the category to 40 characters.');
  if (draft.icon?.length > 24) throw new Error('Use up to 24 characters for the icon.');
  if (draft.variables.length > 24) throw new Error('Use at most 24 variables.');
  if (draft.references.length > 5) throw new Error('Use at most five references.');
  if (draft.references.some(text => text.length > 16000)) throw new Error('Limit each reference to 16,000 characters.');
  const triggers = draft.triggers.map(t => t.trim()).filter(Boolean);
  if (triggers.length > 40 || triggers.some(t => t.length > 150))
    throw new Error('Use up to 40 triggers of at most 150 characters each.');
  return { ...draft, name: draft.name.trim(), slug, triggers };
}
