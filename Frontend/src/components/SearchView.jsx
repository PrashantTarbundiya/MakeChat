import { MessageBubble } from './MessageBubble';
import { Globe } from 'lucide-react';

export const SearchView = ({ content, isLoading = false }) => (
  <div className="w-full min-w-0">
    {!isLoading && (
      <div className="flex items-center gap-2 text-zinc-400 text-xs px-2 py-1">
        <Globe size={14} />
        Web search
      </div>
    )}
    <MessageBubble streaming={isLoading} content={content} role="assistant" />
  </div>
);
