// A Markdown renderer may close a fence provisionally while tokens are arriving.
// Only inspect finished responses and never run an import map as the whole scene.
export function sceneDocument(text, { maxDpr = 1.5 } = {}) {
  const scripts = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  if (scripts.length !== (text.match(/<script\b/gi) || []).length) return null;
  const executable = scripts.some(
    ([, attrs, body]) => !/\b(importmap|application\/json)\b/i.test(attrs) && body.trim().length > 0,
  );
  if (!executable) return null;
  const safeDpr = Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1.5;
  const watch = `<script>
    (() => {
      const notify = status => parent.postMessage({makechatScene:status}, '*');
      try {
        const nativeDpr = Number(window.devicePixelRatio) || 1;
        const capDpr = ${safeDpr};
        Object.defineProperty(window, 'devicePixelRatio', {
          configurable: true,
          get: () => Math.min(nativeDpr, capDpr)
        });
      } catch (_) {}
      addEventListener('error', () => notify('error'), true);
      addEventListener('unhandledrejection', () => notify('error'));
      addEventListener('webglcontextlost', () => notify('error'), true);
      let resizedAfterZero = false;
      const check = setInterval(() => {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          if (!resizedAfterZero && window.innerWidth > 0 && window.innerHeight > 0 && (canvas.width === 0 || canvas.height === 0)) {
            resizedAfterZero = true;
            window.dispatchEvent(new Event('resize'));
          }
          clearInterval(check);
          notify('ready');
        }
      }, 120);
    })();
  </script>`;
  return text.replace(/<script\b/i, (match) => watch + match);
}
