import React, { useEffect, useState } from 'react';
import { ArrowLeft, Shield, Terminal, BookOpen, Sun, Moon, Volume2, VolumeX, RotateCcw } from 'lucide-react';
import { UI_TEXT, t } from '../content/i18n';
import { MissionDefinition } from '../content/missions';
import {
  GatewaySimulator,
  createDefaultAcmeTools,
  createEmptyTenantState,
} from '../engine/gateway-sim';
import { Language, ThemeMode } from '../engine/types';
import { ControlRoomWorkspace } from './ControlRoomWorkspace';
import { DevLabWorkspace } from './DevLabWorkspace';
import { playClick } from './sound';

interface SandboxViewProps {
  lang: Language;
  theme: ThemeMode;
  muted: boolean;
  onBackToMap: () => void;
  onOpenGlossary: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

const SANDBOX_DUMMY_MISSION: MissionDefinition = {
  id: 'sandbox-free-play',
  numberLabel: 'SANDBOX',
  track: 'admin',
  taskMode: 'admin_config',
  defaultPanel: 'servers',
  title: { de: 'Acme Sandbox', en: 'Acme Sandbox' },
  subtitle: {
    de: 'Freies Spiel mit allen 6 Acme-Servern & komplettem Gateway',
    en: 'Free play with all 6 Acme servers & complete simulated gateway',
  },
  character: 'mara',
  briefing: { de: [], en: [] },
  objectives: { de: [], en: [] },
  hints: { de: ['', '', ''], en: ['', '', ''] },
  debrief: { de: ['', '', ''], en: ['', '', ''] },
  concepts: [],
  setup: async () => ({ state: createEmptyTenantState(), tokensByAlias: {} }),
};

export const SandboxView: React.FC<SandboxViewProps> = ({
  lang,
  theme,
  muted,
  onBackToMap,
  onOpenGlossary,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
}) => {
  const [viewMode, setViewMode] = useState<'control_room' | 'dev_console'>('control_room');
  const [simulator, setSimulator] = useState<GatewaySimulator | null>(null);
  const [tokensByAlias, setTokensByAlias] = useState<Record<string, string>>({});

  const initSandbox = async () => {
    const state = createEmptyTenantState('tenant_acme', 'Acme GmbH (Sandbox)');
    const { servers, tools } = await createDefaultAcmeTools(
      ['crm', 'hr', 'docs', 'chat', 'project', 'automation'],
      ['*']
    );
    state.servers = servers;
    state.tools = tools;
    state.toolsets = [
      { id: 'ts_all', name: 'Acme Full Sandbox', tools: tools.map((tl) => `${tl.namespace}.${tl.name}`) },
    ];
    state.roles = [{ id: 'role_sandbox', name: 'Sandbox Engineer', toolsetIds: ['ts_all'] }];
    state.principals = [{ id: 'pr_kit', name: 'Kit (Sandbox)', type: 'agent', roleIds: ['role_sandbox'] }];
    state.policyVersions = [
      {
        version: 1,
        status: 'published',
        comment: 'Sandbox initial policy: allow read & write, require approval on destructive',
        publishedAt: Date.now(),
        rules: [
          { id: 'sb_r1', tool_risk: 'destructive', effect: 'require_approval', priority: 900, conditions: {} },
          { id: 'sb_r2', tool_risk: 'write', effect: 'allow', priority: 200, conditions: {} },
          { id: 'sb_r3', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} },
        ],
      },
    ];
    state.piiRules = [
      {
        id: 'sb_pii_1',
        name: 'Mask Salary',
        enabled: true,
        kind: 'field',
        pattern: 'salary',
        action: 'mask',
        applies_to_roles: [],
      },
    ];
    const sim = new GatewaySimulator(state);
    const tok = await sim.issueToken({
      name: 'Sandbox Kit Token',
      principalId: 'pr_kit',
      scopes: ['tools:list', 'tools:call'],
      toolsetIds: ['ts_all'],
      expiryDays: 90,
    });
    setSimulator(sim);
    setTokensByAlias({ kit: tok.rawToken! });
  };

  useEffect(() => {
    void initSandbox();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                playClick();
                onBackToMap();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t(UI_TEXT.campusMap, lang)}
            </button>
            <div>
              <div className="text-xs font-mono text-sky-600 dark:text-sky-400">SANDBOX · ACME GMBH</div>
              <h1 className="text-base sm:text-lg font-display font-bold">
                {t(UI_TEXT.sandbox, lang)}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setViewMode('control_room');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
                  viewMode === 'control_room'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Control Room
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setViewMode('dev_console');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
                  viewMode === 'dev_console'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                JSON-RPC Console
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                void initSandbox();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'de' ? 'Neu starten' : 'Reset'}
            </button>
            <button
              type="button"
              onClick={onOpenGlossary}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-500" />
              {t(UI_TEXT.fieldGuide, lang)}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono hover:border-sky-500"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label="Toggle mute"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {simulator && viewMode === 'control_room' && (
          <ControlRoomWorkspace
            mission={SANDBOX_DUMMY_MISSION}
            simulator={simulator}
            tokensByAlias={tokensByAlias}
            lang={lang}
            hintsUsed={0}
            sandboxMode
            onTokensUpdate={setTokensByAlias}
          />
        )}
        {simulator && viewMode === 'dev_console' && (
          <DevLabWorkspace
            mission={SANDBOX_DUMMY_MISSION}
            simulator={simulator}
            tokensByAlias={tokensByAlias}
            lang={lang}
            hintsUsed={0}
            sandboxConsoleMode
          />
        )}
      </main>
    </div>
  );
};
