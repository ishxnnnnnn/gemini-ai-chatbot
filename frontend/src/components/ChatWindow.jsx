import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import MessageBubble from './MessageBubble';

export default function ChatWindow({ messages, isLoading }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading]);

  if (messages.length === 0 && !isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 flex items-center justify-center mx-auto mb-5">
            <Sparkles size={28} className="text-indigo-400" />
          </div>
          <h2 className="text-xl font-semibold text-gray-100 mb-2">How can I help you today?</h2>
          <p className="text-sm text-gray-500 leading-relaxed">
            Send a message, upload a PDF or TXT document, or share an image to get started.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto overscroll-contain" role="log" aria-live="polite" aria-busy={isLoading}>
      <div className="max-w-3xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-5">
        {messages.map((msg, index) => (
          // Messages are append-only, so the index is a stable key.
          // eslint-disable-next-line react/no-array-index-key
          <MessageBubble key={index} message={msg} />
        ))}

        {isLoading && (
          <div className="flex gap-3 justify-start" data-testid="typing-indicator">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center shrink-0">
              <Sparkles size={16} className="text-indigo-400" />
            </div>
            <div className="bg-gray-800/80 rounded-2xl rounded-bl-md px-5 py-4">
              <span className="sr-only">Assistant is typing</span>
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="loading-dot" />
                <span className="loading-dot" />
                <span className="loading-dot" />
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
