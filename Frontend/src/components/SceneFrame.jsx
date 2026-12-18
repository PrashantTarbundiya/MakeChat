import { GenerationLoader } from './GenerationLoader';
import { useEffect, useRef, useState } from 'react';

function SceneFrameInner({ html, frameRef, expanded, onRetry }) {
  const ownRef = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const frame = ownRef.current;
    if (!frame || !html) return;

    let cancelled = false;
    let rafId = 0;
    let observer = null;
    const timer = setTimeout(() => {
      if (!cancelled) setStatus('failed');
    }, 20000);

    function onMessage(event) {
      if (event.source !== frame.contentWindow || !['ready', 'error'].includes(event.data?.makechatScene)) {
        return;
      }
      clearTimeout(timer);
      if (cancelled) return;
      setStatus(event.data.makechatScene === 'error' ? 'failed' : 'ready');
    }

    window.addEventListener('message', onMessage);

    const mountScene = () => {
      if (cancelled) return;
      // Wait until the iframe has non-zero layout dimensions so Three.js WebGL & EffectComposer never boot at 0x0.
      if (frame.clientWidth > 0 && frame.clientHeight > 0) {
        frame.srcdoc = html;
      } else {
        rafId = requestAnimationFrame(mountScene);
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (!cancelled && !frame.getAttribute('srcdoc') && frame.clientWidth > 0 && frame.clientHeight > 0) {
          observer.disconnect();
          frame.srcdoc = html;
        }
      });
      observer.observe(frame);
    }

    rafId = requestAnimationFrame(mountScene);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      frame.removeAttribute('srcdoc');
    };
  }, [html]);

  return (
    <>
      <iframe
        ref={(el) => {
          ownRef.current = el;
          if (frameRef) frameRef.current = el;
        }}
        sandbox="allow-scripts"
        className={`block w-full h-full border-0 ${expanded ? '' : 'pointer-events-none'}`}
        title={expanded ? 'Expert 3D View Fullscreen' : 'Expert 3D View'}
      />
      {status === 'loading' && (
        <div className="absolute inset-0 z-[5] grid place-items-center px-3 bg-[#111] pointer-events-none">
          <GenerationLoader kind="3d" stage="opening" />
        </div>
      )}
      {status === 'failed' && (
        <div
          role="alert"
          className="absolute inset-0 z-10 grid place-content-center bg-zinc-950 text-sm p-6 text-center text-zinc-200"
        >
          The 3D scene could not start. Check WebGL and network access, or regenerate the scene.
          <button
            type="button"
            className="mt-3 text-emerald-300 hover:underline"
            onClick={(event) => {
              event.stopPropagation();
              onRetry();
            }}
          >
            Retry preview
          </button>
        </div>
      )}
    </>
  );
}

export function SceneFrame({ html, frameRef, expanded }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <SceneFrameInner
      key={`${attempt}:${html}`}
      html={html}
      frameRef={frameRef}
      expanded={expanded}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );
}
