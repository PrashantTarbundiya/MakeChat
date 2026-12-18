import { useEffect, useRef, useState } from 'react';
import { GenerationLoader } from './GenerationLoader';

// Keep the actual element mounted until the browser can display or play it.
// Reuse the same children across status changes to avoid downloading the asset twice.
export function MediaPreview({ children, kind }) {
  const container = useRef(null);
  const [attempt, retry] = useState(0);
  const [state, setState] = useState('loading');
  useEffect(() => {
    const media = container.current.querySelector('img,audio,video');
    if (!media) return;
    const image = media.tagName === 'IMG';
    const ready = () => setState('ready');
    const failed = () => setState('failed');
    const event = image ? 'load' : 'loadedmetadata';
    media.addEventListener(event, ready);
    media.addEventListener('error', failed);
    const timeout = setTimeout(() => {
      setState((old) => (old === 'loading' ? 'failed' : old));
    }, 45000);
    if (!media.getAttribute('src') || media.error) failed();
    else if (image && media.complete) (media.naturalWidth ? ready : failed)();
    else if (!image && media.readyState >= 1) ready();
    return () => {
      clearTimeout(timeout);
      media.removeEventListener(event, ready);
      media.removeEventListener('error', failed);
    };
  }, [children, attempt]);
  return (
    <>
      {state === 'loading' && <GenerationLoader kind={kind} stage="opening" />}
      {state === 'failed' && (
        <div role="alert" className="text-sm text-zinc-300 py-3">
          Couldn’t load the {kind}.{' '}
          <button
            type="button"
            className="text-emerald-300 hover:underline"
            onClick={() => {
              const media = container.current.querySelector('img,audio,video');
              if (!media) return;
              retry((n) => n + 1);
              setState('loading');
              if (kind === 'image') media.src = media.getAttribute('src');
              else media.load();
            }}
          >
            Retry
          </button>
        </div>
      )}
      <div hidden={state !== 'ready'} ref={container}>
        {children}
      </div>
    </>
  );
}
