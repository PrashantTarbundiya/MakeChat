import { useState, useEffect, useRef, useMemo, memo, useLayoutEffect } from 'react';
import { GripHorizontal, Trash2, X } from 'lucide-react';
import { workspace, canvasPoint, fitBoard, nextSlot, visualKind, artifactFrom } from '../utils/workspace';
import { cards, linksFor } from '../utils/visuals';
import { Visual, Expand } from './WorkspacePreview';

const CardContent = memo(function CardContent({ language, content }) {
  return (
    <div className="ws-visual">
      <Visual item={{ language, content }} />
    </div>
  );
});
const mime = 'application/x-makechat-artifact';
const origin = { x: 0, y: 0, z: 1 };
export function Board({
  asset,
  setAsset,
  assets,
  open,
  save,
  busy,
  scope,
  act,
  removeAsset,
  canRemove,
  expand,
}) {
  const [view, move] = useState(origin);
  const [top, raise] = useState(null);
  const [over, highlight] = useState(false);
  const drag = useRef(null),
    board = useRef(null);
  const current = asset || { kind: 'board', name: 'Untitled canvas', content: '[]' };
  const rows = useMemo(
    () => cards(current.content).map((r, i) => ({ ...r, id: r.id || 'card-' + i })),
    [current.content],
  );
  const snapshots = assets.filter((a) => a.kind === 'artifact');
  const saved = assets.find((a) => a._id === current._id);
  const fit = () => {
    if (board.current) move(fitBoard(rows, board.current.clientWidth, board.current.clientHeight));
  };
  const lastBoard = useRef(null);
  useLayoutEffect(() => {
    if (lastBoard.current === current._id) return;
    lastBoard.current = current._id;
    drag.current = null;
    raise(null);
    if (current._id && board.current)
      move(fitBoard(rows, board.current.clientWidth, board.current.clientHeight));
    else move(origin);
  }, [current._id, rows]);

  function update(next) {
    setAsset({ ...current, content: JSON.stringify(next) });
  }
  function patch(index, fields) {
    update(rows.map((row, i) => (i === index ? { ...row, ...fields } : row)));
  }
  function zoom(step) {
    const z = Math.min(3, Math.max(0.01, view.z * step));
    const cx = board.current.clientWidth / 2,
      cy = board.current.clientHeight / 2;
    move({ z, x: cx - ((cx - view.x) * z) / view.z, y: cy - ((cy - view.y) * z) / view.z });
  }
  function add(data, point) {
    if (rows.length >= 50) throw Error('This canvas already has 50 cards.');
    const id = crypto.randomUUID();
    const { x, y } = point || nextSlot(rows, board.current.clientWidth, view);
    const next = [...rows, { ...data, id, x, y }];
    if (JSON.stringify(next).length > 400000)
      throw Error('This item does not fit in the canvas. Start another canvas or remove some cards.');
    update(next);
    if (!point) move(fitBoard(next, board.current.clientWidth, board.current.clientHeight));
    raise(id);
  }
  async function addAsset(id, point) {
    if (!snapshots.some((a) => a._id === id)) throw Error('Choose an artifact in this project.');
    const a = await workspace('/assets/' + id + (scope ? '?projectId=' + scope : ''));
    if (a.kind !== 'artifact') throw Error('Choose an artifact.');
    add({ name: a.name, language: a.language, content: a.content }, point);
  }
  function drop(e) {
    e.preventDefault();
    highlight(false);
    if (busy) return;
    const point = canvasPoint(e.clientX, e.clientY, board.current.getBoundingClientRect(), view);
    const id = e.dataTransfer.getData(mime);
    const file = e.dataTransfer.files[0];
    const text = e.dataTransfer.getData('text/plain');
    act(async () => {
      if (id) return addAsset(id, point);
      if (file && (!/\.(txt|md|json|mermaid|mmd|csv|html)$/i.test(file.name) || file.size > 400000))
        throw Error('Drop a text, JSON, Markdown, Mermaid, CSV or HTML file under 400 KB.');
      const content = file ? await file.text() : text;
      if (!content?.trim()) throw Error('Drop a saved artifact, file or selected text.');
      const parsed = artifactFrom(content);
      const language = /\.(mmd|mermaid)$/i.test(file?.name || '') ? 'mermaid' : parsed.language;
      add({ name: file?.name || 'Note', content: parsed.content, language }, point);
    });
  }
  function start(e, index) {
    if (busy || e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    if (index >= 0) {
      e.currentTarget.focus();
      raise(rows[index].id);
    }
    const element = index < 0 ? board.current.firstElementChild : e.currentTarget.closest('article');
    board.current.setPointerCapture(e.pointerId);
    drag.current = {
      index,
      element,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      base: index < 0 ? view : rows[index],
    };
  }
  function shift(e, end = false) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (d.index < 0) {
      move({ ...view, x: d.base.x + dx, y: d.base.y + dy });
    } else if (end) {
      d.element.style.transform = '';
      patch(d.index, { x: d.base.x + dx / view.z, y: d.base.y + dy / view.z });
    } else d.element.style.transform = `translate(${dx / view.z}px,${dy / view.z}px)`;
    if (end) drag.current = null;
  }
  function cancel() {
    if (drag.current?.index >= 0) drag.current.element.style.transform = '';
    drag.current = null;
  }
  let scenes = 0;
  return (
    <>
      <div className="ws-row">
        <input
          aria-label="Canvas name"
          maxLength={100}
          value={current.name}
          onChange={(e) => setAsset({ ...current, name: e.target.value })}
        />
        <button
          disabled={busy}
          onClick={() => {
            setAsset(null);
            move(origin);
          }}
        >
          New canvas
        </button>
        <select
          disabled={busy}
          value={current._id || ''}
          aria-label="Open canvas"
          onChange={(e) => e.target.value && open(e.target.value)}
        >
          <option value="">Open canvas</option>
          {assets
            .filter((a) => a.kind === 'board')
            .map((a) => (
              <option value={a._id} key={a._id}>
                {a.name}
              </option>
            ))}
        </select>
        <button className="primary" disabled={busy || !current.name.trim()} onClick={() => save(current)}>
          Save canvas
        </button>
        {saved && canRemove(saved) && (
          <button
            className="ws-delete"
            aria-label="Delete canvas"
            disabled={busy}
            onClick={() => removeAsset(current)}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <div className="ws-row">
        <button
          disabled={busy || rows.length >= 50}
          onClick={() => act(() => add({ name: 'Note', content: '' }))}
        >
          Add note
        </button>
        <select
          aria-label="Add artifact"
          disabled={busy || rows.length >= 50}
          value=""
          onChange={(e) => {
            const id = e.target.value;
            if (id) act(() => addAsset(id));
          }}
        >
          <option value="">Add artifact</option>
          {snapshots.map((a) => (
            <option value={a._id} key={a._id}>
              {a.name}
            </option>
          ))}
        </select>
        <button aria-label="Zoom out" onClick={() => zoom(0.8)}>
          −
        </button>
        <button title="Reset view" onClick={() => move(origin)}>
          {Math.round(view.z * 100)}%
        </button>
        <button aria-label="Zoom in" onClick={() => zoom(1.25)}>
          +
        </button>
        <button onClick={fit}>Fit all</button>
      </div>
      {snapshots.length > 0 && (
        <div className="ws-shelf" aria-label="Saved artifacts">
          {snapshots.map((a) => (
            <button
              key={a._id}
              title={'Drag or click to add ' + a.name}
              draggable
              disabled={busy || rows.length >= 50}
              onDragStart={(e) => {
                e.dataTransfer.setData(mime, a._id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => act(() => addAsset(a._id))}
            >
              <GripHorizontal size={14} />
              {a.name}
            </button>
          ))}
        </div>
      )}
      <p>Drop an artifact, text or a file here. Drag a card title to move it or the background to pan.</p>
      <div
        className="ws-board"
        ref={board}
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          highlight(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) highlight(false);
        }}
        onDrop={drop}
        onPointerDown={(e) => start(e, -1)}
        onPointerMove={(e) => shift(e)}
        onPointerUp={(e) => shift(e, true)}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <div
          style={{ transformOrigin: '0 0', transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }}
        >
          {rows.map((item, i) => {
            const kind = visualKind(item.language, item.content);
            const compact = kind === '3d' && ++scenes > 3;
            return (
              <article
                key={item.id}
                style={{ left: item.x, top: item.y, zIndex: item.id === top ? 2 : 1 }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  raise(item.id);
                }}
              >
                <div>
                  <button
                    className="ws-handle"
                    title="Drag or use arrow keys"
                    aria-label={'Move ' + item.name}
                    onPointerDown={(e) => start(e, i)}
                    onKeyDown={(e) => {
                      const delta = {
                        ArrowUp: [0, -1],
                        ArrowDown: [0, 1],
                        ArrowLeft: [-1, 0],
                        ArrowRight: [1, 0],
                      }[e.key];
                      if (!delta) return;
                      e.preventDefault();
                      const step = e.shiftKey ? 40 : 8;
                      patch(i, { x: item.x + delta[0] * step, y: item.y + delta[1] * step });
                    }}
                  >
                    <GripHorizontal size={15} />
                    <b>{item.name}</b>
                  </button>
                  <Expand item={item} onOpen={expand} />
                  <button
                    aria-label="Remove card"
                    disabled={busy}
                    onClick={() => update(rows.filter((_, j) => j !== i))}
                  >
                    <X size={15} />
                  </button>
                </div>
                {compact ? (
                  <button onClick={() => expand(item)}>Open 3D preview</button>
                ) : kind ? (
                  <CardContent language={item.language} content={item.content} />
                ) : (
                  <textarea
                    disabled={busy}
                    aria-label={'Card ' + (i + 1)}
                    value={item.content}
                    onChange={(e) => patch(i, { content: e.target.value })}
                  />
                )}
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}
export function Brain({
  scope,
  navigate,
  setTab,
  open,
  assets,
  canRemove,
  removeAsset,
  removeChat,
  act,
  busy,
}) {
  const [rows, show] = useState(null);
  const [idx, select] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    workspace('/brain' + (scope ? '?projectId=' + scope : ''), null, 'GET', c.signal)
      .then(show)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [scope]);
  if (!rows?.length)
    return (
      <p>
        {error || (!rows ? 'Connecting sources…' : 'Save a conversation or artifact to see connections.')}
      </p>
    );
  const row = rows[idx] || rows[0];
  const file = assets.find((a) => a._id === row._id);
  const neighbors = linksFor(rows)
    .filter((l) => l.i === idx || l.j === idx)
    .slice(0, 8)
    .map((l) => ({ n: l.i === idx ? l.j : l.i, words: l.shared }));
  return (
    <>
      <h2>Knowledge brain</h2>
      <p>Shared terms across recent chats, artifacts and personal memories. Select a topic to explore.</p>
      <select
        style={{ maxWidth: '100%' }}
        value={idx}
        aria-label="Explore topic"
        onChange={(e) => select(+e.target.value)}
      >
        {rows.map((r, i) => (
          <option value={i} key={r._id}>
            {r.title}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 550 370" style={{ width: '100%', background: '#19191c', borderRadius: 12 }}>
        {neighbors.map(({ n, words }, i) => {
          const angle = (i * Math.PI * 2) / neighbors.length;
          const x = 275 + 186 * Math.cos(angle),
            y = 185 + 144 * Math.sin(angle);
          return (
            <g
              key={n}
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => select(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') select(n);
              }}
            >
              <title>{words.join(', ')}</title>
              <line x1="275" y1="185" x2={x} y2={y} stroke="#53645f" strokeWidth={words.length} />
              <rect x={x - 74} y={y - 16} width="148" height="32" rx="10" fill="#363639" />
              <text x={x} y={y + 4} fill="#fff" textAnchor="middle" fontSize="13">
                {rows[n].title.slice(0, 17)}
              </text>
            </g>
          );
        })}
        <rect x="195" y="164" width="160" height="42" rx="14" fill="#7be1bc" />
        <text x="275" y="190" textAnchor="middle" fill="#14211c">
          {row.title.slice(0, 16)}
        </text>
      </svg>
      {!neighbors.length && <p>No shared terms found for this topic.</p>}
      <h3>{row.title}</h3>
      <pre>{row.text}</pre>
      {row.kind === 'memory' && (
        <button
          className="ws-delete"
          disabled={busy}
          onClick={() => {
            if (!window.confirm('Delete this saved memory?')) return;
            act(async () => {
              await workspace('/memories/' + row._id, null, 'DELETE');
              select(0);
              show(rows.filter((r) => r._id !== row._id));
            });
          }}
        >
          Delete memory
        </button>
      )}
      {file && canRemove(file) && (
        <button className="ws-delete" disabled={busy} onClick={() => removeAsset(file)}>
          Delete artifact
        </button>
      )}
      {row.kind === 'chat' && (
        <button className="ws-delete" disabled={busy} onClick={() => removeChat(row)}>
          Delete chat
        </button>
      )}
      {row.kind === 'chat' && <button onClick={() => navigate('/chat/' + row._id)}>Open chat</button>}
      {row.kind === 'artifact' && (
        <button
          onClick={() => {
            open(row._id);
            setTab('Artifacts');
          }}
        >
          Open artifact
        </button>
      )}
    </>
  );
}
