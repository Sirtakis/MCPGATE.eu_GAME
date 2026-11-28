import React, { useState } from 'react';
import { Shield, Server, Bot, ArrowRight, Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import { MissionDefinition, MissionEvaluation } from '../content/missions';
import { GatewaySimulator, createDefaultAcmeTools, createEmptyTenantState } from '../engine/gateway-sim';
import { GatewayHttpResponse, Language } from '../engine/types';
import { PipelineView } from './PipelineView';
import { playBlock, playClick, playPass, playVictory } from './sound';

interface IntroMissionProps {
  mission: MissionDefinition;
  lang: Language;
  hintsUsed: number;
  onComplete: (evaluation: MissionEvaluation) => void;
}

export const IntroMission: React.FC<IntroMissionProps> = ({
  mission,
  lang,
  hintsUsed,
  onComplete,
}) => {
  const [gatewayPlaced, setGatewayPlaced] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [callState, setCallState] = useState<'idle' | 'leaked' | 'protected'>('idle');
  const [lastResponse, setLastResponse] = useState<GatewayHttpResponse | null>(null);
  const [displayedSalary, setDisplayedSalary] = useState<string>('118500 CHF');
  const [displayedIban, setDisplayedIban] = useState<string>('CH93 0076 2011 6238 5295 7');

  const runLiveCall = async (withGateway: boolean) => {
    playClick();
    if (!withGateway) {
      setDisplayedSalary('118500 CHF');
      setDisplayedIban('CH93 0076 2011 6238 5295 7');
      setCallState('leaked');
      setLastResponse(null);
      playBlock();
      return;
    }

    // Run through the REAL simulated gateway with salary & IBAN PII rules!
    const state = createEmptyTenantState('tenant_acme', 'Acme GmbH');
    const { servers, tools } = await createDefaultAcmeTools(['hr', 'crm', 'docs'], ['*']);
    state.servers = servers;
    state.tools = tools;
    state.toolsets = [{ id: 'ts_intro', name: 'Intro', tools: ['hr.read_salaries'] }];
    state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_intro'] }];
    state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
    state.policyVersions = [
      {
        version: 1,
        status: 'published',
        comment: 'Intro allow read',
        publishedAt: Date.now(),
        rules: [{ id: 'r1', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} }],
      },
    ];
    state.piiRules = [
      {
        id: 'p_sal',
        name: 'Mask Salary',
        enabled: true,
        kind: 'field',
        pattern: 'salary',
        action: 'mask',
        applies_to_roles: ['role_vertrieb'],
      },
      {
        id: 'p_iban',
        name: 'Hash IBAN',
        enabled: true,
        kind: 'detector',
        detector: 'iban',
        action: 'hash',
        applies_to_roles: ['role_vertrieb'],
      },
    ];

    const sim = new GatewaySimulator(state);
    const tok = await sim.issueToken({
      name: 'Kit Intro Token',
      principalId: 'pr_kit',
      scopes: ['tools:list', 'tools:call'],
      toolsetIds: ['ts_intro'],
      expiryDays: 30,
    });
    const init = await sim.handleRequest({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok.rawToken}` },
      body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
    });
    const res = await sim.handleRequest({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok.rawToken}`,
        'Mcp-Session-Id': init.headers['Mcp-Session-Id'],
      },
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'hr.read_salaries', arguments: { department: 'Vertrieb' } },
      },
    });

    const firstRec = ((res.protectedResult as { records?: Record<string, unknown>[] })?.records ?? [])[0];
    setDisplayedSalary(String(firstRec?.salary ?? '[MASKIERT]'));
    setDisplayedIban(String(firstRec?.iban ?? '[SHA256:...]'));
    setLastResponse(res);
    setCallState('protected');
    playVictory();

    if (mission.evaluate) {
      const evaluation = await mission.evaluate({
        state,
        tokensByAlias: { kit: tok.rawToken! },
        callResults: [],
        hintsUsed,
        uiAnswers: { gatewayPlaced: true, salaryMasked: firstRec?.salary === '[MASKIERT]' },
      });
      onComplete(evaluation);
    }
  };

  const handlePlaceGateway = () => {
    playPass();
    setGatewayPlaced(true);
    setDragging(false);
    // Automatically run the live protected call so the player watches the leak transform immediately!
    void runLiveCall(true);
  };

  return (
    <div className="space-y-5">
      {/* Interactive Drag-and-Drop Architecture Stage */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-slate-100">
              {lang === 'de'
                ? 'Interaktive Architektur: Agent → Gateway → MCP-Server'
                : 'Interactive Architecture: Agent → Gateway → MCP Servers'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {lang === 'de'
                ? 'Teste zuerst den direkten Aufruf (Leak!) oder ziehe das MCP Security Gateway in die Mitte.'
                : 'Try the direct call first (watch the salary leak!) or drag the MCP Security Gateway into the center slot.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!gatewayPlaced && (
              <button
                type="button"
                onClick={() => runLiveCall(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-800 dark:text-rose-200 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {lang === 'de' ? 'Ohne Gateway testen' : 'Test Without Gateway'}
              </button>
            )}
            {gatewayPlaced && (
              <button
                type="button"
                onClick={() => runLiveCall(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {lang === 'de' ? 'Erneut durch Gateway senden' : 'Re-run Through Gateway'}
              </button>
            )}
          </div>
        </div>

        {/* 3-Column Visual Architecture Diagram */}
        <div className="grid grid-cols-1 md:grid-cols-11 gap-4 items-center">
          {/* Left: AI Agent (Kit) */}
          <div className="md:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1525] p-4 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Bot className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-display font-bold">Kit (AI Agent)</div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  role: Vertrieb
                </div>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-700 dark:text-slate-300">
              tools/call → hr.read_salaries
            </div>
            <div
              className={`p-2.5 rounded-lg border font-mono text-xs space-y-1 transition-colors ${
                callState === 'leaked'
                  ? 'border-rose-500 bg-rose-500/10 text-rose-900 dark:text-rose-200'
                  : callState === 'protected'
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span>salary:</span>
                <span className="font-bold">{displayedSalary}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>iban:</span>
                <span className="truncate">{displayedIban}</span>
              </div>
            </div>
          </div>

          <div className="hidden md:flex md:col-span-1 justify-center text-slate-400">
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </div>

          {/* Center: Drop Zone for Gateway */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              handlePlaceGateway();
            }}
            className={`md:col-span-3 rounded-xl border-2 border-dashed p-5 text-center transition-all min-h-[188px] flex flex-col items-center justify-center gap-3 ${
              gatewayPlaced
                ? 'border-solid border-sky-500 bg-sky-500/10'
                : dragging
                ? 'border-sky-400 bg-sky-500/15 scale-[1.01]'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40'
            }`}
          >
            {gatewayPlaced ? (
              <>
                <div className="w-11 h-11 rounded-xl bg-sky-500 text-slate-950 flex items-center justify-center">
                  <Shield className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-sm font-display font-bold text-sky-900 dark:text-sky-200">
                    MCP Security Gateway
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-1 mt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {lang === 'de' ? 'Aktiv · 10 Stationen Fail-Closed' : 'Active · 10 Stages Fail-Closed'}
                  </div>
                </div>
              </>
            ) : (
              <>
                <AlertTriangle className="w-6 h-6 text-amber-500" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'de'
                      ? 'Ungeschützte Direktverbindung'
                      : 'Unguarded Direct Connection'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'de'
                      ? 'Ziehe das Gateway von unten hierher'
                      : 'Drop the Gateway module here'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handlePlaceGateway}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                >
                  {lang === 'de' ? 'Gateway hier einsetzen' : 'Place Gateway Here'}
                </button>
              </>
            )}
          </div>

          <div className="hidden md:flex md:col-span-1 justify-center text-slate-400">
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </div>

          {/* Right: Acme Tool Servers */}
          <div className="md:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1525] p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-display font-bold mb-1">
              <Server className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span>{lang === 'de' ? 'Acme MCP-Server' : 'Acme MCP Servers'}</span>
            </div>
            {[
              { ns: 'hr', desc: 'read_salaries (confidential)' },
              { ns: 'crm', desc: 'search_leads, delete_contact' },
              { ns: 'docs', desc: 'read_page, search_docs' },
            ].map((srv) => (
              <div
                key={srv.ns}
                className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-mono"
              >
                <span className="font-semibold text-sky-700 dark:text-sky-400">{srv.ns}</span>
                <span className="text-slate-500 dark:text-slate-400 truncate ml-2">{srv.desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Draggable Gateway Tile */}
        {!gatewayPlaced && (
          <div className="flex justify-center pt-2">
            <div
              draggable
              onDragStart={() => setDragging(true)}
              onDragEnd={() => setDragging(false)}
              className="cursor-grab active:cursor-grabbing inline-flex items-center gap-3 px-5 py-3.5 rounded-xl border-2 border-sky-500 bg-sky-500/15 text-sky-950 dark:text-sky-100 shadow-sm hover:bg-sky-500/20 transition-colors"
            >
              <Shield className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <div className="text-left">
                <div className="text-sm font-display font-bold">MCP Security & Audit Gateway</div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {lang === 'de'
                    ? 'Ziehen und in der Mitte ablegen (Drag & Drop)'
                    : 'Drag and drop into the center slot'}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {lastResponse && (
        <PipelineView
          response={lastResponse}
          callTitle="tools/call → hr.read_salaries (Kit · Vertrieb)"
          lang={lang}
        />
      )}
    </div>
  );
};
