import { useState, useCallback, useEffect } from 'react';
import { Menu, Sparkles } from 'lucide-react';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import ChatInput from './components/ChatInput';
import { sendMessage, resetChat, describeError } from './services/api';
import { loadChats, saveChats, newChat, titleFrom } from './lib/chats';

function initialChats() {
  return loadChats() ?? [newChat()];
}

export default function App() {
  const [chats, setChats] = useState(initialChats);
  const [activeChatId, setActiveChatId] = useState(() => chats[0].id);
  const [loadingChatIds, setLoadingChatIds] = useState(() => new Set());
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0];
  const isLoading = loadingChatIds.has(activeChat.id);

  useEffect(() => {
    saveChats(chats);
  }, [chats]);

  // Close the mobile drawer with Escape.
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setSidebarOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  const appendMessage = useCallback((chatId, message) => {
    setChats((prev) => prev.map((chat) => (
      chat.id === chatId ? { ...chat, messages: [...chat.messages, message] } : chat
    )));
  }, []);

  const setChatLoading = useCallback((chatId, loading) => {
    setLoadingChatIds((prev) => {
      const next = new Set(prev);
      if (loading) next.add(chatId); else next.delete(chatId);
      return next;
    });
  }, []);

  const handleNewChat = useCallback(() => {
    // Reuse an existing empty chat instead of piling up blank ones.
    const empty = chats.find((c) => c.messages.length === 0);
    if (empty) {
      setActiveChatId(empty.id);
    } else {
      const chat = newChat();
      setChats((prev) => [chat, ...prev]);
      setActiveChatId(chat.id);
    }
    setSidebarOpen(false);
  }, [chats]);

  const handleSelectChat = useCallback((chatId) => {
    setActiveChatId(chatId);
    setSidebarOpen(false);
  }, []);

  const handleDeleteChat = useCallback((chatId) => {
    resetChat(chatId);
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== chatId);
      const next = remaining.length ? remaining : [newChat()];
      if (chatId === activeChatId) setActiveChatId(next[0].id);
      return next;
    });
  }, [activeChatId]);

  const handleSend = useCallback(async ({ message, document, image, imagePreview }) => {
    const chatId = activeChat.id;
    if (loadingChatIds.has(chatId)) return;

    appendMessage(chatId, {
      role: 'user',
      content: message,
      imageUrl: imagePreview || null,
      documentName: document?.name || null,
    });
    setChats((prev) => prev.map((chat) => (
      chat.id === chatId && chat.title === 'New Chat' ? { ...chat, title: titleFrom(message) } : chat
    )));
    setChatLoading(chatId, true);

    try {
      const data = await sendMessage({ chatId, message, document, image });
      appendMessage(chatId, { role: 'assistant', content: data.response });
    } catch (error) {
      appendMessage(chatId, { role: 'assistant', content: describeError(error), isError: true });
    } finally {
      setChatLoading(chatId, false);
    }
  }, [activeChat.id, loadingChatIds, appendMessage, setChatLoading]);

  return (
    <div className="flex h-full bg-slate-900 text-slate-100">
      <Sidebar
        chats={chats}
        activeChatId={activeChat.id}
        loadingChatIds={loadingChatIds}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {/* Mobile header */}
        <header className="md:hidden flex items-center gap-3 px-3 py-2.5 border-b border-gray-800/60 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 -ml-1 rounded-lg text-gray-300 hover:bg-gray-800"
            aria-label="Open chat list"
            aria-expanded={sidebarOpen}
          >
            <Menu size={20} />
          </button>
          <Sparkles size={18} className="text-indigo-400 shrink-0" />
          <h1 className="text-sm font-semibold truncate">{activeChat.title}</h1>
        </header>

        <ChatWindow messages={activeChat.messages} isLoading={isLoading} />
        <ChatInput key={activeChat.id} onSend={handleSend} isLoading={isLoading} />
      </main>
    </div>
  );
}
