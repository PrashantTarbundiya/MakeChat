import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { createGeneration, finishReply, promptFor } from './utils/generation';
import { forkChat, loadChat, makeUserMessage, saveChat, streamChat } from './utils/chatRequests';
import { createSaveQueue } from './utils/saveQueue';

export function useConversation(user, isShared) {
  const { chatId, token } = useParams();
  const navigate = useNavigate();
  const key = isShared ? `shared/${token}` : chatId || '';
  const [view, setView] = useState({ key: '', messages: [] });
  const [active, setActive] = useState(new Map());
  const runs = useRef(new Map());
  const currentKey = useRef(key);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const [writes] = useState(() => createSaveQueue(saveChat, refresh, () =>
    toast.error('Chat save failed. Keep this tab open and try again.')));

  useEffect(() => {
    currentKey.current = key;
    const jobs = runs.current;
    const controller = new AbortController();
    const { signal } = controller;
    const open = async () => {
      const run = jobs.get(key);
      run?.resume();
      const local = run?.messages ?? writes.get(key);
      const messages = local ?? (key ? (await loadChat(key, signal)).messages : []);
      if (!signal.aborted) setView({ key, messages });
    };
    open().catch(() => {
      if (signal.aborted) return;
      toast.error('Failed to load chat');
      navigate('/chat', { replace: true });
    });
    return () => {
      controller.abort();
      // Drafts have no persistent identity that could be resumed in the sidebar.
      if (!key || isShared) jobs.get(key)?.controller.abort();
    };
  }, [key, isShared, navigate, writes]);

  useEffect(() => {
    const jobs = runs.current;
    function checkpoint() {
      for (const [id, run] of jobs) {
        if (!id || id.startsWith('shared/') || run.phase !== 'streaming' || writes.get(id)) continue;
        const { content, thinking } = run.partial();
        const messages = content || thinking ? [...run.messages, {
          role: 'assistant', content: content + ' [Incomplete]', thinking, model: run.model, mode: run.mode
        }] : run.messages;
        saveChat(id, messages, undefined, true).catch(() => {});
      }
    }
    window.addEventListener('beforeunload', checkpoint);
    return () => {
      window.removeEventListener('beforeunload', checkpoint);
      jobs.forEach(run => run.controller.abort());
      jobs.clear();
    };
  }, [writes]);

  const opening = view.key !== key;
  const messages = opening ? [] : view.messages;
  const run = active.get(key);

  function update(id, next) {
    setView(previous => previous.key === id ? { key: id, messages: next } : previous);
  }

  async function send(text, files, model, { editIndex, previous } = {}) {
    if (!user || user.id === 'guest' || !localStorage.getItem('token')) {
      window.location.href = '/login';
      return;
    }
    const jobs = runs.current;
    if (opening || jobs.has(key)) return;
    const prompt = promptFor(text, previous?.mode);
    const job = createGeneration(model, prompt.mode, messages);
    const { signal } = job.controller;
    let id = key;
    jobs.set(id, job);
    setActive(new Map(jobs));

    let outcome = 'completed';
    try {
      const userMessage = previous ? null : await makeUserMessage(prompt, files[0], signal);
      signal.throwIfAborted();
      const next = previous ? messages.slice(0, -1)
        : [...messages.slice(0, editIndex ?? messages.length), userMessage];
      if (!id || isShared) {
        const chat = isShared ? await forkChat(token, signal) : await saveChat(null, next, signal);
        signal.throwIfAborted();
        jobs.delete(id);
        id = chat._id;
        jobs.set(id, job);
        setActive(new Map(jobs));
        setView({ key: id, messages: next });
        navigate(`/chat/${id}`, { replace: true });
        refresh();
      } else {
        update(id, next);
      }
      job.messages = next;
      job.transition('streaming');
      await streamChat(job, id, user.id, prompt.message, files);
    } catch (error) {
      outcome = signal.aborted ? 'stopped' : 'failed';
      if (!signal.aborted) toast.error(error.message || 'Could not generate a response.');
    } finally {
      const started = job.phase === 'streaming';
      const reply = finishReply(job, outcome, previous);
      if (jobs.get(id) === job) {
        if (started) {
          const next = reply ? [...job.messages, reply] : job.messages;
          update(id, next);
          if (!previous || reply !== previous) writes.save(id, next);
        }
        jobs.delete(id);
        setActive(new Map(jobs));
      }
    }
  }

  function selectVersion(index, version) {
    if (opening || run) return;
    const message = messages[index];
    if (message.versions?.[version] === undefined) return;
    const next = messages.slice();
    next[index] = { ...message, content: message.versions[version], currentVersion: version };
    update(key, next);
    if (chatId) writes.save(chatId, next);
  }

  function discard(id) {
    const jobs = runs.current;
    jobs.get(id)?.controller.abort();
    jobs.delete(id);
    setActive(new Map(jobs));
    if (id === currentKey.current) navigate('/chat', { replace: true });
  }

  return { messages, run, opening, send, selectVersion, revision, active, discard,
    stop: () => run?.controller.abort() };
}
