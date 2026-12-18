import { useState } from 'react';
import { SceneCanvas } from './SceneCanvas';
import { scene } from '../utils/visuals';
import { Expand, Visual } from './WorkspacePreview';
import { Box, Plus } from 'lucide-react';

export function Stage({ data, active, select }) {
  return <SceneCanvas data={data} active={active} onPick={select} autoRotate={data.spin} />;
}
export default function Studio({
  asset,
  setAsset,
  save,
  assets,
  busy,
  open,
  loaded,
  removeAsset,
  canRemove,
  expand,
  setTab,
}) {
  const [idx, choose] = useState(0);
  const library = assets.filter((a) => a.kind === 'artifact' && (a.scene || a.language === '3d'));
  const current = asset;
  function create() {
    choose(0);
    setAsset({
      name: 'New scene',
      language: '3d',
      kind: 'artifact',
      content: JSON.stringify({ shapes: [{ type: 'box' }] }),
    });
  }
  if (!current)
    return (
      <>
        <div className="ws-row">
          <h2>3D studio</h2>
          <button className="primary" disabled={busy} onClick={create}>
            <Plus size={16} />
            New scene
          </button>
        </div>
        {!loaded ? (
          <p>Loading scenes…</p>
        ) : !library.length ? (
          <div className="ws-empty">
            <Box size={28} />
            <h3>No saved scenes yet</h3>
            <p>Create a scene or save a 3D reply as an artifact.</p>
          </div>
        ) : (
          <>
            <p>Choose a saved scene to open its latest version.</p>
            {library.map((row) => (
              <div className="ws-entry" key={row._id}>
                <button
                  className="ws-list"
                  disabled={busy}
                  onClick={() => {
                    choose(0);
                    open(row._id);
                  }}
                >
                  <Box size={17} />
                  <b>{row.name}</b>
                  <span>{row.language}</span>
                </button>
                {canRemove(row) && (
                  <button
                    className="ws-delete"
                    disabled={busy}
                    onClick={() => removeAsset(row)}
                    aria-label={'Delete ' + row.name}
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </>
    );
  const data = scene(current.content);
  const active = Math.min(idx, (data?.shapes.length || 1) - 1);
  const item = data?.shapes[active];
  const update = (patch) => setAsset({ ...current, content: JSON.stringify({ ...data, ...patch }, null, 2) });
  const change = (patch) =>
    update({ shapes: data.shapes.map((s, i) => (i === active ? { ...s, ...patch } : s)) });
  function add(type) {
    update({ shapes: [...data.shapes, { type, pos: [1, 0, 0] }] });
    choose(data.shapes.length);
  }
  return (
    <>
      <div className="ws-row">
        <button disabled={busy} onClick={() => setAsset(null)}>
          All scenes
        </button>
        <h2>{current.name}</h2>
        <Expand item={current} onOpen={expand} />
        <button onClick={() => setTab('Artifacts')}>Source</button>
        <button className="primary" disabled={busy || !current.name.trim()} onClick={() => save(current)}>
          Save scene
        </button>
        {current._id && canRemove(assets.find((row) => row._id === current._id)) && (
          <button className="ws-delete" disabled={busy} onClick={() => removeAsset(current)}>
            Delete scene
          </button>
        )}
      </div>
      <div className="ws-stage ws-visual">
        {item ? (
          <Stage key={current._id || 'new'} data={data} active={active} select={choose} />
        ) : (
          <Visual item={current} />
        )}
      </div>
      <div className="ws-row">
        <input
          value={current.name}
          aria-label="Scene name"
          onChange={(e) => setAsset({ ...current, name: e.target.value })}
        />
        {item && (
          <>
            <button onClick={() => update({ spin: !data.spin })}>{data.spin ? 'Pause' : 'Rotate'}</button>
            <label style={{ display: 'flex' }}>
              Light
              <input
                type="range"
                min="0"
                max="6"
                step=".1"
                value={data.light}
                onChange={(e) => update({ light: +e.target.value })}
              />
            </label>
          </>
        )}
      </div>
      {item && (
        <>
          <div className="ws-row">
            <select aria-label="Object" value={active} onChange={(e) => choose(+e.target.value)}>
              {data.shapes.map((s, i) => (
                <option key={i} value={i}>
                  {i + 1} · {s.type}
                </option>
              ))}
            </select>
            <select
              aria-label="Add object"
              disabled={data.shapes.length >= 100}
              value=""
              onChange={(e) => e.target.value && add(e.target.value)}
            >
              <option value="">Add shape</option>
              {['box', 'sphere', 'torus', 'cone', 'cylinder'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <button
              disabled={data.shapes.length === 1}
              onClick={() => {
                update({ shapes: data.shapes.filter((_, i) => i !== active) });
                choose(0);
              }}
            >
              Remove
            </button>
            <input
              type="color"
              aria-label="Color"
              style={{ height: 36, padding: 4 }}
              value={item.color}
              onChange={(e) => change({ color: e.target.value })}
            />
          </div>
          <label>
            Metalness
            <input
              type="range"
              min="0"
              max="1"
              step=".05"
              value={item.metal}
              onChange={(e) => change({ metal: +e.target.value })}
            />
          </label>
          {['pos', 'scale', 'rotation'].map((k) => (
            <div className="ws-row" key={k}>
              <span style={{ width: 70 }}>
                {k === 'pos' ? 'Position' : k === 'rotation' ? 'Rotation' : 'Scale'}
              </span>
              {item[k].map((v, i) => (
                <label style={{ flex: 1, minWidth: 50 }} key={i}>
                  {'XYZ'[i]} · {v.toFixed(2)}
                  <input
                    style={{ width: '100%' }}
                    type="range"
                    min={k === 'scale' ? 0.1 : -6}
                    max="6"
                    step=".05"
                    value={v}
                    onChange={(e) => change({ [k]: item[k].map((x, j) => (i === j ? +e.target.value : x)) })}
                  />
                </label>
              ))}
            </div>
          ))}
        </>
      )}
    </>
  );
}
