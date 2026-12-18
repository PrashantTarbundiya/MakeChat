// Let remark-math parse dollar delimiters, including its multiline display form.
// Skip Markdown code spans and fences even when streamed alongside equations.
const tokens = /^(?: {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|(?![\s\S]))|(`+)[^`]*?\2|\\[$\\]|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$|\$(?![\s$])((?:\\.|[^$\\\n])+?)\$(?!\d)|\$(?=\d)|\\begin\{(equation\*?|align\*?|gather\*?|aligned|cases|[pbvBV]?matrix)\}[\s\S]*?\\end\{\7\}/gm;

export function normalizeMath(text) {
  if (!/[\\$]/.test(text)) return text;
  return text.replace(tokens, (part, fence, code, display, inline, dollars, single, environment) => {
    if (fence || code) return part;
    if (part === '$') return '\\$';
    if (single != null) {
      // Two currency amounts are not a formula. Protect the first dollar and
      // let the next token be parsed independently.
      if (/^\d/.test(single) && /\s$/.test(single)) return '\\$' + single + '$';
      return part;
    }
    if (inline != null) return '$' + inline.trim() + '$';
    const body = display ?? dollars ?? (environment ? part : null);
    if (!body?.trim()) return part;
    return '\n\n$$\n' + body.trim() + '\n$$\n\n';
  });
}

export function equationBody(source) {
  const text = source.trim();
  const wrapped = text.match(/^(?:\$\$([\s\S]+)\$\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\)|\$([\s\S]+)\$)$/);
  return wrapped ? wrapped.slice(1).find(Boolean).trim() : text;
}
