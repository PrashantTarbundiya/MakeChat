import { useState } from 'react';
import { defaultWidth, maxWidth, minWidth, readWidth, sidebarWidth, widthKey } from '../utils/sidebar';

// Change the shared CSS variable directly so dragging never rerenders the conversation.
export function SidebarResize() {
  const [width, setWidth] = useState(readWidth);
  function resize(handle, value, persist) {
    const next = sidebarWidth(value);
    handle.closest('.chat-shell').style.setProperty('--sidebar-width', next + 'px');
    setWidth(next);
    if (persist) {
      try { localStorage.setItem(widthKey, String(next)); } catch { /* Session only. */ }
    }
  }
  return (
    <div className="sidebar-resize" role="separator" aria-label="Resize sidebar" aria-orientation="vertical"
      aria-valuemin={minWidth} aria-valuemax={maxWidth} aria-valuenow={width} tabIndex={0}
      title="Drag to resize or double-click to reset"
      onDoubleClick={e => resize(e.currentTarget, defaultWidth, true)}
      onKeyDown={e => {
        const values = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: minWidth, End: maxWidth, Enter: defaultWidth };
        if (!Object.hasOwn(values, e.key)) return;
        e.preventDefault();
        resize(e.currentTarget, values[e.key], true);
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.closest('.chat-shell').classList.add('resizing');
      }}
      onPointerMove={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(e.currentTarget, Math.max(minWidth, e.clientX), false);
      }}
      onPointerUp={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(e.currentTarget, Math.max(minWidth, e.clientX), true);
      }}
      onLostPointerCapture={e => {
        e.currentTarget.closest('.chat-shell').classList.remove('resizing');
      }}
    />
  );
}
