import { useEffect, useState } from 'react';
import { workspace } from '../utils/workspace';
import { runSnippet } from '../utils/runSnippet';
import { Play } from 'lucide-react';

export function Runner({ initial }) {
  const [lang, setLang] = useState(['python', 'py'].includes(initial?.language) ? 'python' : 'javascript');
  const [code, setCode] = useState(initial?.content || 'console.log([2, 4, 8].reduce((a, b) => a + b))');
  const [result, setResult] = useState('');
  const [running, setRunning] = useState(false);
  async function run() {
    setRunning(true);
    try {
      setResult(await runSnippet(lang, code));
    } catch (e) {
      setResult(e.message);
    } finally {
      setRunning(false);
    }
  }
  return (
    <>
      <div className="ws-row">
        <h2>Run code</h2>
        <select aria-label="Runtime" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="javascript">JavaScript</option>
          <option value="python">Python · Skulpt</option>
        </select>
        <button className="primary" onClick={run} disabled={running}>
          <Play size={14} />
          {running ? 'Running…' : 'Run'}
        </button>
      </div>
      <p>Runs locally in a disposable worker. Browser Python supports a subset of the standard library.</p>
      <textarea
        spellCheck={false}
        className="ws-code"
        aria-label="Source code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <pre role="status">{result || 'Output'}</pre>
    </>
  );
}

export function Tasks({ act, busy, setAsset, setTab }) {
  const [prompt, setPrompt] = useState('');
  const [research, setResearch] = useState(true);
  const [items, update] = useState([]);
  const [revision, reload] = useState(0);
  const [selected, select] = useState('');
  const [detail, show] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    let timer;
    async function poll() {
      try {
        const rows = await workspace('/jobs', null, 'GET', c.signal);
        if (c.signal.aborted) return;
        update(rows);
        setError('');
        const row = rows.find((j) => j._id === selected);
        if (row?.status === 'completed' || row?.status === 'failed') {
          const data = await workspace('/jobs/' + selected, null, 'GET', c.signal);
          if (!c.signal.aborted) show(data);
        }
        if (rows.some((j) => ['queued', 'running'].includes(j.status))) timer = setTimeout(poll, 3500);
      } catch (e) {
        if (!c.signal.aborted) setError(e.message);
      }
    }
    poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [selected, revision]);
  function remove(row) {
    const active = ['running', 'queued'].includes(row.status);
    if (!window.confirm((active ? 'Stop and delete' : 'Delete') + ' this task and its result?')) return;
    act(async () => {
      await workspace('/jobs/' + row._id, null, 'DELETE');
      if (selected === row._id) {
        select('');
        show(null);
      }
      update((old) => old.filter((job) => job._id !== row._id));
      reload((n) => n + 1);
      window.dispatchEvent(new Event('makechat-task'));
    });
  }
  async function start() {
    const job = await workspace('/jobs', {
      prompt,
      steps: [...(research ? [{ kind: 'search' }] : []), { kind: 'write' }, { kind: 'review' }],
    });
    window.dispatchEvent(new Event('makechat-task'));
    update([job, ...items]);
    select(job._id);
    setPrompt('');
  }
  return (
    <>
      <h2>Background tasks</h2>
      <p>Tasks are private to your account. You can close this panel and return for the result.</p>
      <textarea
        placeholder="What should the agent investigate?"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        maxLength={6000}
      />
      <div className="ws-row">
        <label style={{ display: 'flex' }}>
          <input type="checkbox" checked={research} onChange={(e) => setResearch(e.target.checked)} />
          Deep research with web sources
        </label>
        <button className="primary" onClick={() => act(start)} disabled={busy || !prompt.trim()}>
          Start task
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {items.map((row) => (
        <section key={row._id}>
          <div className="ws-entry">
            <button className="ws-list" onClick={() => select(row._id === selected ? '' : row._id)}>
              {row.prompt.slice(0, 90)}
              <span>{row.status}</span>
            </button>
            <button
              className="ws-delete"
              disabled={busy}
              aria-label={'Delete task ' + row.prompt.slice(0, 40)}
              onClick={() => remove(row)}
            >
              Delete
            </button>
          </div>
          {row._id === selected && (
            <>
              <p>{row.activity?.join(' → ') || 'Waiting for worker'}</p>
              {row.error && <p>{row.error}</p>}
              {['running', 'queued'].includes(row.status) && (
                <button
                  onClick={() =>
                    act(async () => {
                      await workspace('/jobs/' + row._id + '/cancel', {});
                      select('');
                    })
                  }
                >
                  Cancel
                </button>
              )}
              {detail?._id === row._id && (
                <>
                  {detail.output && <pre>{detail.output}</pre>}
                  {detail.status === 'failed' && detail.sources?.length > 0 && <p>Sources collected before the task stopped</p>}
                  {detail.sources?.map((s, i) => (
                    <a
                      className="block text-emerald-300 underline"
                      href={s.url}
                      rel="noreferrer"
                      target="_blank"
                      key={s.url}
                    >
                      [{i + 1}] {s.title} · {s.read ? 'Page' : 'Snippet'}
                    </a>
                  ))}
                  {detail.output && <button
                    onClick={() => {
                      setAsset({
                        name: row.prompt.slice(0, 70),
                        kind: 'artifact',
                        language: 'markdown',
                        content:
                          detail.output +
                          '\n\n' +
                          detail.sources.map((s, i) => '[' + (i + 1) + '] ' + s.url).join('\n'),
                      });
                      setTab('Artifacts');
                    }}
                  >
                    Edit as artifact
                  </button>}
                </>
              )}
            </>
          )}
        </section>
      ))}
    </>
  );
}
