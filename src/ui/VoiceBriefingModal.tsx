import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Volume2,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  ALLOWED_LIVE_VOICES,
  LIVE_VOICE_MODEL,
  LiveVoiceName,
} from '../engine/aiStudioConfig';
import {
  LIVE_INPUT_SAMPLE_RATE,
  LIVE_OUTPUT_SAMPLE_RATE,
  base64ToPcm16Float32,
  computeRmsLevel,
  float32ToPcm16Base64,
} from '../engine/pcmAudio';
import { Language } from '../engine/types';
import { playClick } from './sound';

interface VoiceBriefingModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'mentor';
  text: string;
}

type ConnectionState = 'idle' | 'connecting' | 'live' | 'error';

export const VoiceBriefingModal: React.FC<VoiceBriefingModalProps> = ({
  open,
  lang,
  onClose,
}) => {
  const [voice, setVoice] = useState<LiveVoiceName>('Zephyr');
  const [status, setStatus] = useState<ConnectionState>('idle');
  const [micMuted, setMicMuted] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [textPrompt, setTextPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Refs used inside audio & WebSocket callbacks to prevent stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const micMutedRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const lastMeterUpdateRef = useRef(0);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const cleanupSession = useCallback(() => {
    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    setInputLevel(0);
    setStatus('idle');
  }, [stopPlaybackQueue]);

  useEffect(() => {
    if (!open) {
      cleanupSession();
    }
    return () => cleanupSession();
  }, [open, cleanupSession]);

  if (!open) return null;

  const schedulePcmPlayback = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const samples = base64ToPcm16Float32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, LIVE_OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
    source.start(startAt);
  };

  const appendTranscript = (speaker: 'user' | 'mentor', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text} ${clean}`.trim() },
        ];
      }
      return [...prev, { id: `${speaker}-${Date.now()}-${prev.length}`, speaker, text: clean }];
    });
  };

  const startLiveCall = async () => {
    if (status === 'connecting' || status === 'live') return;
    setError(null);
    setStatus('connecting');

    try {
      const outputCtx = new AudioContext({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/live?voice=${encodeURIComponent(voice)}&lang=${lang}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            audio?: string;
            interrupted?: boolean;
            text?: string;
            error?: string;
          };
          if (msg.type === 'ready') {
            setStatus('live');
          } else if (msg.audio) {
            schedulePcmPlayback(msg.audio);
          } else if (msg.interrupted || msg.type === 'interrupted') {
            stopPlaybackQueue();
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript('user', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTranscript('mentor', msg.text);
          } else if (msg.type === 'error' && msg.error) {
            setError(msg.error);
            setStatus('error');
          } else if (msg.type === 'closed') {
            cleanupSession();
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onerror = () => {
        setError(
          lang === 'de'
            ? 'WebSocket-Verbindung zum Live-Voice-Server fehlgeschlagen.'
            : 'WebSocket connection to the Live Voice server failed.'
        );
        setStatus('error');
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };

      // Capture microphone audio at 16kHz PCM if available
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamRef.current = stream;
          const inputCtx = new AudioContext({ sampleRate: LIVE_INPUT_SAMPLE_RATE });
          inputCtxRef.current = inputCtx;

          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          source.connect(processor);
          processor.connect(inputCtx.destination);

          processor.onaudioprocess = (e) => {
            if (micMutedRef.current) return;
            const socket = wsRef.current;
            if (!socket || socket.readyState !== WebSocket.OPEN) return;
            const samples = e.inputBuffer.getChannelData(0);
            const base64 = float32ToPcm16Base64(samples);
            socket.send(JSON.stringify({ audio: base64 }));

            const now = performance.now();
            if (now - lastMeterUpdateRef.current > 100) {
              lastMeterUpdateRef.current = now;
              setInputLevel(computeRmsLevel(samples));
            }
          };
        } catch {
          // Allow text-to-voice live session if microphone permission is denied/unavailable
          setError(
            lang === 'de'
              ? 'Mikrofon nicht verfügbar – du kannst dennoch live per Text sprechen und Maras Audio-Antwort hören.'
              : 'Microphone unavailable — you can still send live prompts below and hear Mara reply in real-time audio.'
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start voice session.');
      setStatus('error');
    }
  };

  const sendLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textPrompt.trim();
    if (!trimmed) return;
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError(
        lang === 'de'
          ? 'Starte zuerst ein Live-Gespräch.'
          : 'Start a live voice session first.'
      );
      return;
    }
    socket.send(JSON.stringify({ text: trimmed }));
    appendTranscript('user', trimmed);
    setTextPrompt('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-live-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          cleanupSession();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden max-h-[88vh]">
        {/* Header */}
        <header className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="voice-live-title" className="font-display font-bold text-base sm:text-lg truncate">
                {lang === 'de' ? 'Live-Voice-Briefing mit Mara' : 'Live Voice Briefing with Mara'}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {LIVE_VOICE_MODEL} · 16kHz PCM In / 24kHz PCM Out
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              cleanupSession();
              onClose();
            }}
            aria-label={lang === 'de' ? 'Voice-Briefing schließen' : 'Close voice briefing'}
            className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center justify-center hover:border-sky-500 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Controls & Voice Selector */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="live-voice-select" className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {lang === 'de' ? 'Stimme:' : 'Voice:'}
              </label>
              <select
                id="live-voice-select"
                value={voice}
                disabled={status === 'live' || status === 'connecting'}
                onChange={(e) => setVoice(e.target.value as LiveVoiceName)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs font-medium"
              >
                {ALLOWED_LIVE_VOICES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              {status === 'live' && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setMicMuted((m) => !m);
                  }}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-medium transition-colors ${
                    micMuted
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500'
                  }`}
                >
                  {micMuted ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      {lang === 'de' ? 'Stumm' : 'Muted'}
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      {lang === 'de' ? 'Mikro aktiv' : 'Mic On'}
                    </>
                  )}
                </button>
              )}

              {status === 'live' || status === 'connecting' ? (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    cleanupSession();
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-display font-bold text-xs transition-colors"
                >
                  <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'de' ? 'Gespräch beenden' : 'End Call'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    void startLiveCall();
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'de' ? 'Live-Gespräch starten' : 'Start Live Voice'}
                </button>
              )}
            </div>
          </div>

          {/* Static Audio Level Bar (zero pulsating animations) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span>
                {status === 'live'
                  ? lang === 'de'
                    ? 'Verbunden · Sprich direkt mit Mara über Gateway-Themen'
                    : 'Connected · Speak directly with Mara about Gateway security'
                  : status === 'connecting'
                  ? lang === 'de'
                    ? 'Verbinde mit gemini-3.8-live…'
                    : 'Connecting to gemini-3.8-live…'
                  : lang === 'de'
                  ? 'Bereit für Echtzeit-Sprachgespräch'
                  : 'Ready for real-time voice conversation'}
              </span>
              <span className="tabular-nums">{Math.round(inputLevel * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-100"
                style={{ width: `${Math.min(100, Math.round(inputLevel * 220))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Transcript Log */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 min-h-[200px]">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {transcript.length === 0 ? (
            <div className="py-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {lang === 'de'
                ? 'Starte den Anruf und stelle Fragen zu MCP Policies, PII-Maskierung oder JSON-RPC Clients. Das Live-Transkript erscheint hier.'
                : 'Start the live call and ask about MCP policies, PII masking, or JSON-RPC clients. Your real-time transcript will appear here.'}
            </div>
          ) : (
            transcript.map((item) => (
              <div
                key={item.id}
                className={`p-3 rounded-xl text-xs sm:text-sm ${
                  item.speaker === 'user'
                    ? 'bg-sky-500/10 border border-sky-500/30 ml-8'
                    : 'bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 mr-8'
                }`}
              >
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-0.5">
                  {item.speaker === 'user' ? (lang === 'de' ? 'Du' : 'You') : 'Mara (Live)'}
                </div>
                <p className="leading-relaxed">{item.text}</p>
              </div>
            ))
          )}
        </div>

        {/* Optional Live Text Nudge */}
        <form
          onSubmit={sendLiveText}
          className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] flex items-center gap-2"
        >
          <label htmlFor="live-text-nudge" className="sr-only">
            {lang === 'de' ? 'Textnachricht im Live-Anruf senden' : 'Send text prompt in live call'}
          </label>
          <input
            id="live-text-nudge"
            type="text"
            value={textPrompt}
            onChange={(e) => setTextPrompt(e.target.value)}
            disabled={status !== 'live'}
            placeholder={
              lang === 'de'
                ? 'Optional: Textfrage in den Live-Anruf senden…'
                : 'Optional: type a live prompt into the voice session…'
            }
            className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-xs disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={status !== 'live'}
            className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            {lang === 'de' ? 'Senden' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
};
