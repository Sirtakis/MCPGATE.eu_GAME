import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Trash2,
  Loader2,
  AlertCircle,
  Square,
  GripVertical,
  RotateCcw,
} from 'lucide-react';
import { ChatModelId, ChatTurn } from '../engine/aiStudioConfig';
import {
  HelpContextPayload,
  getContextualQuickPrompts,
  getHelpContextLabel,
  parseSseBuffer,
} from '../engine/helpAssistant';
import {
  DEFAULT_DOCK_MARGIN,
  FloatingPoint,
  FloatingSize,
  VIEWPORT_CLAMP_MARGIN,
  clampFloatingPosition,
  computeAnchoredPanelPosition,
  computeCollapsedLauncherPosition,
  computeDraggedPosition,
  getDefaultFloatingPosition,
  hasExceededDragThreshold,
  parseStoredPosition,
} from '../engine/floatingPosition';
import { Language } from '../engine/types';
import { playClick } from './sound';

interface FloatingHelpChatbotProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  lang: Language;
  context: HelpContextPayload;
  hidden?: boolean;
}

interface HelpMessage extends ChatTurn {
  id: string;
  streaming?: boolean;
}

const HELP_MODELS: { id: ChatModelId; label: Record<Language, string> }[] = [
  { id: 'gemini-4-hydrogen', label: { de: 'Standard', en: 'Standard' } },
  { id: 'gemini-3.1-flash-lite', label: { de: 'Schnell', en: 'Fast' } },
];

const POSITION_STORAGE_KEY = 'gateway-academy:floating-help-pos:v1';

function getViewportSize(): FloatingSize {
  if (typeof window === 'undefined') {
    return { width: 1440, height: 900 };
  }
  return { width: window.innerWidth, height: window.innerHeight };
}

function getPanelSize(viewport: FloatingSize): FloatingSize {
  return {
    width: Math.min(Math.max(280, viewport.width - 24), 400),
    height: Math.min(Math.max(360, viewport.height - 96), 560),
  };
}

const DEFAULT_LAUNCHER_SIZE: FloatingSize = { width: 138, height: 44 };

export const FloatingHelpChatbot: React.FC<FloatingHelpChatbotProps> = ({
  open,
  onToggleOpen,
  onClose,
  lang,
  context,
  hidden = false,
}) => {
  const [messages, setMessages] = useState<HelpMessage[]>([]);
  const [input, setInput] = useState('');
  const [model, setModel] = useState<ChatModelId>('gemini-4-hydrogen');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hasCustomPosition, setHasCustomPosition] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return parseStoredPosition(window.localStorage.getItem(POSITION_STORAGE_KEY)) !== null;
  });

  const [launcherPos, setLauncherPos] = useState<FloatingPoint>(() => {
    const viewport = getViewportSize();
    const stored =
      typeof window !== 'undefined'
        ? parseStoredPosition(window.localStorage.getItem(POSITION_STORAGE_KEY))
        : null;
    if (stored) {
      return clampFloatingPosition(stored, viewport, DEFAULT_LAUNCHER_SIZE, VIEWPORT_CLAMP_MARGIN);
    }
    return getDefaultFloatingPosition(viewport, DEFAULT_LAUNCHER_SIZE, DEFAULT_DOCK_MARGIN);
  });

  const [panelPos, setPanelPos] = useState<FloatingPoint>(() => {
    const viewport = getViewportSize();
    const panelSize = getPanelSize(viewport);
    const stored =
      typeof window !== 'undefined'
        ? parseStoredPosition(window.localStorage.getItem(POSITION_STORAGE_KEY))
        : null;
    if (stored) {
      return computeAnchoredPanelPosition(
        clampFloatingPosition(stored, viewport, DEFAULT_LAUNCHER_SIZE, VIEWPORT_CLAMP_MARGIN),
        DEFAULT_LAUNCHER_SIZE,
        panelSize,
        viewport,
        VIEWPORT_CLAMP_MARGIN,
      );
    }
    return getDefaultFloatingPosition(viewport, panelSize, DEFAULT_DOCK_MARGIN);
  });

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const suppressNextClickRef = useRef(false);
  const prevOpenRef = useRef(open);

  const contextLabel = useMemo(
    () => getHelpContextLabel(context, lang),
    [context, lang],
  );
  const quickPrompts = useMemo(
    () => getContextualQuickPrompts(context, lang),
    [context, lang],
  );

  const persistPosition = useCallback((pos: FloatingPoint) => {
    try {
      window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(pos));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const measureLauncherSize = useCallback((): FloatingSize => {
    const rect = launcherRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    }
    return DEFAULT_LAUNCHER_SIZE;
  }, []);

  const measurePanelSize = useCallback((): FloatingSize => {
    const rect = panelRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    }
    return getPanelSize(getViewportSize());
  }, []);

  // Keep panel and launcher anchored coherently when toggling open <-> closed
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (wasOpen === open) return;

    const viewport = getViewportSize();
    const lSize = measureLauncherSize();
    const pSize = getPanelSize(viewport);

    if (open) {
      if (!hasCustomPosition) {
        setPanelPos(getDefaultFloatingPosition(viewport, pSize, DEFAULT_DOCK_MARGIN));
      } else {
        setPanelPos(
          computeAnchoredPanelPosition(
            launcherPos,
            lSize,
            pSize,
            viewport,
            VIEWPORT_CLAMP_MARGIN,
          ),
        );
      }
    } else if (hasCustomPosition) {
      const nextLauncher = computeCollapsedLauncherPosition(
        panelPos,
        pSize,
        lSize,
        viewport,
        VIEWPORT_CLAMP_MARGIN,
      );
      setLauncherPos(nextLauncher);
      persistPosition(nextLauncher);
    } else {
      setLauncherPos(getDefaultFloatingPosition(viewport, lSize, DEFAULT_DOCK_MARGIN));
    }
  }, [open, hasCustomPosition, launcherPos, panelPos, measureLauncherSize, persistPosition]);

  // Re-clamp or re-dock smoothly on viewport resize
  useEffect(() => {
    const handleResize = () => {
      const viewport = getViewportSize();
      const lSize = measureLauncherSize();
      const pSize = getPanelSize(viewport);

      if (!hasCustomPosition) {
        setLauncherPos(getDefaultFloatingPosition(viewport, lSize, DEFAULT_DOCK_MARGIN));
        setPanelPos(getDefaultFloatingPosition(viewport, pSize, DEFAULT_DOCK_MARGIN));
      } else {
        setLauncherPos((prev) =>
          clampFloatingPosition(prev, viewport, lSize, VIEWPORT_CLAMP_MARGIN),
        );
        setPanelPos((prev) =>
          clampFloatingPosition(prev, viewport, pSize, VIEWPORT_CLAMP_MARGIN),
        );
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [hasCustomPosition, measureLauncherSize]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streaming, open]);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const resetPosition = useCallback(() => {
    playClick();
    const viewport = getViewportSize();
    const lSize = measureLauncherSize();
    const pSize = measurePanelSize();
    setLauncherPos(getDefaultFloatingPosition(viewport, lSize, DEFAULT_DOCK_MARGIN));
    setPanelPos(getDefaultFloatingPosition(viewport, pSize, DEFAULT_DOCK_MARGIN));
    setHasCustomPosition(false);
    try {
      window.localStorage.removeItem(POSITION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [measureLauncherSize, measurePanelSize]);

  const startDrag = useCallback(
    (
      e: React.PointerEvent<HTMLElement>,
      target: 'launcher' | 'panel',
    ) => {
      if (e.button !== 0) return;

      // Never hijack clicks on interactive buttons inside the chat header
      if (
        target === 'panel' &&
        (e.target as HTMLElement).closest('button, input, textarea, select, a')
      ) {
        return;
      }

      const startPointer: FloatingPoint = { x: e.clientX, y: e.clientY };
      const startPos: FloatingPoint = target === 'panel' ? panelPos : launcherPos;
      const elementSize =
        target === 'panel' ? measurePanelSize() : measureLauncherSize();
      let dragged = false;
      let latestPos = startPos;

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const currentPointer: FloatingPoint = {
          x: moveEvent.clientX,
          y: moveEvent.clientY,
        };
        if (!dragged && !hasExceededDragThreshold(startPointer, currentPointer)) {
          return;
        }
        if (!dragged) {
          dragged = true;
          setIsDragging(true);
        }

        const viewport = getViewportSize();
        latestPos = computeDraggedPosition(
          startPos,
          startPointer,
          currentPointer,
          viewport,
          elementSize,
          VIEWPORT_CLAMP_MARGIN,
        );

        if (target === 'panel') {
          setPanelPos(latestPos);
        } else {
          setLauncherPos(latestPos);
        }
      };

      const finishDrag = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);

        if (dragged) {
          setIsDragging(false);
          setHasCustomPosition(true);
          if (target === 'launcher') {
            suppressNextClickRef.current = true;
            window.setTimeout(() => {
              suppressNextClickRef.current = false;
            }, 0);
            persistPosition(latestPos);
          } else {
            const viewport = getViewportSize();
            const collapsed = computeCollapsedLauncherPosition(
              latestPos,
              elementSize,
              measureLauncherSize(),
              viewport,
              VIEWPORT_CLAMP_MARGIN,
            );
            setLauncherPos(collapsed);
            persistPosition(collapsed);
          }
        }
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    },
    [
      launcherPos,
      panelPos,
      measureLauncherSize,
      measurePanelSize,
      persistPosition,
    ],
  );

  if (hidden) return null;

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    );
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed) {
      setError(
        lang === 'de'
          ? 'Bitte gib eine Frage ein.'
          : 'Please enter a question before sending.',
      );
      return;
    }
    if (streaming) return;

    setError(null);
    const historyPayload: ChatTurn[] = messages
      .filter((m) => m.text.trim().length > 0)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg: HelpMessage = {
      id: `hu-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const assistantId = `hm-${Date.now() + 1}`;
    const assistantPlaceholder: HelpMessage = {
      id: assistantId,
      role: 'model',
      text: '',
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          message: trimmed,
          history: historyPayload,
          lang,
          context,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errMessage = `Request failed (${response.status})`;
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) errMessage = data.error;
        } catch {
          // Non-JSON error body
        }
        throw new Error(errMessage);
      }

      if (!response.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let receivedAnyText = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, remainder } = parseSseBuffer(buffer);
        buffer = remainder;

        for (const evt of events) {
          if (evt.error) {
            throw new Error(evt.error);
          }
          if (evt.chunk) {
            receivedAnyText = true;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, text: m.text + evt.chunk } : m,
              ),
            );
          }
          if (evt.done) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, streaming: false } : m,
              ),
            );
          }
        }
      }

      if (!receivedAnyText) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setError(
          lang === 'de'
            ? 'Keine Antwort vom KI-Dienst erhalten. Bitte versuche es erneut.'
            : 'No response was received from the AI service. Please try again.',
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, streaming: false } : m,
          ),
        );
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setMessages((prev) =>
          prev
            .map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
            .filter((m) => !(m.id === assistantId && m.text.trim().length === 0)),
        );
      } else {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && m.text.trim().length === 0)),
        );
        setError(
          err instanceof Error ? err.message : 'Unable to reach AI Help assistant.',
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  if (open) {
    return (
      <section
        ref={panelRef}
        id="floating-ai-help-panel"
        data-testid="floating-help-panel"
        data-dragging={isDragging ? 'true' : 'false'}
        role="dialog"
        aria-modal="false"
        aria-label={lang === 'de' ? 'Beweglicher KI-Hilfe Chat' : 'Movable AI Help Chat'}
        style={{
          transform: `translate3d(${panelPos.x}px, ${panelPos.y}px, 0)`,
        }}
        className={`fixed top-0 left-0 z-40 w-[min(calc(100vw-1.5rem),400px)] h-[min(calc(100vh-6rem),560px)] rounded-xl border bg-white dark:bg-[#0E1729] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden will-change-transform ${
          isDragging
            ? 'border-sky-500 ring-2 ring-sky-500/40 shadow-2xl select-none'
            : 'border-slate-300 dark:border-slate-700 shadow-2xl'
        }`}
      >
        {/* Draggable Header Bar */}
        <header
          data-testid="floating-help-drag-handle"
          onPointerDown={(e) => startDrag(e, 'panel')}
          onDoubleClick={resetPosition}
          title={
            lang === 'de'
              ? 'Ziehen zum Verschieben · Doppelklick zum Zurücksetzen'
              : 'Drag to move · Double-click to reset dock'
          }
          className={`px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 touch-none select-none ${
            isDragging ? 'cursor-grabbing bg-sky-500/5' : 'cursor-grab'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <GripVertical
              className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-display font-bold truncate">
                {lang === 'de' ? 'KI-Hilfe' : 'AI Help'}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {contextLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="group"
              aria-label={lang === 'de' ? 'Antwortmodus wählen' : 'Select response mode'}
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              {HELP_MODELS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={streaming}
                  onClick={() => {
                    playClick();
                    setModel(opt.id);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    model === opt.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label[lang]}
                </button>
              ))}
            </div>

            {hasCustomPosition && (
              <button
                type="button"
                onClick={resetPosition}
                aria-label={lang === 'de' ? 'Position zurücksetzen' : 'Reset chat position'}
                title={lang === 'de' ? 'Zurück nach unten rechts' : 'Dock to bottom-right'}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/60 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  stopStreaming();
                  setMessages([]);
                  setError(null);
                }}
                aria-label={lang === 'de' ? 'Chat leeren' : 'Clear chat'}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:border-rose-500/60 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playClick();
                onClose();
              }}
              aria-label={lang === 'de' ? 'KI-Hilfe minimieren' : 'Minimize AI Help'}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-sky-500 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Messages Area */}
        <div
          data-testid="floating-help-thread"
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3"
        >
          {messages.length === 0 ? (
            <div className="space-y-3 py-1">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'de'
                  ? 'Ziehe die obere Leiste, um dieses Fenster frei zu bewegen. Frag mich jederzeit zu Missionen, MCP-Policies, PII-Maskierung oder der Gateway-Architektur.'
                  : 'Drag the top bar to move this chat anywhere on screen. Ask me anytime about missions, MCP policies, PII masking, or how the gateway works.'}
              </p>
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {lang === 'de' ? 'Passende Fragen für diesen Bereich' : 'Suggested for this view'}
                </div>
                {quickPrompts.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      playClick();
                      void handleSend(prompt);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] hover:border-sky-500 text-xs text-slate-800 dark:text-slate-200 leading-snug transition-colors"
                  >
                    {prompt}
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
                  className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-sky-500 text-slate-950 font-medium'
                      : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.text ? (
                    msg.text
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" aria-hidden="true" />
                      {lang === 'de' ? 'Antwort fließt…' : 'Streaming answer…'}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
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
            void handleSend();
          }}
          className="px-3.5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] flex items-center gap-2 shrink-0"
        >
          <label htmlFor="floating-help-input" className="sr-only">
            {lang === 'de' ? 'Hilfe-Frage eingeben' : 'Type your help question'}
          </label>
          <input
            ref={inputRef}
            id="floating-help-input"
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError(null);
            }}
            placeholder={
              lang === 'de' ? 'Frage zur Gateway Academy…' : 'Ask about Gateway Academy…'
            }
            disabled={streaming}
            className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs sm:text-sm focus:outline-none focus:border-sky-500"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => {
                playClick();
                stopStreaming();
              }}
              aria-label={lang === 'de' ? 'Antwort stoppen' : 'Stop response'}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/20 transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              {lang === 'de' ? 'Stopp' : 'Stop'}
            </button>
          ) : (
            <button
              type="submit"
              aria-label={lang === 'de' ? 'Frage senden' : 'Send question'}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Senden' : 'Send'}
            </button>
          )}
        </form>
      </section>
    );
  }

  return (
    <button
      ref={launcherRef}
      type="button"
      data-testid="floating-help-launcher"
      data-dragging={isDragging ? 'true' : 'false'}
      aria-expanded={false}
      aria-controls="floating-ai-help-panel"
      aria-label={
        lang === 'de'
          ? 'KI-Hilfe öffnen oder ziehen zum Verschieben'
          : 'Open AI Help or drag to move'
      }
      title={
        lang === 'de'
          ? 'Klicken zum Öffnen · Ziehen zum Verschieben'
          : 'Click to open · Drag to move'
      }
      style={{
        transform: `translate3d(${launcherPos.x}px, ${launcherPos.y}px, 0)`,
      }}
      onPointerDown={(e) => startDrag(e, 'launcher')}
      onClick={() => {
        if (suppressNextClickRef.current) return;
        playClick();
        onToggleOpen();
      }}
      className={`fixed top-0 left-0 z-40 inline-flex items-center gap-2 h-11 pl-3 pr-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm shadow-lg border border-sky-400/60 touch-none select-none whitespace-nowrap will-change-transform ${
        isDragging ? 'cursor-grabbing ring-2 ring-sky-300 shadow-2xl scale-[1.02]' : 'cursor-grab'
      }`}
    >
      <GripVertical className="w-3.5 h-3.5 opacity-60 shrink-0" aria-hidden="true" />
      <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{lang === 'de' ? 'KI-Hilfe' : 'AI Help'}</span>
    </button>
  );
};
