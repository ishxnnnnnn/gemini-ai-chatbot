import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  User, Bot, FileText, Image as ImageIcon, Copy, Check, AlertTriangle,
} from 'lucide-react';

const markdownComponents = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
};

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="mt-1 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-300"
      aria-label={copied ? 'Copied' : 'Copy response'}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  const isError = Boolean(message.isError);

  let bubbleClass = 'bg-gray-800/80 text-gray-100 rounded-bl-md';
  if (isUser) bubbleClass = 'bg-indigo-500 text-white rounded-br-md';
  else if (isError) bubbleClass = 'bg-red-500/10 text-red-200 border border-red-500/30 rounded-bl-md';

  return (
    <div className={`flex gap-2 sm:gap-3 ${isUser ? 'justify-end' : 'justify-start'}`} data-role={message.role}>
      {!isUser && (
        <div className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center shrink-0 mt-1 ${isError ? 'bg-red-500/20' : 'bg-indigo-500/20'}`}>
          {isError ? <AlertTriangle size={16} className="text-red-400" /> : <Bot size={16} className="text-indigo-400" />}
        </div>
      )}

      <div className="max-w-[88%] sm:max-w-[75%] min-w-0">
        <div className={`rounded-2xl px-4 py-3 ${bubbleClass}`}>
          {message.documentName && (
            <div className="flex items-center gap-1.5 text-xs bg-black/20 rounded-lg px-2.5 py-1.5 mb-2 w-fit max-w-full">
              <FileText size={12} className="shrink-0" />
              <span className="truncate">{message.documentName}</span>
            </div>
          )}

          {message.imageUrl ? (
            <img src={message.imageUrl} alt="Uploaded" className="rounded-lg mb-2 w-full max-w-[280px] max-h-[200px] object-cover" />
          ) : message.hadImage && (
            <div className="flex items-center gap-1.5 text-xs bg-black/20 rounded-lg px-2.5 py-1.5 mb-2 w-fit">
              <ImageIcon size={12} /> Image attached
            </div>
          )}

          {isUser ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{message.content}</p>
          ) : (
            <div className="markdown-body text-sm break-words">
              <ReactMarkdown components={markdownComponents}>{message.content}</ReactMarkdown>
            </div>
          )}
        </div>
        {!isUser && !isError && <CopyButton text={message.content} />}
      </div>

      {isUser && (
        <div className="hidden sm:flex w-8 h-8 rounded-lg bg-indigo-500/40 items-center justify-center shrink-0 mt-1">
          <User size={16} className="text-white" />
        </div>
      )}
    </div>
  );
}
