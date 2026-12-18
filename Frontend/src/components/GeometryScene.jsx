import { useEffect, useRef, useState } from 'react';
import { Maximize2, X, Box, RotateCw, RotateCcw } from 'lucide-react';
import { SceneCanvas } from './SceneCanvas';

export default function GeometryScene({ parsedData }) {
  const [expanded, setExpanded] = useState(false);
  const [spin, setSpin] = useState(true);
  const panel = useRef(null);
  const orbitRef = useRef(null);
  const title = parsedData.type === 'molecule' ? 'Molecular Viewer' : '3D Geometry Engine';

  // A native dialog can move into the top layer without reparenting the WebGL canvas.
  function toggle() {
    const dialog = panel.current;
    dialog.close();
    if (expanded) dialog.show();
    else dialog.showModal();
    setExpanded(!expanded);
  }
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  return (
    <div className="h-[400px] my-4">
      <dialog
        open
        ref={panel}
        onCancel={(event) => {
          event.preventDefault();
          toggle();
        }}
        aria-label={title}
        className={`${expanded ? 'fixed inset-0 m-0 h-dvh w-screen max-w-none max-h-none' : 'relative inset-auto m-0 w-full h-full max-w-none max-h-none rounded-xl border border-white/10'} p-0 bg-[#111] text-white overflow-hidden`}
      >
        <div className="absolute top-3 left-3 z-[5] flex items-center gap-2 pointer-events-none text-xs font-medium">
          <Box className="text-emerald-300" size={17} /> {title}
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label={expanded ? 'Close fullscreen' : 'Expand 3D viewer'}
          className="absolute top-3 right-3 z-[5] p-2 text-white bg-black/70 hover:bg-zinc-800 rounded-lg transition-colors"
        >
          {expanded ? <X size={18} /> : <Maximize2 size={16} />}
        </button>
        <div
          className={expanded ? 'h-full' : 'h-full cursor-pointer'}
          onClick={expanded ? undefined : toggle}
        >
          <SceneCanvas
            data={parsedData}
            orbitRef={orbitRef}
            frameModel
            interactive={expanded}
            autoRotate={expanded && spin}
          />
        </div>
        {expanded && (
          <div className="absolute bottom-5 inset-x-0 flex gap-3 items-center justify-center text-sm">
            <button
              type="button"
              aria-pressed={spin}
              className="flex gap-2 items-center rounded-xl bg-zinc-800 px-4 py-2 aria-pressed:text-emerald-300"
              onClick={() => setSpin(!spin)}
            >
              <RotateCw size={16} />
              Rotate
            </button>
            <button
              type="button"
              className="flex gap-2 items-center rounded-xl bg-zinc-800 px-4 py-2"
              onClick={() => orbitRef.current?.reset()}
            >
              <RotateCcw size={16} />
              Reset
            </button>
            <span className="hidden sm:inline text-zinc-400 text-xs">Drag to orbit · Scroll to zoom</span>
          </div>
        )}
      </dialog>
    </div>
  );
}
