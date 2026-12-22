import axios from 'axios';
import { load } from 'cheerio';

const clean = (text, limit) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);
const headers = { 'User-Agent': 'MakeChat/1.0 (https://make-chat.vercel.app)' };

export const noResults = 'No usable web results. Try a shorter, more specific search.';
export const unavailable = 'Web search is temporarily unavailable. Please retry in a moment.';

export function needsLiveSearch(text) {
  return /\b(?:latest|today|current|recent|news|right now|real[- ]time|live|stocks?|share price|prices?|ticker|market cap|weather|search (?:the )?(?:web|internet|online)|look up|find information)\b/i.test(text);
}

export function searchQuery(input) {
  return clean(input, 10000)
    .replace(/^\[(?:Search|Think):\s*(.*)\]$/i, '$1')
    .replace(/^(?:please\s+)?(?:search (?:the )?(?:web|internet|online)(?: for)?|search for|look up|find information (?:about|on))[:\s]+/i, '')
    .trim().slice(0, 300);
}

function webUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    url.hash = '';
    if (url.href.length <= 1800) return url.href;
  } catch { /* Ignore malformed provider entries. */ }
}

function unique(rows, limit) {
  const found = new Map();
  for (const row of rows) {
    const url = webUrl(row.url);
    const title = clean(row.title, 180);
    const snippet = clean(row.snippet, 700);
    if (!url || !title || !snippet || found.has(url)) continue;
    found.set(url, { url, title, snippet, source: row.source });
    if (found.size >= limit) break;
  }
  return [...found.values()];
}

async function request(url, options) {
  const response = await axios.get(url, {
    timeout: 3500, maxContentLength: 2_000_000, maxRedirects: 0,
    headers, ...options,
  });
  if (response.status !== 200) throw Error('Search provider unavailable');
  return response.data;
}

async function duckDuckGo(q, signal, get) {
  const html = await get('https://html.duckduckgo.com/html/', { params: { q }, signal });
  const $ = load(html);
  const items = $('.result').not('.result--ad');
  if (!items.length && !$('.no-results').length) throw Error('Search response unavailable');
  return items.toArray().map(el => {
    const link = $(el).find('.result__a').first();
    let url = link.attr('href');
    if (/^(?:https?:)?\/\/duckduckgo\.com\/l\/|^\/l\//i.test(url)) {
      url = new URL(url, 'https://duckduckgo.com').searchParams.get('uddg');
    }
    return { title: link.text(), snippet: $(el).find('.result__snippet').text(), url, source: 'DuckDuckGo' };
  });
}

async function news(q, signal, get) {
  const xml = await get('https://news.google.com/rss/search', { params: { q, hl: 'en-US', gl: 'US', ceid: 'US:en' }, signal });
  const $ = load(xml, { xmlMode: true });
  if (!$('channel').length) throw Error('News feed unavailable');
  return $('item').toArray().map(el => {
    const title = $(el).find('title').text();
    const date = $(el).find('pubDate').text();
    return {
      title, snippet: 'Headline only. ' + date + ' ' + title,
      url: $(el).find('link').text(), source: 'Google News',
    };
  });
}

// Keep ordinary lookups on general web results if the primary returns a challenge.
async function bing(q, signal, get) {
  const xml = await get('https://www.bing.com/search', { params: { q, format: 'rss' }, signal });
  const $ = load(xml, { xmlMode: true });
  if (!$('rss > channel').length) throw Error('Web feed unavailable');
  return $('channel > item').toArray().map(el => ({
    title: $(el).children('title').text(),
    snippet: load($(el).children('description').text()).text(),
    url: $(el).children('link').text(),
    source: 'Bing',
  }));
}

async function brave(q, signal, get, key) {
  const data = await get('https://api.search.brave.com/res/v1/web/search', {
    params: { q, count: 10 }, signal, headers: { ...headers, 'X-Subscription-Token': key },
  });
  return (data.web?.results || []).map(item => ({
    title: item.title, snippet: load(item.description || '').text(), url: item.url, source: 'Brave',
  }));
}

async function quotes(query, signal, get) {
  const ticker = query.match(/\b[A-Z][A-Z.]{1,7}\b/g)?.find(word => !['NSE','BSE','USD','INR','ETF'].includes(word));
  const q = ticker || query.replace(/\b(?:give|me|what|is|the|tell|show|find|how|much|of|for|in|on|a|an|please|live|stock|share|price|today|bse|nse|current|market|cap|ticker|quote|right|now)\b/gi, ' ')
    .replace(/[^\p{L}\d.]+/gu, ' ').trim();
  if (!q) return [];
  const data = await get('https://query2.finance.yahoo.com/v1/finance/search', { params: { q }, signal });
  const matches = (data.quotes || []).filter(item => item.symbol &&
    ['EQUITY', 'ETF', 'CRYPTOCURRENCY'].includes(item.quoteType)).slice(0, 4);
  const settled = await Promise.allSettled(matches.map(async item => {
    const symbol = encodeURIComponent(item.symbol);
    const response = await get('https://query1.finance.yahoo.com/v8/finance/chart/' + symbol, {
      params: { interval: '1d' }, signal,
    });
    const meta = response.chart?.result?.[0]?.meta;
    if (!Number.isFinite(meta?.regularMarketPrice)) return;
    const previous = meta.chartPreviousClose;
    const change = meta.regularMarketPrice - previous;
    return {
      title: `${item.shortname || item.longname || item.symbol} (${item.symbol})`,
      snippet: `Market price: ${meta.regularMarketPrice} ${meta.currency || ''}.` +
        (meta.regularMarketTime ? ' As of ' + new Date(meta.regularMarketTime * 1000).toISOString() + '.' : '') +
        (previous > 0 ? ` Previous close: ${previous}. Change: ${change.toFixed(2)} (${(100 * change / previous).toFixed(2)}%).` : ''),
      url: 'https://finance.yahoo.com/quote/' + symbol, source: 'Yahoo Finance',
    };
  }));
  return settled.map(result => result.value).filter(Boolean);
}

// A single deadline covers all attempts. An unavailable provider must not prevent
// another provider from answering, or cause the caller to ignore cancellation.
export async function performWebSearch(input, signal, {
  get = request, key = process.env.BRAVE_SEARCH_API_KEY, limit = 5, timeout = 8500, headlineFallback = false,
} = {}) {
  signal?.throwIfAborted();
  const q = searchQuery(input);
  if (!q) return [];
  const deadline = AbortSignal.timeout(timeout);
  const providers = [];
  if (/\b(?:stocks?|share price|ticker|market cap|bse|nse|etf)\b/i.test(q)) providers.push(quotes);
  if (key) providers.push(brave);
  providers.push(duckDuckGo);
  const newsQuery = /\b(?:news|headlines?|breaking|latest|recent)\b/i.test(q);
  if (newsQuery) providers.push(news);
  providers.push(bing);
  // A direct lookup may have no time keywords. Try dated headlines only
  // after both general engines fail, within the same overall deadline.
  if (headlineFallback && !newsQuery) providers.push(news);
  let failed = false;
  const end = Date.now() + timeout;
  for (const [index, provider] of providers.entries()) {
    signal?.throwIfAborted();
    if (deadline.aborted) break;
    // Reserve time for each remaining fallback within the original overall deadline.
    const remaining = providers.length - index - 1;
    const budget = Math.max(1, Math.min(3500, end - Date.now() - remaining * 1500));
    const attempt = AbortSignal.any([deadline, AbortSignal.timeout(budget), ...(signal ? [signal] : [])]);
    try {
      const rows = await provider(q, attempt, get, key);
      attempt.throwIfAborted();
      const results = unique(rows, limit);
      if (results.length) return results;
    } catch {
      signal?.throwIfAborted();
      failed = true;
    }
  }
  if (failed || deadline.aborted) throw Error(unavailable);
  return [];
}
