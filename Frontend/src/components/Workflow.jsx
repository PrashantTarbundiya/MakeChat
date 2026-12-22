import { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown, Trash2, GripVertical } from 'lucide-react';
import { workspace } from '../utils/workspace';
import toast from 'react-hot-toast';

const kinds = { search: 'Web search', write: 'Draft', review: 'Review', code: 'JavaScript' };
const fresh = (kind) => ({ kind, model: 'nemotron', instruction: '' });
function parse(text) {
  try {
    const steps = JSON.parse(text);
    if (
      !Array.isArray(steps) ||
      steps.length < 1 ||
      steps.length > 6 ||
      !steps.every((s) => s && Object.hasOwn(kinds, s.kind) && typeof s.instruction === 'string')
    )
      return null;
    return steps;
  } catch {
    return null;
  }
}
export function Flow({ asset, setAsset, save, assets, open, act, busy, setTab, canRemove, removeAsset }) {
  const [prompt, setPrompt] = useState('');
  const current = asset || {
    name: 'Research brief',
    kind: 'flow',
    content: JSON.stringify(['search', 'write', 'review'].map(fresh)),
  };
  const steps = parse(current.content);
  if (!steps)
    return (
      <p>
        Invalid workflow. <button onClick={() => setAsset(null)}>Start again</button>
      </p>
    );
  const update = (next) => setAsset({ ...current, content: JSON.stringify(next) });
  const edit = (i, patch) => update(steps.map((s, j) => (i === j ? { ...s, ...patch } : s)));
  function move(i, to) {
    if (!Number.isInteger(i) || i < 0 || i >= steps.length || to < 0 || to >= steps.length) return;
    const next = steps.slice();
    next.splice(to, 0, next.splice(i, 1)[0]);
    update(next);
  }
  return (
    <>
      <div className="ws-row">
        <h2>Workflow builder</h2>
        <button disabled={busy} onClick={() => setAsset(null)}>
          New workflow
        </button>
        <select
          disabled={busy}
          aria-label="Load workflow"
          value={current._id || ''}
          onChange={(e) => e.target.value && open(e.target.value)}
        >
          <option value="">Open</option>
          {assets
            .filter((a) => a.kind === 'flow')
            .map((a) => (
              <option value={a._id} key={a._id}>
                {a.name}
              </option>
            ))}
        </select>
        <button className="primary" disabled={busy || !current.name.trim()} onClick={() => save(current)}>
          Save workflow
        </button>
        {current._id && canRemove(assets.find((row) => row._id === current._id)) && (
          <button className="ws-delete" disabled={busy} onClick={() => removeAsset(current)}>
            Delete workflow
          </button>
        )}
      </div>
      <label>
        Workflow name
        <input
          value={current.name}
          maxLength={100}
          onChange={(e) => setAsset({ ...current, name: e.target.value })}
        />
      </label>
      <p>Each step uses the previous result. Drag steps or use the arrows to reorder.</p>
      {steps.map((step, i) => (
        <section
          className="ws-step"
          key={i}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const value = e.dataTransfer.getData('text/workflow');
            if (value) move(Number(value), i);
          }}
        >
          <div className="ws-row">
            <span
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/workflow', String(i))}
              style={{ cursor: 'grab' }}
            >
              <GripVertical size={16} />
            </span>
            <span className="ws-step-index">{i + 1}</span>
            <select
              aria-label={'Step ' + (i + 1)}
              value={step.kind}
              onChange={(e) => edit(i, fresh(e.target.value))}
            >
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {['review', 'write'].includes(step.kind) && (
              <select
                value={step.model}
                aria-label="Step model"
                onChange={(e) => edit(i, { model: e.target.value })}
              >
                <option value="nemotron">Nemotron Ultra</option>
                <option value="lightning">Nemotron Lightning</option>
                <option value="deepseek">DeepSeek</option>
              </select>
            )}
            <div className="ws-step-controls">
              <button disabled={!i} aria-label="Move up" onClick={() => move(i, i - 1)}>
                <ArrowUp size={14} />
              </button>
              <button disabled={i === steps.length - 1} aria-label="Move down" onClick={() => move(i, i + 1)}>
                <ArrowDown size={14} />
              </button>
              <button
                aria-label="Remove step"
                disabled={steps.length === 1}
                onClick={() => update(steps.filter((_, j) => i !== j))}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          <textarea
            maxLength={4000}
            placeholder={
              step.kind === 'code'
                ? 'return input.previous || input.prompt'
                : step.kind === 'search'
                  ? 'Search query, defaults to task input'
                  : 'Additional instructions'
            }
            value={step.instruction}
            onChange={(e) => edit(i, { instruction: e.target.value })}
          />
        </section>
      ))}
      <button disabled={steps.length >= 6} onClick={() => update([...steps, fresh('write')])}>
        Add step
      </button>
      <label>
        Task input
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={6000}
          placeholder="What should this workflow work on?"
        />
      </label>
      <p>
        Review shared steps before running. Web queries and model steps use external providers. The task input
        and run stay private to your account.
      </p>
      <button
        className="primary"
        disabled={busy || !prompt.trim() || steps.some((s) => s.kind === 'code' && !s.instruction.trim())}
        onClick={() =>
          act(async () => {
            await workspace('/jobs', { prompt, steps });
            window.dispatchEvent(new Event('makechat-task'));
            setAsset(null);
            setTab('Tasks');
          })
        }
      >
        Run workflow
      </button>
    </>
  );
}

export function Team({ project, scope, act, refresh, switchProject }) {
  const [code, setCode] = useState('');
  const [join, setJoin] = useState('');
  function invite(revoke) {
    act(async () => {
      const row = await workspace('/projects/' + scope + '/invite', { revoke });
      setCode(row.code);
      if (revoke) toast.success('Invite revoked');
    });
  }
  return (
    <>
      <h2>Project members</h2>
      <p>
        Members can read project instructions and notes, and edit shared artifacts, canvases and workflows.
        Chat history, personal memory and tasks stay private.
      </p>
      {scope ? (
        <section>
          <h3>{project.name}</h3>
          {project.isOwner ? (
            <>
              <div className="ws-row">
                <button className="primary" onClick={() => invite(false)}>
                  Create invite code
                </button>
                <button onClick={() => invite(true)}>Revoke code</button>
              </div>
              {code && (
                <>
                  <label>
                    Single use · expires in 24 hours
                    <input readOnly onFocus={(e) => e.target.select()} value={code} />
                  </label>
                  <button
                    onClick={() =>
                      act(async () => {
                        await navigator.clipboard.writeText(code);
                        toast.success('Copied');
                      })
                    }
                  >
                    Copy invite
                  </button>
                </>
              )}
              {project.people?.map((person) => (
                <div key={person._id} className="ws-row">
                  {person.name}
                  <button
                    onClick={() =>
                      act(async () => {
                        await workspace('/projects/' + scope + '/remove', { member: person._id });
                        refresh();
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          ) : (
            <p>You can edit shared work. Only the owner can invite or remove members.</p>
          )}
        </section>
      ) : (
        <p>Select a project above to manage its members.</p>
      )}
      <label>
        Join with a code
        <input
          value={join}
          placeholder="Invite code"
          autoComplete="off"
          onChange={(e) => setJoin(e.target.value.trim())}
        />
      </label>
      <button
        disabled={join.length !== 48}
        onClick={() =>
          act(async () => {
            const row = await workspace('/join', { code: join });
            switchProject(row._id);
            toast.success('Joined ' + row.name);
          })
        }
      >
        Join project
      </button>
    </>
  );
}

export function Analytics() {
  const [period, choose] = useState(30);
  const [today] = useState(Date.now);
  const [data, show] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    workspace('/analytics?days=' + period, null, 'GET', c.signal)
      .then(show)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [period]);
  const max = Math.max(1, ...(data?.days || []).map((d) => d.count));
  const days = Array.from({ length: period }, (_, i) =>
    new Date(today - (period - i - 1) * 86400000).toISOString().slice(0, 10),
  );
  return (
    <>
      <div className="ws-row">
        <h2>My usage</h2>
        <select
          value={period}
          onChange={(e) => {
            show(null);
            setError('');
            choose(+e.target.value);
          }}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <h3>{data.models.reduce((n, r) => n + r.count, 0).toLocaleString()} text requests</h3>
          <div style={{ height: 132, display: 'flex', gap: 3, alignItems: 'end' }}>
            {days.map((day) => {
              const n = data.days.find((d) => d._id === day)?.count || 0;
              return (
                <div
                  key={day}
                  title={day + ' · ' + n}
                  style={{
                    background: n ? '#6ed5ad' : '#353539',
                    borderRadius: 3,
                    height: Math.max(2, (n / max) * 128),
                    flex: 1,
                  }}
                />
              );
            })}
          </div>
          <div className="ws-row" style={{ justifyContent: 'space-between' }}>
            <span>{days[0]}</span>
            <span>Today · UTC</span>
          </div>
          {data.models.map((row) => (
            <section key={row._id} className="ws-step">
              <strong>
                {row._id} · {row.count} requests
              </strong>
              <p>
                ≈ {row.input.toLocaleString()} input and {row.output.toLocaleString()} output tokens
              </p>
              <p>
                {(row.milliseconds / 1000).toFixed(1)}s average · {row.fallbacks} backup runs · {row.failures}{' '}
                failures
              </p>
            </section>
          ))}
          <h3>Background jobs</h3>
          {data.jobs?.length ? (
            data.jobs.map((r) => (
              <p key={r._id}>
                {r.count} {r._id} · ≈ {r.tokens.toLocaleString()} tokens
              </p>
            ))
          ) : (
            <p>No jobs in this period.</p>
          )}
          <p>
            Estimates cover new text requests across your projects. Temporary chats are excluded. Council and
            tool subrequests are not counted separately.
          </p>
        </>
      )}
    </>
  );
}
