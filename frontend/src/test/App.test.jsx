import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import * as api from '../services/api';
import { STORAGE_KEY } from '../lib/chats';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, sendMessage: vi.fn(), resetChat: vi.fn(async () => ({ success: true })) };
});

function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  api.sendMessage.mockReset();
  api.resetChat.mockClear();
});

describe('App', () => {
  it('shows the empty state', () => {
    render(<App />);
    expect(screen.getByText('How can I help you today?')).toBeInTheDocument();
  });

  it('sends a message and renders the markdown reply', async () => {
    api.sendMessage.mockResolvedValue({ response: '**Hello** there' });
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('Message'), 'Hi bot{Enter}');

    expect(await screen.findByText('Hello')).toHaveProperty('tagName', 'STRONG');
    expect(within(screen.getByRole('log')).getByText('Hi bot')).toBeInTheDocument();
    expect(api.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ message: 'Hi bot' }));
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it('names the chat after the first message', async () => {
    api.sendMessage.mockResolvedValue({ response: 'ok' });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Message'), 'Plan my trip to Goa{Enter}');
    const nav = screen.getByRole('navigation', { name: 'Chat history' });
    expect(await within(nav).findByText('Plan my trip to Goa')).toBeInTheDocument();
  });

  it('shows the server error message in an error bubble', async () => {
    api.sendMessage.mockRejectedValue({ response: { data: { error: 'Gemini is temporarily busy.' } } });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Message'), 'hello{Enter}');
    expect(await screen.findByText('Gemini is temporarily busy.')).toBeInTheDocument();
  });

  it('shows a friendly message when the backend is unreachable', async () => {
    api.sendMessage.mockRejectedValue({ request: {} });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Message'), 'hello{Enter}');
    expect(await screen.findByText(/Could not reach the server/)).toBeInTheDocument();
  });

  it('disables sending while a reply is pending and shows a typing indicator', async () => {
    const pending = deferred();
    api.sendMessage.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('Message'), 'first{Enter}');
    expect(screen.getByTestId('typing-indicator')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'second');
    expect(screen.getByLabelText('Send message')).toBeDisabled();

    pending.resolve({ response: 'done' });
    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(screen.queryByTestId('typing-indicator')).not.toBeInTheDocument();
  });

  it('delivers a slow reply to the chat it was sent from, even after switching', async () => {
    const pending = deferred();
    api.sendMessage.mockReturnValue(pending.promise);
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText('Message'), 'question A{Enter}');
    await user.click(screen.getByRole('button', { name: 'New Chat' }));
    expect(screen.getByText('How can I help you today?')).toBeInTheDocument();

    pending.resolve({ response: 'answer for A' });
    await waitFor(() => expect(api.sendMessage).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('answer for A')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'question A' }));
    expect(await screen.findByText('answer for A')).toBeInTheDocument();
  });

  it('rejects an unsupported upload before sending', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<App />);
    const file = new File(['x'], 'notes.docx', { type: 'application/msword' });
    await user.upload(screen.getByTestId('document-input'), file);
    expect(screen.getByRole('alert')).toHaveTextContent(/PDF or TXT/);
    expect(screen.getByLabelText('Send message')).toBeDisabled();
  });

  it('sends a document with a default prompt', async () => {
    api.sendMessage.mockResolvedValue({ response: 'summary' });
    const user = userEvent.setup();
    render(<App />);
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await user.upload(screen.getByTestId('document-input'), file);
    expect(screen.getByText('notes.txt')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Send message'));
    expect(api.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Please summarize this document.', document: file,
    }));
    expect(await screen.findByText('summary')).toBeInTheDocument();
  });

  it('deletes a chat and resets it on the server', async () => {
    api.sendMessage.mockResolvedValue({ response: 'ok' });
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Message'), 'to delete{Enter}');
    await screen.findByText('ok');
    await user.click(screen.getByLabelText('Delete chat to delete'));
    expect(api.resetChat).toHaveBeenCalledTimes(1);
    expect(screen.getByText('How can I help you today?')).toBeInTheDocument();
  });

  it('restores saved chats after a reload', async () => {
    api.sendMessage.mockResolvedValue({ response: 'remembered reply' });
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.type(screen.getByLabelText('Message'), 'remember me{Enter}');
    await screen.findByText('remembered reply');
    unmount();

    expect(localStorage.getItem(STORAGE_KEY)).toContain('remember me');
    render(<App />);
    expect(screen.getByText('remembered reply')).toBeInTheDocument();
  });

  it('opens and closes the mobile chat drawer', async () => {
    const user = userEvent.setup();
    render(<App />);
    const drawer = screen.getByRole('complementary', { name: 'Chats' });
    expect(drawer).toHaveAttribute('data-open', 'false');
    await user.click(screen.getByLabelText('Open chat list'));
    expect(drawer).toHaveAttribute('data-open', 'true');
    await user.keyboard('{Escape}');
    expect(drawer).toHaveAttribute('data-open', 'false');
    await user.click(screen.getByLabelText('Open chat list'));
    await user.click(screen.getByTestId('sidebar-backdrop'));
    expect(drawer).toHaveAttribute('data-open', 'false');
  });

  it('Shift+Enter inserts a newline instead of sending', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Message'), 'line1{Shift>}{Enter}{/Shift}line2');
    expect(screen.getByLabelText('Message')).toHaveValue('line1\nline2');
    expect(api.sendMessage).not.toHaveBeenCalled();
  });
});
