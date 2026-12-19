import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ghost, Menu, Share2, MessageCircle } from 'lucide-react';

export const Header = ({ sidebarOpen, setSidebarOpen, currentChatId, onShare, onHome, temporary, onToggleTemporary, children }) => {
  const [logo, setLogo] = useState(true);
  return (
    <div className="fixed top-0 left-0 right-0 h-[50px] bg-black border-b border-white/10 flex items-center justify-between px-2 sm:px-4 z-[44]">
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          aria-label="Toggle sidebar" aria-expanded={sidebarOpen} aria-controls="chat-sidebar"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-white"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link to="/" onClick={onHome} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
          {logo ? (
            <img
              onError={() => setLogo(false)}
              src="/makechat.png"
              alt=""
              className="w-6 h-6 rounded-full"
            />
          ) : (
            <MessageCircle size={20} className="text-emerald-400" />
          )}
          <span className="text-white font-semibold text-sm sm:text-base max-[430px]:hidden">MakeChat</span>
        </Link>
      </div>

      <div className="flex items-center gap-1">
        {children}
        {currentChatId && (
          <button
            onClick={onShare}
            className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-gray-300 hover:text-white flex items-center gap-2 text-sm font-medium"
            title="Share Chat"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Share</span>
          </button>
        )}
        {onToggleTemporary && (
          <button type="button" onClick={onToggleTemporary}
            aria-label={temporary ? 'End temporary chat' : 'Temporary chat'}
            title={temporary ? 'End temporary chat' : 'Start temporary chat'}
            aria-pressed={temporary}
            className="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-zinc-300 transition-colors hover:bg-white/10 hover:text-white aria-pressed:bg-emerald-400/10 aria-pressed:text-emerald-300 focus-visible:outline-emerald-300">
            <Ghost size={18} strokeWidth={1.75} aria-hidden="true" />
            {temporary && <span>End</span>}
          </button>
        )}
      </div>
    </div>
  );
};
