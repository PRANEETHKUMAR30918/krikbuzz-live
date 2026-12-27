import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Send, ShieldCheck } from 'lucide-react';

export function ChatPanel({ messages, user, onSendChat, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    try {
      await onSendChat(trimmed);
      setText('');
    } catch (err) {
      if (err.status === 422) {
        setError(`Blocked by community guidelines: ${err.message}`);
      } else if (err.status === 429) {
        setError(err.message || 'Slow down! Max 5 messages per 10 seconds.');
      } else {
        setError(err.message || 'Failed to send message');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-pitch-900 overflow-hidden h-[430px]">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/60 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <span>Fan Chat</span>
          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
            Live
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          <ShieldCheck className="h-3 w-3 text-sky-400" aria-hidden="true" />
          Community rules · 5/10s
        </span>
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label="Fan chat messages"
        className="flex-1 space-y-2 overflow-y-auto p-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <p className="font-medium text-slate-400">The stands are warming up</p>
            <p className="mt-1">Drop a cheer or reaction for the match!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user && m.userId === user.id;
            return (
              <div
                key={m.id}
                className={`rounded-xl px-2.5 py-2 text-xs ${
                  isMine
                    ? 'ml-6 bg-emerald-500/15 border border-emerald-500/30 text-slate-100'
                    : 'mr-6 bg-pitch-950/70 border border-slate-800/80 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span
                    className={`font-bold ${
                      m.userRole === 'admin' ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {m.userName}
                    {m.userRole === 'admin' && ' ★'}
                  </span>
                  <span className="text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 break-words leading-relaxed">{m.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-start gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800 p-2.5 bg-pitch-950/50"
      >
        <input
          type="text"
          value={text}
          maxLength={300}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          placeholder={user ? 'Say something to the crowd…' : 'Sign in to chat…'}
          aria-label="Chat message"
          className="flex-1 rounded-xl border border-slate-700 bg-pitch-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-pitch-950 hover:bg-emerald-400 disabled:opacity-50 transition"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
