import { useState, useRef, useEffect } from 'react';
import { LayoutGrid, SlidersHorizontal } from 'lucide-react';
import { shortName, toggle } from '../utils/extensions';
import './extensionControls.css';
import { appLogos } from '../utils/appLogos';

function AppIcon({ app }) {
  if (!Object.hasOwn(appLogos, app)) return null;
  return <img alt="" className="w-5 h-5 object-contain rounded bg-white p-0.5" src={appLogos[app]} />;
}

export function ExtensionBar({ ext, input, choices, choose, cursor, setCursor }) {
  const [open, setOpen] = useState(false);
  const bar = useRef(null);
  const pinButton = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!bar.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        pinButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const { prefs, change, catalog } = ext;
  const skills = catalog.skills.filter(
    (s) => prefs.skills.includes(s.slug) || s.enabledByDefault || input.split(/\s/)[0] === '/' + s.slug,
  );
  const variables = skills.flatMap((s) => s.variables || []);
  for (const source of catalog.sources) {
    for (const item of source.catalog?.prompts || []) {
      if (input.split(/\s/).includes('/' + shortName(source, item.name))) {
        for (const arg of item.arguments || []) variables.push({ key: arg.name });
      }
    }
  }
  const hints =
    input.length > 3 && !input.startsWith('/')
      ? catalog.skills
          .filter(
            (s) =>
              s.triggers?.some((t) => t && input.toLowerCase().includes(t.toLowerCase())) &&
              !skills.includes(s),
          )
          .slice(0, 2)
      : [];
  const options = [
    ...catalog.skills.map((s) => ({ key: 'skills', id: s.slug, label: '/' + s.slug })),
    ...catalog.sources.map((s) => ({
      key: ['remote', 'hosted', 'stdio'].includes(s.kind) ? 'mcp' : 'connectors',
      id: s._id,
      label: s.name,
      app: s.app,
    })),
  ];
  return (
    <div ref={bar} className="ext-controls relative mb-1 flex flex-wrap gap-1.5 text-xs text-zinc-300">
      <button
        type="button"
        aria-label="Apps and extensions"
        title="Apps and extensions"
        className="inline-flex gap-1.5 items-center rounded-lg bg-white/5 px-2 py-1.5 hover:text-emerald-300"
        onClick={() => {
          setOpen(false);
          ext.open();
        }}
      >
        <LayoutGrid size={15} /> Apps
      </button>
      <button
        type="button"
        className={`rounded-lg px-2 py-1 ${prefs.tools ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5'}`}
        aria-pressed={prefs.tools}
        onClick={() => change({ tools: !prefs.tools })}
      >
        Tools {prefs.tools ? 'on' : 'off'}
      </button>
      <button
        type="button"
        ref={pinButton}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded-lg px-2 bg-white/5"
      >
        <SlidersHorizontal size={13} /> Pins
      </button>
      {options
        .filter((o) => prefs[o.key].includes(o.id))
        .map((o) => (
          <button
            key={o.key + o.id}
            onClick={() => change({ [o.key]: toggle(prefs[o.key], o.id) })}
            className="flex gap-1 items-center rounded-lg bg-emerald-400/10 text-emerald-300 px-2"
          >
            <AppIcon app={o.app} />
            {o.label} ×
          </button>
        ))}
      {hints.map((s) => (
        <button type="button" key={s.slug} onClick={() => ext.insert('/' + s.slug + ' ' + input)}>
          Try /{s.slug}
        </button>
      ))}
      {Array.from(new Map(variables.map((v) => [v.key, v])).values()).map((v) => (
        <label key={v.key} className="flex gap-2 items-center pl-2 rounded-lg bg-white/5">
          {v.label || v.key}
          <input
            className="rounded-md w-28 bg-black/40 p-1.5 text-white"
            value={prefs.values[v.key] ?? ''}
            placeholder={v.defaultValue}
            onChange={(e) => change({ values: { ...prefs.values, [v.key]: e.target.value } })}
          />
        </label>
      ))}
      {(open || choices.length > 0) && (
        <div className="ext-popover absolute bottom-full mb-2 z-30 w-full sm:w-96 max-h-64 overflow-auto rounded-xl border border-white/10 bg-zinc-900 p-2 shadow-xl">
          {choices.length ? (
            choices.map((choice, i) => (
              <button
                type="button"
                key={i}
                onMouseEnter={() => setCursor(i)}
                className={`flex gap-3 w-full text-left rounded-lg p-2.5 ${i === cursor ? 'bg-emerald-400/15 text-emerald-200' : ''}`}
                onClick={() => {
                  setOpen(false);
                  choose(choice);
                }}
              >
                <AppIcon app={choice.source?.app} />
                <b>{choice.command}</b>
                {choice.label}
              </button>
            ))
          ) : (
            <>
              <button className="float-right p-2" onClick={() => setOpen(false)}>
                Done
              </button>
              <p className="p-2 text-zinc-400">Always include in this chat</p>
              {options.map((o) => (
                <label className="flex gap-2 p-2 hover:bg-white/5" key={o.key + o.id}>
                  <input
                    type="checkbox"
                    checked={prefs[o.key].includes(o.id)}
                    onChange={() => change({ [o.key]: toggle(prefs[o.key], o.id) })}
                  />
                  <AppIcon app={o.app} />
                  {o.label}
                </label>
              ))}
              <p className="p-2 text-zinc-400">Pinned sources and skill bindings work even with Tools off.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
