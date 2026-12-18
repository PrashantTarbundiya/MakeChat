import { lazy } from 'react';

// A tab can outlive its deployment. React.lazy remembers rejected imports, so
// keep the rest of the chat mounted until the user is ready to load fresh URLs.
export function lazyFeature(load, label, { overlay = false, fallback } = {}) {
  return lazy(async () => {
    try {
      return await load();
    } catch (error) {
      console.warn(`Could not load ${label}`, error);
      if (fallback) return { default: fallback };

      function MissingFeature() {
        return (
          <span role="alert" className={`${overlay ? 'fixed inset-x-4 top-16 z-[100] mx-auto w-fit' : 'my-3'} flex flex-wrap items-center gap-3 rounded-xl border border-white/15 bg-zinc-900 p-4 text-sm text-zinc-100`}>
            Couldn’t load {label}. Check your connection and refresh when ready.
            <button type="button" onClick={() => window.location.reload()}
              className="rounded-lg bg-emerald-500/15 px-3 py-1.5 font-medium text-emerald-300 hover:bg-emerald-500/25">
              Refresh
            </button>
          </span>
        );
      }
      return { default: MissingFeature };
    }
  });
}
