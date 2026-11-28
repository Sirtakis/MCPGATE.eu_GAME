import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Sun, Moon, BookOpen, Users } from 'lucide-react';
import { TITLE_BACKDROP_URL, UI_TEXT, t } from '../content/i18n';
import { Language, ThemeMode } from '../engine/types';
import { playClick } from './sound';

interface TitleScreenProps {
  lang: Language;
  theme: ThemeMode;
  muted: boolean;
  hasProgress: boolean;
  onStart: () => void;
  onOpenArena: () => void;
  onOpenGlossary: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  lang,
  theme,
  muted,
  hasProgress,
  onStart,
  onOpenArena,
  onOpenGlossary,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        playClick();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#08101E] text-slate-100 flex flex-col justify-between">
      {/* Illustrated Key-Art Backdrop */}
      {!imgFailed ? (
        <img
          src={TITLE_BACKDROP_URL}
          alt="Acme GmbH Security Operations Center at twilight"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center select-none pointer-events-none"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#08101E] via-[#0F1B33] to-[#162744]"
        />
      )}

      {/* Calm negative-space contrast scrim on the left third for typography */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[#070E1B]/95 via-[#070E1B]/72 to-[#070E1B]/20"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-32 pointer-events-none bg-gradient-to-t from-[#070E1B]/90 to-transparent"
      />

      {/* Top-right compact utility icons */}
      <div className="relative z-10 flex items-center justify-end gap-2 px-6 pt-6 sm:px-10">
        <button
          type="button"
          onClick={() => {
            playClick();
            onToggleLang();
          }}
          className="h-10 px-3 rounded-md bg-slate-900/80 border border-slate-700/80 text-xs font-mono font-medium text-slate-200 hover:border-sky-400 hover:text-white transition-colors whitespace-nowrap"
          aria-label="Switch language Deutsch / English"
        >
          {lang === 'de' ? 'DE / EN' : 'EN / DE'}
        </button>
        <button
          type="button"
          onClick={() => {
            playClick();
            onToggleTheme();
          }}
          className="h-10 w-10 inline-flex items-center justify-center rounded-md bg-slate-900/80 border border-slate-700/80 text-slate-200 hover:border-sky-400 hover:text-white transition-colors"
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="h-10 w-10 inline-flex items-center justify-center rounded-md bg-slate-900/80 border border-slate-700/80 text-slate-200 hover:border-sky-400 hover:text-white transition-colors"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Main Title Lockup anchored in left negative space */}
      <main className="relative z-10 flex-1 flex items-center px-6 sm:px-12 lg:px-16">
        <div className="max-w-xl space-y-8">
          {/* Bespoke inline SVG Title Emblem + Wordmark */}
          <div className="space-y-4">
            <svg
              viewBox="0 0 420 112"
              className="w-full max-w-[420px] h-auto"
              role="img"
              aria-label="Gateway Academy"
            >
              {/* Shield / Pipeline Gateway Emblem */}
              <g transform="translate(2, 10)">
                <rect
                  x="0"
                  y="0"
                  width="76"
                  height="76"
                  rx="14"
                  fill="#0F1C33"
                  stroke="#38BDF8"
                  strokeWidth="2.2"
                />
                <path
                  d="M16 38 H30 M46 38 H60"
                  stroke="#38BDF8"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <polygon
                  points="38,16 52,24 52,42 38,58 24,42 24,24"
                  fill="#172A4A"
                  stroke="#7DD3FC"
                  strokeWidth="2.2"
                />
                <circle cx="38" cy="36" r="5" fill="#38BDF8" />
                <path
                  d="M16 62 H60"
                  stroke="#334155"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="22" cy="62" r="2.5" fill="#38BDF8" />
                <circle cx="38" cy="62" r="2.5" fill="#10B981" />
                <circle cx="54" cy="62" r="2.5" fill="#38BDF8" />
              </g>
              {/* Display Title Typography */}
              <text
                x="96"
                y="48"
                fill="#F8FAFC"
                fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
                fontWeight="800"
                fontSize="36"
                letterSpacing="-0.03em"
              >
                GATEWAY
              </text>
              <text
                x="96"
                y="82"
                fill="#38BDF8"
                fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
                fontWeight="700"
                fontSize="28"
                letterSpacing="0.06em"
              >
                ACADEMY
              </text>
            </svg>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-md">
              {lang === 'de'
                ? 'Sichere die KI-Agenten der Acme GmbH im Control Room und baue fehlertolerante MCP-Clients im Dev Lab.'
                : 'Secure Acme GmbH’s AI agents in the Control Room and build resilient MCP clients in the Dev Lab.'}
            </p>
          </div>

          {/* Primary Actions (<= 3 actions) */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={() => {
                playClick();
                onStart();
              }}
              className="px-7 py-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-slate-950 font-display font-bold text-base tracking-tight transition-all shadow-lg shadow-sky-950/50 whitespace-nowrap"
            >
              {hasProgress ? t(UI_TEXT.continueShift, lang) : t(UI_TEXT.startGame, lang)}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenArena();
              }}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              {lang === 'de' ? 'Mehrspieler-Arena (Free & Gmail)' : 'Multiplayer Arena (Free & Gmail)'}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenGlossary();
              }}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-100 font-medium text-sm transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 text-sky-400" />
              {t(UI_TEXT.fieldGuide, lang)}
            </button>
          </div>

          <div className="text-xs text-slate-400 font-mono flex flex-wrap items-center gap-2">
            <span>Acme GmbH</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'de' ? '11 Admin-Missionen' : '11 Admin Missions'}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'de' ? '8 Dev-Missionen' : '8 Dev Missions'}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'de' ? '100 % Browser-Simulator' : '100% In-Browser Simulator'}</span>
          </div>
        </div>
      </main>

      {/* Single flat control hint line in bottom safe margin */}
      <footer className="relative z-10 px-6 pb-6 sm:px-12 lg:px-16">
        <p className="text-xs font-mono text-slate-400">
          {lang === 'de'
            ? 'Enter / Leertaste Start · Klick / Drag Steuerung · M Ton · Esc Menü'
            : 'Enter / Space Start · Click / Drag Controls · M Mute · Esc Menu'}
        </p>
      </footer>
    </div>
  );
};
