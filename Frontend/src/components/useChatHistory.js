import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWithRetry } from '../utils/apiFetch';

const emptyPage = { items: [], nextCursor: null };

export function useChatHistory(userId, query, revision) {
  const [page, setPage] = useState(emptyPage);
  const [requested, setRequested] = useState('');
  const [status, setStatus] = useState('idle');
  const request = useRef(null);

  const load = useCallback(async (cursor = null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const token = localStorage.getItem('token');
    if (!userId || userId === 'guest' || !token) return;
    setStatus('loading');
    setRequested(query);
    if (!cursor) setPage(previous => previous.query === query ? previous : emptyPage);
    try {
      const params = new URLSearchParams({ limit: '40' });
      if (query) params.set('q', query);
      if (cursor) params.set('cursor', cursor);
      const response = await fetchWithRetry(`${import.meta.env.VITE_API_URL}/api/chat/history?${params}`, {
        headers: { Authorization: `Bearer ${token}` }, signal
      });
      if (signal.aborted) return;
      if (response.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('cachedChats');
        window.location.href = '/login';
        return;
      }
      if (!response.ok) throw new Error('History unavailable');
      const data = await response.json();
      if (signal.aborted) return;
      // Support an older backend during a rolling deployment.
      const result = Array.isArray(data)
        ? { items: data.filter(c => c.title?.toLowerCase().includes(query.toLowerCase())), nextCursor: null }
        : data;
      setPage(previous => {
        if (!cursor) return { ...result, query };
        const seen = new Set(previous.items.map(chat => chat._id));
        const items = previous.items.concat(result.items.filter(chat => !seen.has(chat._id)));
        return { items, nextCursor: result.nextCursor, query };
      });
      setStatus('ready');
    } catch {
      if (!signal.aborted) setStatus('failed');
    }
  }, [userId, query]);

  useEffect(() => {
    const timer = setTimeout(() => load(), query ? 250 : 0);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [load, revision, query]);

  const change = transform => {
    request.current?.abort();
    setPage(previous => ({ ...previous, items: transform(previous.items) }));
    setStatus('ready');
  };

  const waiting = requested !== query;
  return {
    chats: waiting ? emptyPage.items : page.items,
    change,
    status: waiting ? 'loading' : status,
    reload: () => load(),
    more: !waiting && page.nextCursor ? () => load(page.nextCursor) : null
  };
}
