import { useState, useRef, useEffect } from 'react';
import { Send, FileText, Image as ImageIcon, X } from 'lucide-react';
import { validateFile, MAX_MESSAGE_CHARS } from '../lib/chats';

export default function ChatInput({ onSend, isLoading }) {
  const [message, setMessage] = useState('');
  const [pendingDocument, setPendingDocument] = useState(null);
  const [pendingImage, setPendingImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [fileError, setFileError] = useState(null);

  const documentInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const textareaRef = useRef(null);

  const tooLong = message.length > MAX_MESSAGE_CHARS;
  const canSend = Boolean(message.trim() || pendingDocument || pendingImage) && !isLoading && !tooLong;

  // Auto-grow the textarea up to its max height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [message]);

  // Release the preview object URL when it changes or on unmount.
  useEffect(() => () => {
    if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const resetInputs = () => {
    if (documentInputRef.current) documentInputRef.current.value = '';
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handleSend = () => {
    if (!canSend) return;
    const text = message.trim()
      || (pendingDocument ? 'Please summarize this document.' : 'What do you see in this image?');

    // Convert the preview to a data URL the message bubble can keep.
    const send = (preview) => onSend({
      message: text,
      document: pendingDocument,
      image: pendingImage,
      imagePreview: preview,
    });

    if (pendingImage && typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => send(reader.result);
      reader.onerror = () => send(null);
      reader.readAsDataURL(pendingImage);
    } else {
      send(null);
    }

    setMessage('');
    setPendingDocument(null);
    setPendingImage(null);
    setImagePreview(null);
    setFileError(null);
    resetInputs();
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  const pickFile = (kind) => (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const error = validateFile(file, kind);
    if (error) {
      setFileError(error);
      e.target.value = '';
      return;
    }
    setFileError(null);
    if (kind === 'document') {
      setPendingDocument(file);
    } else {
      setPendingImage(file);
      setImagePreview(typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null);
    }
  };

  const clearDocument = () => {
    setPendingDocument(null);
    if (documentInputRef.current) documentInputRef.current.value = '';
  };

  const clearImage = () => {
    setPendingImage(null);
    setImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  return (
    <div className="border-t border-gray-800/60 bg-slate-900/90 backdrop-blur-sm px-3 pt-3 sm:px-4 sm:pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-3xl mx-auto">
        {fileError && (
          <p role="alert" className="mb-2 text-xs text-red-400">{fileError}</p>
        )}

        {(pendingDocument || pendingImage) && (
          <div className="flex gap-2 mb-3 flex-wrap">
            {pendingDocument && (
              <div className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300">
                <FileText size={14} className="text-indigo-400 shrink-0" />
                <span className="truncate max-w-[180px] sm:max-w-[260px]">{pendingDocument.name}</span>
                <button type="button" onClick={clearDocument} aria-label="Remove document" className="text-gray-500 hover:text-gray-300">
                  <X size={14} />
                </button>
              </div>
            )}
            {pendingImage && (
              <div className="relative">
                {imagePreview ? (
                  <img src={imagePreview} alt="Selected" className="h-16 w-16 object-cover rounded-lg border border-gray-700" />
                ) : (
                  <div className="h-16 px-3 flex items-center rounded-lg border border-gray-700 text-xs text-gray-300">{pendingImage.name}</div>
                )}
                <button
                  type="button"
                  onClick={clearImage}
                  aria-label="Remove image"
                  className="absolute -top-1.5 -right-1.5 bg-gray-700 rounded-full p-0.5 text-gray-300 hover:text-white"
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-end gap-1.5 sm:gap-2">
          <input
            ref={documentInputRef}
            type="file"
            accept=".pdf,.txt,application/pdf,text/plain"
            onChange={pickFile('document')}
            className="hidden"
            id="document-upload"
            data-testid="document-input"
          />
          <input
            ref={imageInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            onChange={pickFile('image')}
            className="hidden"
            id="image-upload"
            data-testid="image-input"
          />

          <button
            type="button"
            onClick={() => documentInputRef.current?.click()}
            disabled={isLoading}
            className="p-2.5 text-gray-400 hover:text-indigo-400 hover:bg-gray-800 rounded-xl transition-colors disabled:opacity-40"
            title="Upload PDF or TXT"
            aria-label="Upload PDF or TXT document"
          >
            <FileText size={20} />
          </button>

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            disabled={isLoading}
            className="p-2.5 text-gray-400 hover:text-indigo-400 hover:bg-gray-800 rounded-xl transition-colors disabled:opacity-40"
            title="Upload PNG, JPG or WEBP"
            aria-label="Upload image"
          >
            <ImageIcon size={20} />
          </button>

          <div className="flex-1 min-w-0">
            <textarea
              ref={textareaRef}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              rows={1}
              aria-label="Message"
              aria-invalid={tooLong}
              className="w-full block bg-gray-800/80 text-gray-100 placeholder-gray-500 rounded-xl px-4 py-2.5 text-base sm:text-sm resize-none outline-none focus:ring-2 focus:ring-indigo-500/50 transition-shadow max-h-40"
              style={{ minHeight: '42px' }}
              id="message-input"
            />
            {tooLong && (
              <p className="mt-1 text-xs text-red-400">
                {message.length.toLocaleString()} / {MAX_MESSAGE_CHARS.toLocaleString()} characters
              </p>
            )}
          </div>

          <button
            type="button"
            id="send-btn"
            onClick={handleSend}
            disabled={!canSend}
            aria-label="Send message"
            className="p-2.5 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl transition-colors disabled:opacity-40 disabled:hover:bg-indigo-500"
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
