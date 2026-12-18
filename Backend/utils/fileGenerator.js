import { documentMath } from './documentMath.js';
import { Marked } from 'marked';
import HTMLToDOCX from 'html-to-docx';
import puppeteer from 'puppeteer';
import { existsSync } from 'node:fs';

const types = {
  csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json',
  ndjson: 'application/x-jsonlines', jsonl: 'application/x-jsonlines',
  md: 'text/markdown', markdown: 'text/markdown', yaml: 'text/yaml', yml: 'text/yaml',
  xml: 'application/xml', maven: 'application/xml', pom: 'application/xml',
  html: 'text/html', html5: 'text/html', xhtml: 'application/xhtml+xml',
  svg: 'image/svg+xml', css: 'text/css', js: 'text/javascript', javascript: 'text/javascript',
};

function unwrap(content, format) {
  const text = content.trim();
  const fence = /^```([\w+#.-]*)[ \t]*\r?\n([\s\S]*)\r?\n```$/.exec(text);
  if (!fence || /^```/m.test(fence[2])) return text;
  if (['pdf', 'docx', 'md', 'markdown'].includes(format) && !/^(md|markdown|docx|pdf|txt)?$/i.test(fence[1]))
    return text;
  return fence[2];
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function documentBody(text, math) {
  // Model output is untrusted. Do not fetch remote images or execute raw HTML.
  const parser = new Marked({ extensions: [math.extension], renderer: {
    code: math.code,
    html: token => escape(token.text),
    image: token => escape(token.text || ''),
    link(token) {
      if (!/^https?:\/\//i.test(token.href)) return escape(token.text);
      return false;
    },
  } });
  return parser.parse(text);
}

async function pdf(body) {
  // A local install may have system Chrome but no downloaded Puppeteer browser.
  const useSystemChrome = !process.env.PUPPETEER_EXECUTABLE_PATH && !existsSync(puppeteer.executablePath());
  const browser = await puppeteer.launch({
    ...(useSystemChrome ? { channel: 'chrome' } : {}),
    headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', request => request.abort());
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { font: 12pt/1.55 Arial, sans-serif; color: #222; overflow-wrap: anywhere }
      pre { white-space: pre-wrap; background: #f3f4f6; padding: 10px }
      h1,h2,h3 { break-after: avoid } tr, math { break-inside: avoid }
      table { border-collapse: collapse; width: 100% } th,td { border: 1px solid #ccc; padding: 6px }
      math[display=block] { margin: 1em auto }
    </style><body>${body}</body>`, { waitUntil: 'domcontentloaded' });
    const bytes = await page.pdf({ format: 'A4', printBackground: true,
      margin: { top: '16mm', bottom: '16mm', left: '16mm', right: '16mm' } });
    return { buffer: Buffer.from(bytes), mimetype: 'application/pdf' };
  } finally {
    await browser.close();
  }
}

export async function generateFileBuffer(content, fileType) {
  const format = fileType.toLowerCase();
  let text = unwrap(content, format);
  if (!text.trim()) throw new Error('Missing file content');
  if (format === 'docx' || format === 'pdf') {
    const math = documentMath(format === 'docx');
    const body = documentBody(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''), math);
    if (format === 'pdf') return pdf(body);
    const bytes = await HTMLToDOCX(body, null, {
      table: { row: { cantSplit: true } }, footer: true, pageNumber: true,
    });
    return { buffer: await math.insertEquations(bytes), mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  if (format === 'json') text = JSON.stringify(JSON.parse(text), null, 2);
  if (format === 'ndjson' || format === 'jsonl')
    text = text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.stringify(JSON.parse(line))).join('\n');
  return { buffer: Buffer.from(text, 'utf8'), mimetype: types[format] || 'text/plain' };
}
