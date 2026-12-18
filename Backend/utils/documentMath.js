import katex from 'katex';
import { mml2omml } from 'mathml2omml';
import JSZip from 'jszip';
import { randomUUID } from 'node:crypto';

const math = /^(?:\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$\$([\s\S]+?)\$\$|\$(?![\s$])((?:\\.|[^$\\\n])+?)\$(?!\d)|\\begin\{(equation\*?|align\*?|gather\*?|aligned|cases|[pbvBV]?matrix)\}[\s\S]*?\\end\{\5\})/;
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Each document gets its own placeholder map. Generated text can never supply
// Office XML directly or refer to another export's equation.
export function documentMath(word) {
  const equations = new Map();
  function render(tex, display) {
    try {
      const rendered = katex.renderToString(tex.trim(), {
        displayMode: display, output: 'mathml', trust: false, throwOnError: true, maxSize: 20, maxExpand: 1000,
      });
      const mml = rendered.match(/<math\b[\s\S]*<\/math>/)[0].replace(/<annotation\b[\s\S]*?<\/annotation>/g, '');
      if (!word) return mml;
      const xml = mml2omml(mml);
      if (!xml.includes('<m:oMath') || !xml.includes('<m:t')) throw new Error('Unsupported equation');
      const key = 'MCEQ' + randomUUID();
      equations.set(key, xml);
      return '<span>' + key + '</span>';
    } catch {
      return '<code>' + escape(tex) + '</code>';
    }
  }

  // Marked invokes inline extensions outside code spans and fenced code only.
  const extension = {
    name: 'equation',
    level: 'inline',
    start(src) { return src.search(/\$|\\(?:\[|\(|begin\{)/); },
    tokenizer(src) {
      const match = math.exec(src);
      if (!match || (match[4] && /^\d/.test(match[4]) && /\s$/.test(match[4]))) return;
      return { type: 'equation', raw: match[0], tex: match.slice(1, 5).find(Boolean) || match[0],
        display: !!(match[1] || match[3] || match[5]) };
    },
    renderer: token => render(token.tex, token.display),
  };
  function code({ lang, text }) {
    if (!/^(math|tex|latex|katex)$/i.test(lang || '')) return false;
    const wrapped = math.exec(text.trim());
    const tex = wrapped && wrapped[0] === text.trim() ? wrapped.slice(1, 5).find(Boolean) : null;
    return '<p>' + render(tex || text, true) + '</p>';
  }
  async function insertEquations(bytes) {
    if (!equations.size) return Buffer.from(bytes);
    const zip = await JSZip.loadAsync(bytes);
    const file = 'word/document.xml';
    const source = await zip.file(file).async('string');
    const xml = source.replace(/<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*?<w:t[^>]*>(MCEQ[a-f0-9-]+)<\/w:t>\s*<\/w:r>/g,
      (run, id) => {
        const equation = equations.get(id);
        equations.delete(id);
        return equation || run;
      });
    if (equations.size) throw new Error('Unable to insert Word equation');
    zip.file(file, xml);
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }
  return { extension, code, insertEquations };
}
