import { lazyFeature } from '../utils/lazyFeature.jsx';
import { validGeometry } from '../utils/visuals';
import { GenerationLoader } from './GenerationLoader';
import { SceneFrame } from './SceneFrame';
import { sceneDocument } from '../utils/scene';
import { Suspense, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X, Box, ZoomIn, Maximize, RotateCw, RotateCcw, Gauge } from 'lucide-react';

const GeometryScene = lazyFeature(() => import('./GeometryScene'), 'the 3D scene');

function isExpertCode(str) {
  if (typeof str !== 'string') return false;
  const lower = str.toLowerCase();
  return (
    lower.includes('<script') ||
    lower.includes('<!doctype') ||
    lower.includes('<html') ||
    lower.includes('importmap') ||
    lower.includes('three.scene') ||
    lower.includes('three.perspectivecamera') ||
    lower.includes('type="module"')
  );
}

function extractExpertCode(str) {
  if (!str) return '';

  // 1. Try to extract from Markdown code blocks (tagged or untagged)
  const codeBlockMatch = str.match(/```(?:html|javascript|3d)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch) return codeBlockMatch[1];

  // 2. Try to extract raw HTML structure
  const htmlMatch = str.match(/<!DOCTYPE html>[\s\S]*?<\/html>/i) ||
                    str.match(/<html[\s\S]*?<\/html>/i);
  if (htmlMatch) return htmlMatch[0];

  // 3. Fallback to extracting the entire string if it contains key markers
  if (isExpertCode(str)) {
    return str.replace(/<think>[\s\S]*?<\/think>/i, '').trim();
  }

  return str;
}

export const ThreeView = ({ data, onSendMessage }) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expertRotating, setExpertRotating] = useState(true);
  const [smoothMode, setSmoothMode] = useState(true);
  const iframeRef = useRef(null);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const parsedData = useMemo(() => {
    // Guard: null, undefined, empty string, or the literal string "undefined"
    if (!data || data === 'undefined' || data === 'null' || (typeof data === 'string' && data.trim().length === 0)) {
      return null;
    }

    if (isExpertCode(data)) return null;

    // Only attempt JSON parse on strings that look like they start with JSON
    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed[0] !== '{' && trimmed[0] !== '[') {
        // Not JSON — silently return null, no console error
        return null;
      }
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        // Only log for genuinely short JSON-like strings that failed
        if (trimmed.length < 500) {
          console.warn('ThreeView: Could not parse JSON data:', e.message);
        }
        return null;
      }
    }

    // data is already an object
    return data;
  }, [data]);

  const expertSource = useMemo(() => {
    if (parsedData || !isExpertCode(data)) return '';
    return extractExpertCode(data);
  }, [data, parsedData]);

  const inlineHtml = useMemo(
    () => (expertSource ? sceneDocument(expertSource, { maxDpr: 1.5 }) : null),
    [expertSource]
  );

  const expandedHtml = useMemo(
    () => (expertSource ? sceneDocument(expertSource, { maxDpr: smoothMode ? 1 : 1.5 }) : null),
    [expertSource, smoothMode]
  );

  if (!parsedData) {
    // If not JSON, check if it's HTML/Code for expert mode
    if (isExpertCode(data)) {
      if (!inlineHtml) return <div role="alert" className="my-4 rounded-xl border border-amber-400/30 bg-zinc-900 p-5 text-sm text-amber-100">
        The response ended before the 3D scene was complete.
        {onSendMessage && <button className="block mt-3 text-emerald-300" onClick={() =>
          onSendMessage('[3D: Regenerate the last requested 3D model as a shorter, complete HTML scene. Close all script tags.]')
        }>Regenerate scene</button>}
      </div>;

      return (
        <>
          <div 
            className="relative group my-4 rounded-xl border border-white/10 overflow-hidden bg-[#111] h-[400px] cursor-pointer transition-colors duration-200"
            onClick={() => setIsFullscreen(true)}
          >
            <div className="absolute top-3 left-3 z-[5] flex items-center gap-2 pointer-events-none">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center border border-emerald-500/30">
                <Box className="w-4 h-4 text-emerald-400" />
              </div>
              <span className="text-xs font-medium text-white">
                Expert 3D Engine
              </span>
            </div>

            <button 
              type="button"
              onClick={(e) => { e.stopPropagation(); setIsFullscreen(true); }}
              className="absolute top-3 right-3 px-2 py-1.5 bg-black/75 hover:bg-black/90 rounded-md text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center gap-1.5 z-[6] border border-white/10"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="text-xs font-medium">Expand</span>
            </button>

            {isFullscreen ? (
              <div className="w-full h-full grid place-content-center text-xs text-zinc-400 bg-[#111]">
                Viewing in fullscreen
              </div>
            ) : (
              <SceneFrame html={inlineHtml} frameRef={iframeRef} />
            )}

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-black/75 border border-white/10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-xs text-zinc-300">Click to explore in 3D</span>
            </div>
          </div>

          {isFullscreen && typeof document !== 'undefined' && createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Expert 3D Engine"
              className="fixed inset-0 z-[9999] bg-black/95 flex flex-col p-2 sm:p-4 gap-3"
              onClick={() => setIsFullscreen(false)}
            >
              {/* Top Header Row */}
              <div
                className="flex items-center justify-between w-full max-w-[96vw] mx-auto shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-3 text-base sm:text-lg font-medium text-white">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center border border-emerald-500/30">
                    <Box className="w-4 h-4 text-emerald-400" />
                  </div>
                  <span>Expert 3D Engine</span>
                </div>
                <button
                  type="button"
                  aria-label="Close fullscreen"
                  className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                  onClick={() => setIsFullscreen(false)}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 3D Stage — flex-1 min-h-0 guarantees explicit non-zero size */}
              <div
                className="flex-1 min-h-0 w-full max-w-[96vw] mx-auto rounded-xl border border-white/10 relative bg-[#111] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <SceneFrame html={expandedHtml} frameRef={iframeRef} expanded />
              </div>

              {/* Toolbar */}
              <div
                className="mx-auto flex flex-wrap items-center justify-center gap-2 sm:gap-3 bg-[#18181b] border border-white/10 px-4 py-2 rounded-full shrink-0 max-w-[95vw]"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    iframeRef.current?.contentWindow?.postMessage({ type: 'toggleRotate' }, '*');
                    setExpertRotating(prev => !prev);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs border rounded-lg transition-colors ${
                    expertRotating ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-black/40 text-zinc-300 border-white/10 hover:bg-black/70 hover:text-white'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    iframeRef.current?.contentWindow?.postMessage({ type: 'resetCam' }, '*');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs bg-black/40 hover:bg-black/70 border border-white/10 rounded-lg text-zinc-300 hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setSmoothMode(prev => !prev)}
                  title="Switch between Smooth (1x DPR) and HD (1.5x DPR) rendering"
                  className={`flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs border rounded-lg transition-colors ${
                    smoothMode ? 'bg-white/10 text-white border-white/20' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  <Gauge className="w-3.5 h-3.5" />
                  {smoothMode ? 'Smooth' : 'HD'}
                </button>

                <div className="hidden sm:block w-px h-5 bg-white/10" />
                <div className="hidden sm:flex items-center gap-3 text-zinc-400 text-xs">
                  <span className="flex items-center gap-1">
                    <Maximize className="w-3.5 h-3.5" />
                    Drag
                  </span>
                  <span className="flex items-center gap-1">
                    <ZoomIn className="w-3.5 h-3.5" />
                    Zoom
                  </span>
                </div>
              </div>
            </div>,
            document.body
          )}
        </>
      );
    }
    return <p role="alert">The generated 3D data is invalid. Regenerate the answer to try again.</p>;
  }

  if (!validGeometry(parsedData)) {
    return <p role="alert">The 3D geometry is missing or invalid. Regenerate the answer to try again.</p>;
  }
  return (
    <Suspense fallback={<GenerationLoader kind="3d" stage="opening" />}>
      <GeometryScene parsedData={parsedData} />
    </Suspense>
  );
};
