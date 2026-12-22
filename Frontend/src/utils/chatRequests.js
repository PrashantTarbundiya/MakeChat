import { expireSession } from './session';
import { connection, fetchWithRetry } from './apiFetch.js';
import { modelHistory, readEvents } from './generation.js';

const api = import.meta.env.VITE_API_URL + '/api';

function headers(token) {
  return { Authorization: `Bearer ${token}` };
}

async function check(response, requestToken) {
  if (response.status === 401) expireSession(requestToken);
  if (response.status === 503) throw new Error('Chat storage is temporarily unavailable. Please try again.');
  if (!response.ok) throw new Error(`Request failed (${response.status}). Please try again.`);
  return response;
}

export async function loadChat(path, signal) {
  const requestToken = localStorage.getItem('token');
  const response = await fetchWithRetry(`${api}/chat/${path}`, { headers: headers(requestToken), signal });
  return (await check(response, requestToken)).json();
}

export async function saveChat(chatId, messages, signal, keepalive = false, metadata = {}) {
  const body = { chatId, messages, ...metadata };
  if (!chatId && !body.title) body.title = messages[0]?.content.slice(0, 50) || 'New Chat';
  const requestToken = localStorage.getItem('token');
  const response = await fetchWithRetry(`${api}/chat/save?summary=1`, {
    method: 'POST', headers: { ...headers(requestToken), 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal, keepalive
  }, { retries: chatId && !keepalive ? 2 : 0 });
  return (await check(response, requestToken)).json();
}

export async function forkChat(token, signal, extensions) {
  const requestToken = localStorage.getItem('token');
  const response = await fetchWithRetry(`${api}/chat/shared/${token}/fork`, {
    method: 'POST', headers: { ...headers(requestToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ extensions }), signal
  });
  return (await check(response, requestToken)).json();
}

export async function makeUserMessage(prompt, file, signal) {
  const msg = { role: 'user', content: prompt.content, mode: prompt.mode };
  if (!file) return msg;
  const image = file.type.startsWith('image/');
  const body = new FormData();
  body.append('file', file);
  try {
    const requestToken = localStorage.getItem('token');
    const response = await fetchWithRetry(`${api}/upload/file`, { method: 'POST', body, signal }, { retries: 2 });
    const data = await (await check(response, requestToken)).json();
    if (!data.url) throw new Error('Missing upload URL');
    msg.filePublicId = data.publicId;
    if (image) msg.content += `![Uploaded Image](${data.url})\n\n`;
  } catch (error) {
    if (signal.aborted || image) throw error;
    // Documents can still be parsed directly from the multipart request.
  }
  if (!image) msg.content += `📄 ${file.name}\n\n`;
  return msg;
}

export async function streamChat(run, chatId, message, files, options = {}) {
  const { extensions, decision } = options;
  const signal = run.controller.signal;
  await connection.wait(signal);
  const body = new FormData();
  body.append('message', message);
  body.append('model', run.model);
  if (options.webSearch) body.append('webSearch', '1');
  if (options.fallback) body.append('fallback','1');
  if (options.recall) body.append('recall','1');
  if(options.temporary) body.append('temporary','1');
  else body.append('chatId', chatId);
  if (!decision) body.append('history', modelHistory(run.messages, run.messages.length - 1, text=>body.append('summary',text)));
  if (extensions) body.append('extensions', JSON.stringify(extensions));
  for (const file of files) body.append('files', file);
  // An upstream failure may arrive after the tool already ran. Never replay a turn automatically.
  const requestToken = localStorage.getItem('token');
  const response = await fetch(`${api}/ai/${decision ? 'tool-confirm' : 'chat'}`, {
    method: 'POST', signal,
    headers: decision ? { ...headers(requestToken),'Content-Type':'application/json' } : headers(requestToken),
    body: decision ? JSON.stringify(decision) : body
  });
  if (response.status===409) throw new Error('This action expired or was already decided.');
  await check(response, requestToken);
  if (!response.body) throw new Error('No response stream.');
  await readEvents(response.body, run.push);
}
