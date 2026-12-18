import { lazyFeature } from '../utils/lazyFeature.jsx';
import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { visualKind, artifactFrom } from '../utils/workspace';
import { scene, validGeometry } from '../utils/visuals';
import { sceneDocument } from '../utils/scene';
import { SceneFrame } from './SceneFrame';
import { chartOption } from '../utils/workspaceChart';

const Chart = lazyFeature(() => import('./ChartEngine'), 'the chart');
const Model = lazyFeature(() => import('./SceneCanvas').then((m) => ({ default: m.SceneCanvas })), 'the 3D preview');

class PreviewError extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert">Preview unavailable. Check the saved source in Artifacts.</p>
    ) : (
      this.props.children
    );
  }
}

function Diagram({ text }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let active = true;
    import('mermaid')
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'dark',
          flowchart: { htmlLabels: false },
        });
        const { svg } = await mermaid.render('ws-' + crypto.randomUUID(), text);
        if (active) setImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      })
      .catch(() => {
        if (active) setImage('error');
      });
    return () => {
      active = false;
    };
  }, [text]);
  if (image === 'error') return <p role="alert">Check the diagram syntax.</p>;
  return image ? <img className="ws-diagram" src={image} alt="Saved diagram" /> : <p>Drawing diagram…</p>;
}

function RenderVisual({ item }) {
  const { content, language } = item;
  const preview = useMemo(() => {
    const source =
      /^\s*```/.test(content) || content.includes('[KNOWLEDGE_GRAPH]')
        ? artifactFrom(content)
        : { language, content };
    const kind = visualKind(source.language, source.content);
    const text = source.content;
    if (kind === 'chart') return { option: chartOption(text) };
    if (kind === 'mermaid') return { diagram: text };
    if (kind !== '3d') return null;
    if (/<script\b/i.test(text)) {
      const html = sceneDocument(text);
      if (!html) return null;
      // Shared scenes run with an opaque origin and only the CDNs used for the Three.js modules.
      return {
        html:
          `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net https://esm.sh; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">` +
          html,
      };
    }
    const data = scene(text) || JSON.parse(text);
    return data && validGeometry(data) ? { data } : null;
  }, [content, language]);
  if (!preview) return <p role="alert">This file has no complete visual. Open its source in Artifacts.</p>;
  if (preview.option)
    return <Chart theme="dark" option={preview.option} notMerge style={{ width: '100%', height: '100%' }} />;
  if (preview.diagram) return <Diagram text={preview.diagram} />;
  if (preview.html) return <SceneFrame html={preview.html} expanded />;
  return <Model data={preview.data} autoRotate={preview.data.spin} frameModel />;
}

export function Visual({ item }) {
  return (
    <PreviewError key={item.content}>
      <Suspense fallback={<p>Opening preview…</p>}>
        <RenderVisual item={item} />
      </Suspense>
    </PreviewError>
  );
}

export function Expand({ item, onOpen }) {
  return (
    <button title="Full screen" aria-label={'Full screen ' + item.name} onClick={() => onOpen(item)}>
      <Maximize2 size={16} />
    </button>
  );
}

export function FocusView({ item, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="ws-focus"
      ref={ref}
      aria-label={item.name}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <div className="ws-row">
        <h2>{item.name}</h2>
        <button aria-label="Exit full screen" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="ws-visual">
        {visualKind(item.language, item.content) ? <Visual item={item} /> : <pre>{item.content}</pre>}
      </div>
    </dialog>
  );
}
