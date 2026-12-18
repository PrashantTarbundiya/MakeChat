import { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { defaults, extensionApi, preferences } from './utils/extensions';

const empty = { skills: [], sources: [] };
export function useExtensions(chatId, user, shared) {
  const key = JSON.stringify([user?.id, shared ? 'shared' : chatId || '']);
  const [catalog, setCatalog] = useState(empty);
  const [view, setView] = useState({ key, prefs: defaults });
  const [visible, setVisible] = useState(false);
  const [revision, setRevision] = useState(0);
  const queue = useRef(Promise.resolve());
  const prefs = view.key === key ? view.prefs : defaults;
  const signedIn = user?.id && user.id !== 'guest';

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    queue.current
      .then(() => {
        controller.signal.throwIfAborted();
        return extensionApi(
          chatId ? '?chatId=' + encodeURIComponent(chatId) : '',
          null,
          'GET',
          controller.signal,
        );
      })
      .then((data) => {
        if (controller.signal.aborted || !data.skills) return;
        setCatalog(data);
        setView((old) =>
          old.key === key && old.dirty ? old : { key, prefs: preferences(data.chat), loaded: true },
        );
      })
      .catch(() => {
        /* Vanilla chat stays available on older backends. */
      });
    return () => controller.abort();
  }, [key, chatId, signedIn, revision]);

  const change = (delta) => {
    const next = { ...prefs, ...delta };
    setView({ key, prefs: next, dirty: true });
    if (chatId && !delta.values) {
      queue.current = queue.current
        .then(() => extensionApi('/chat/' + chatId, { ...next, values: {} }, 'PUT'))
        .catch(() => toast.error('Could not save chat pins'));
    }
  };
  return {
    signedIn,
    prefs,
    // Omit unknown settings so a fast follow-up can use the pins saved on the server.
    requestPrefs: !chatId || (view.key === key && (view.loaded || view.dirty)) ? prefs : undefined,
    change,
    catalog,
    visible,
    open: () => setVisible(true),
    close: () => setVisible(false),
    refresh: () => setRevision((r) => r + 1),
  };
}
