import { fetchWithRetry } from './apiFetch.js';
import { modelHistory, readEvents } from './generation.js';

const api = import.meta.env.VITE_API_URL + '/api';

function headers() {
  return { Authorization: `Bearer ${localStorage.getItem('token')}` };
}

async function check(response) {
  if (response.status === 401) {
    for (const key of ['token', 'user', 'cachedChats']) localStorage.removeItem(key);
    window.location.href = '/login';
  }
  if (!response.ok) throw new Error(`Request failed (${response.status}). Please try again.`);
  return response;
}

export async function loadChat(path, signal) {
  const response = await fetchWithRetry(`${api}/chat/${path}`, { headers: headers(), signal });
  return (await check(response)).json();
}

export async function saveChat(chatId, messages, signal, keepalive = false) {
  const body = { chatId, messages };
  if (!chatId) body.title = messages[0]?.content.slice(0, 50) || 'New Chat';
  const response = await fetchWithRetry(`${api}/chat/save?summary=1`, {
    method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal, keepalive
  }, { retries: chatId && !keepalive ? 2 : 0 });
  return (await check(response)).json();
}

export async function forkChat(token, signal) {
  const response = await fetch(`${api}/chat/shared/${token}/fork`, {
    method: 'POST', headers: headers(), signal
  });
  return (await check(response)).json();
}

export async function makeUserMessage(prompt, file, signal) {
  const msg = { role: 'user', content: prompt.content, mode: prompt.mode };
  if (!file) return msg;
  const image = file.type.startsWith('image/');
  const body = new FormData();
  body.append('file', file);
  try {
    const response = await fetchWithRetry(`${api}/upload/file`, { method: 'POST', body, signal }, { retries: 2 });
    const data = await (await check(response)).json();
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

export async function streamChat(run, chatId, userId, message, files) {
  const body = new FormData();
  body.append('message', message);
  body.append('model', run.model);
  body.append('userId', userId);
  body.append('chatId', chatId);
  body.append('history', modelHistory(run.messages.slice(0, -1)));
  for (const file of files) body.append('files', file);
  const response = await fetchWithRetry(`${api}/ai/chat`, {
    method: 'POST', headers: headers(), body, signal: run.controller.signal
  });
  await check(response);
  if (!response.body) throw new Error('No response stream.');
  await readEvents(response.body, run.push);
}
