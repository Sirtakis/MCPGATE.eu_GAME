import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Send,
  Trash2,
  X,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  CHAT_PERSONAS,
  ChatPersonaId,
  ChatTurn,
  getPersonaById,
} from '../engine/aiStudioConfig';
import { Language } from '../engine/types';
import { playClick } from './sound';

interface MentorChatModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

interface ThreadMessage extends ChatTurn {
  id: string;
  model?: string;
}

export const MentorChatModal: React.FC<MentorChatModalProps> = ({ open, lang, onClose }) => {
  const [personaId, setPersonaId] = useState<ChatPersonaId>('kit');
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const persona = getPersonaById(personaId);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  if (!open) return null;

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed) {
      setError(
        lang === 'de'
          ? 'Bitte gib eine Nachricht ein.'
          : 'Please enter a message before sending.'
      );
      return;
    }
    if (loading) return;

    setError(null);
    const userMsg: ThreadMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const historyPayload: ChatTurn[] = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personaId: persona.id,
          model: persona.model,
          history: historyPayload,
          message: trimmed,
          lang,
        }),
      });
      const data = (await res.json()) as { reply?: string; model?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply!,
          model: data.model ?? persona.model,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach Gemini mentor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mentor-chat-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl h-[min(86vh,760px)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Bot className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="mentor-chat-title" className="font-display font-bold text-base sm:text-lg truncate">
                {lang === 'de' ? 'Acme Sicherheits-Mentor (Gemini Chat)' : 'Acme Security Mentor (Gemini Chat)'}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                {persona.name[lang]} · {persona.model}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setMessages([]);
                  setError(null);
                }}
                aria-label={lang === 'de' ? 'Verlauf löschen' : 'Clear chat history'}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                {lang === 'de' ? 'Leeren' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playClick();
                onClose();
              }}
              aria-label={lang === 'de' ? 'Chat schließen' : 'Close mentor chat'}
              className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center justify-center hover:border-sky-500 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Persona / Model Selector Strip */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] grid grid-cols-2 lg:grid-cols-4 gap-2 shrink-0">
          {CHAT_PERSONAS.map((p) => {
            const active = p.id === personaId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  playClick();
                  setPersonaId(p.id);
                  setError(null);
                }}
                className={`text-left p-2.5 rounded-xl border transition-colors ${
                  active
                    ? 'border-sky-500 bg-sky-500/10'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-sky-500/60'
                }`}
              >
                <div className="text-xs font-display font-bold truncate">{p.name[lang]}</div>
                <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400 truncate mt-0.5">
                  {p.model}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {p.role[lang]}
                </div>
              </button>
            );
          })}
        </div>

        {/* Scrollable Multi-Turn Conversation Thread */}
        <div
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
          data-testid="mentor-chat-thread"
        >
          {messages.length === 0 ? (
            <div className="max-w-xl mx-auto py-6 text-center space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-700 dark:text-sky-400">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {persona.capabilityTag[lang]}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {persona.description[lang]}
              </p>
              <div className="grid grid-cols-1 gap-2 text-left pt-2">
                {persona.starters[lang].map((starter, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      playClick();
                      void sendMessage(starter);
                    }}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] hover:border-sky-500 text-xs sm:text-sm text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-sky-500 text-slate-950 font-medium'
                      : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'model' && msg.model && (
                    <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400 mb-1">
                      {msg.model}
                    </div>
                  )}
                  {msg.text}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] px-4 py-2.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" aria-hidden="true" />
                {lang === 'de' ? `${persona.model} denkt nach…` : `${persona.model} is responding…`}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] flex items-center gap-2.5 shrink-0"
        >
          <label htmlFor="mentor-chat-input" className="sr-only">
            {lang === 'de' ? 'Nachricht an den Mentor' : 'Message security mentor'}
          </label>
          <input
            id="mentor-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lang === 'de'
                ? `Frage an ${persona.name.de} stellen…`
                : `Ask ${persona.name.en} a question…`
            }
            disabled={loading}
            className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-sm focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            {lang === 'de' ? 'Senden' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
};
