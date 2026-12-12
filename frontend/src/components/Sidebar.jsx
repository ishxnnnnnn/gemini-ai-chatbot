import { Plus, MessageSquare, Sparkles, Trash2, X, Loader2 } from 'lucide-react';

export default function Sidebar({
  chats, activeChatId, loadingChatIds, onSelectChat, onNewChat, onDeleteChat, open, onClose,
}) {
  return (
    <>
      {/* Backdrop for the mobile drawer */}
      <div
        className={`fixed inset-0 z-30 bg-black/60 transition-opacity md:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onClick={onClose}
        aria-hidden="true"
        data-testid="sidebar-backdrop"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] bg-gray-900 flex flex-col border-r border-gray-800/60
          transform transition-transform duration-200 md:static md:z-auto md:w-64 md:translate-x-0 md:bg-gray-900/80 shrink-0
          ${open ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label="Chats"
        data-open={open}
      >
        <div className="p-4 border-b border-gray-800/60 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-2 mb-4 px-1">
            <Sparkles size={20} className="text-indigo-400" />
            <span className="font-semibold text-sm tracking-wide flex-1">Gemini Chat</span>
            <button
              type="button"
              onClick={onClose}
              className="md:hidden p-1.5 rounded-lg text-gray-400 hover:bg-gray-800"
              aria-label="Close chat list"
            >
              <X size={18} />
            </button>
          </div>
          <button
            type="button"
            id="new-chat-btn"
            onClick={onNewChat}
            className="w-full bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl py-2.5 px-4 flex items-center justify-center gap-2 text-sm font-medium transition-colors duration-200"
          >
            <Plus size={16} />
            New Chat
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Chat history">
          {chats.map((chat) => {
            const active = chat.id === activeChatId;
            return (
              <div
                key={chat.id}
                className={`group flex items-center rounded-lg transition-colors duration-150 ${
                  active ? 'bg-gray-800 text-white' : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className="flex-1 min-w-0 text-left px-3 py-2.5 text-sm flex items-center gap-2"
                  aria-current={active ? 'page' : undefined}
                >
                  {loadingChatIds?.has(chat.id)
                    ? <Loader2 size={14} className="shrink-0 animate-spin text-indigo-400" />
                    : <MessageSquare size={14} className="shrink-0" />}
                  <span className="truncate">{chat.title}</span>
                </button>
                {chat.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat.id)}
                    className="p-2 mr-1 rounded-md text-gray-500 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    aria-label={`Delete chat ${chat.title}`}
                    title="Delete chat"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        <p className="px-4 py-3 text-[11px] text-gray-600 border-t border-gray-800/60 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          Chats are saved in this browser only.
        </p>
      </aside>
    </>
  );
}
