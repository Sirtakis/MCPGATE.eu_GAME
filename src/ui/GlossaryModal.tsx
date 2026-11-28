import React, { useMemo, useState } from 'react';
import { X, Search, Lock, BookOpen } from 'lucide-react';
import { GLOSSARY_ENTRIES } from '../content/glossary';
import { Language } from '../engine/types';

interface GlossaryModalProps {
  open: boolean;
  lang: Language;
  unlockedIds: string[];
  initialTermId?: string | null;
  onClose: () => void;
}

export const GlossaryModal: React.FC<GlossaryModalProps> = ({
  open,
  lang,
  unlockedIds,
  initialTermId,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(initialTermId ?? null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY_ENTRIES.filter((entry) => {
      if (!showAll && !unlockedIds.includes(entry.id)) return false;
      if (!q) return true;
      return (
        entry.term[lang].toLowerCase().includes(q) ||
        entry.definition[lang].toLowerCase().includes(q) ||
        entry.productLocation[lang].toLowerCase().includes(q) ||
        entry.example.toLowerCase().includes(q)
      );
    });
  }, [query, showAll, unlockedIds, lang]);

  if (!open) return null;

  const focused = selectedId
    ? GLOSSARY_ENTRIES.find((e) => e.id === selectedId)
    : filtered[0] ?? GLOSSARY_ENTRIES[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'de' ? 'Feldführer (Glossar)' : 'Field Guide (Glossary)'}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-display font-bold">
                {lang === 'de' ? 'Feldführer — Gateway-Konzepte' : 'Field Guide — Gateway Concepts'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {unlockedIds.length} / {GLOSSARY_ENTRIES.length}{' '}
                {lang === 'de' ? 'in Missionen entdeckt' : 'discovered in missions'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'de' ? 'Schließen' : 'Close'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 bg-slate-50 dark:bg-[#0D1525]">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                lang === 'de'
                  ? 'Konzept, Menüpunkt oder Fehlercode suchen...'
                  : 'Search concept, menu path, or error code...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                showAll
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'de' ? `Alle (${GLOSSARY_ENTRIES.length})` : `All (${GLOSSARY_ENTRIES.length})`}
            </button>
            <button
              type="button"
              onClick={() => setShowAll(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !showAll
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'de'
                ? `Entdeckt (${unlockedIds.length})`
                : `Discovered (${unlockedIds.length})`}
            </button>
          </div>
        </div>

        {/* Body split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {filtered.map((entry) => {
              const unlocked = unlockedIds.includes(entry.id);
              const active = focused?.id === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-sky-500/15 text-sky-900 dark:text-sky-200'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{entry.term[lang]}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {entry.productLocation[lang]}
                    </div>
                  </div>
                  {!unlocked && (
                    <Lock
                      className="w-3.5 h-3.5 text-slate-400 shrink-0"
                      aria-label={lang === 'de' ? 'Noch nicht in Mission entdeckt' : 'Not yet discovered in campaign'}
                    />
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                {lang === 'de' ? 'Keine passenden Konzepte gefunden.' : 'No matching concepts found.'}
              </div>
            )}
          </div>

          <div className="md:col-span-7 overflow-y-auto p-6 space-y-5">
            {focused && (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-mono text-sky-700 dark:text-sky-400">
                    {focused.productLocation[lang]}
                  </div>
                  <h3 className="text-2xl font-display font-bold">{focused.term[lang]}</h3>
                  <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                    {focused.definition[lang]}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {lang === 'de' ? 'Praxisbeispiel (5 Zeilen)' : 'Practical Example (5 lines)'}
                  </div>
                  <pre className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto">
                    {focused.example}
                  </pre>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
