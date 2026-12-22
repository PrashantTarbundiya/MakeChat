import { connection } from './utils/apiFetch';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { createGeneration, finishReply, promptFor, webSearchIssue } from './utils/generation';
import { forkChat, loadChat, makeUserMessage, saveChat, streamChat } from './utils/chatRequests';
import { createSaveQueue } from './utils/saveQueue';

export function useConversation(user, isShared, extensions, options) {
  const { chatId, token } = useParams();
  const navigate = useNavigate();
  const [params]=useSearchParams();
  const temporary=!isShared && !chatId && params.get('temporary')==='1';
  const draftProject=!temporary && !chatId && !isShared ? params.get('project') : null;
  const draft=temporary || !!draftProject;
  const key = temporary ? 'temporary' : draftProject ? 'project/'+draftProject : isShared ? `shared/${token}` : chatId || '';
  const [view, setView] = useState({ key: '', messages: [] });
  const [active, setActive] = useState(new Map());
  const runs = useRef(new Map());
  const currentKey = useRef(key);
  const [savingTemporary, setSavingTemporary] = useState(false);
  const saving = useRef(false);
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
      const record=!local && key && !draft ? await loadChat(key,signal) : null;
      const messages=local ?? record?.messages ?? [];
      if (!signal.aborted) setView(old=>({key,messages,projectId:record?.projectId||draftProject||run?.projectId||(old.key===key?old.projectId:null)}));
    };
    open().catch(() => {
      if (signal.aborted) return;
      toast.error('Failed to load chat');
      navigate('/chat', { replace: true });
    });
    return () => {
      controller.abort();
      // Drafts have no persistent identity that could be resumed in the sidebar.
      if (!key || draft || isShared) jobs.get(key)?.controller.abort();
    };
  }, [key, isShared, navigate, writes,draft,draftProject]);

  useEffect(() => {
    const jobs = runs.current;
    function checkpoint() {
      for (const [id, run] of jobs) {
        if (!id || id==='temporary' || id.startsWith('project/') || id.startsWith('shared/') || run.phase !== 'streaming' || writes.get(id)) continue;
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
    setView(previous => previous.key === id ? { ...previous,key: id, messages: next } : previous);
  }

  async function send(text, files, model, { editIndex, previous, decision, webSearch = false } = {}) {
    if (!user || user.id === 'guest' || !localStorage.getItem('token')) {
      window.location.href = '/login';
      return;
    }
    const jobs = runs.current;
    if (opening || saving.current || jobs.has(key)) return;
    const prompt = promptFor(text, previous?.mode, webSearch);
    if (webSearch) {
      const issue = webSearchIssue(prompt.content, model);
      if (issue) {
        toast.error(issue);
        return false;
      }
    }
    const job = createGeneration(model, prompt.mode, messages, prompt.content);
    job.projectId=view.projectId;
    const { signal } = job.controller;
    let id = key;
    jobs.set(id, job);
    setActive(new Map(jobs));

    let outcome = 'completed';
    try {
      await connection.wait(signal);
      const userMessage = previous ? null : await makeUserMessage(prompt, temporary ? null : files[0], signal);
      signal.throwIfAborted();
      if (userMessage && webSearch) userMessage.webSearch = true;
      const next = previous ? messages.slice(0, -1)
        : [...messages.slice(0, editIndex ?? messages.length), userMessage];
      if (!id || draftProject || isShared) {
        const pins = extensions && { ...extensions, values: undefined };
        const chat = isShared
          ? await forkChat(token, signal, pins)
          : await saveChat(null, next, signal, false, { projectId: draftProject, extensions: pins });
        signal.throwIfAborted();
        jobs.delete(id);
        id = chat._id;
        jobs.set(id, job);
        setActive(new Map(jobs));
        setView({ key: id, messages: next,projectId:draftProject });
        navigate(`/chat/${id}`, { replace: true });
        refresh();
      } else {
        update(id, next);
      }
      job.messages = next;
      job.transition('streaming');
      await streamChat(job, id, prompt.message, files, {
        ...options, temporary, webSearch, extensions: temporary || webSearch ? null : extensions, decision,
      });
    } catch (error) {
      outcome = signal.aborted ? 'stopped' : 'failed';
      if (!signal.aborted) toast.error(error.message || 'Could not generate a response.');
      if (job.phase === 'preparing' && currentKey.current === key && !signal.aborted) return false;
    } finally {
      const started = job.phase === 'streaming';
      const reply = finishReply(job, outcome, decision && outcome==='completed' ? undefined : previous);
      if (decision && reply && reply !== previous) {
        reply.toolCalls = [...previous.toolCalls.filter(c=>c.status!=='pending'), ...(reply.toolCalls || [])];
      }
      if (jobs.get(id) === job) {
        if (started) {
          const next = reply ? [...job.messages, reply] : job.messages;
          update(id, next);
          if (!temporary && (!previous || reply !== previous)) writes.save(id, next);
        }
        jobs.delete(id);
        setActive(new Map(jobs));
      }
    }
  }

  async function saveTemporary() {
    if (!temporary || opening || !messages.length || runs.current.has(key) || saving.current) return;
    saving.current = true;
    setSavingTemporary(true);
    try {
      // Only this explicit action promotes the in-memory transcript to a regular chat.
      const chat = await saveChat(null, messages, AbortSignal.timeout(30000));
      if (!chat?._id) throw new Error('Missing saved chat');
      refresh();
      if (currentKey.current === key) navigate('/chat/' + chat._id, { replace: true });
      toast.success('Saved to chat history');
    } catch {
      toast.error('Could not confirm the save. Check your history before retrying.');
    } finally {
      saving.current = false;
      setSavingTemporary(false);
    }
  }

  function movedChat(id, projectId) {
    const running = runs.current.get(id);
    if (running) running.projectId = projectId;
    setView(old => old.key === id ? { ...old, projectId } : old);
  }

  function decide(approvalId, decision) {
    const previous = messages.at(-1);
    if (!chatId || !previous?.toolCalls?.some(c=>c.status==='pending' && c.approvalId===approvalId)) return;
    send(messages.at(-2)?.content || '',[],previous.model,{ previous, decision:{ approvalId,decision } });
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

  return { temporary, saveTemporary, savingTemporary, movedChat, projectId:opening?null:view.projectId,messages, run, opening, send, selectVersion, revision, active, discard, decide,
    stop: () => run?.controller.abort() };
}
