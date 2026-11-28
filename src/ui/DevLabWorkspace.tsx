import React, { useMemo, useRef, useState } from 'react';
import {
  Send,
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Code2,
  Copy,
  FileCode2,
  GitBranch,
  ShieldAlert,
  Sparkles,
  Eye,
} from 'lucide-react';
import {
  ERROR_ATLAS_CARDS,
  ErrorReactionId,
  MissionDefinition,
  MissionEvaluation,
  PLUG_IT_IN_CHALLENGES,
} from '../content/missions';
import { UI_TEXT, t } from '../content/i18n';
import { GatewaySimulator } from '../engine/gateway-sim';
import { GatewayHttpResponse, Language } from '../engine/types';
import {
  WorkerRunOutcome,
  createSimulatorFetchAdapter,
  runCodeInSandboxWorker,
} from '../engine/worker-runner';
import { PipelineView } from './PipelineView';
import { playAlert, playBlock, playClick, playPass, playVictory } from './sound';

interface DevLabWorkspaceProps {
  mission: MissionDefinition;
  simulator: GatewaySimulator;
  tokensByAlias: Record<string, string>;
  extra?: Record<string, unknown>;
  lang: Language;
  hintsUsed: number;
  sandboxConsoleMode?: boolean;
  onComplete?: (evaluation: MissionEvaluation) => void;
}

const REACTION_OPTIONS: { id: ErrorReactionId; label: Record<Language, string> }[] = [
  { id: 'fix_request', label: { de: 'Request / Argumente korrigieren', en: 'Fix request / arguments' } },
  { id: 'check_token', label: { de: 'Token prüfen / rotieren (kein Retry)', en: 'Check / rotate token (no retry)' } },
  { id: 'wait_60s', label: { de: 'Retry-After (60 s) abwarten', en: 'Wait for Retry-After (60 s)' } },
  { id: 're_initialize', label: { de: 'Session neu initialisieren (1×)', en: 'Re-initialize session (1×)' } },
  { id: 'never_retry', label: { de: 'Niemals wiederholen (abbrechen)', en: 'Never retry (abort)' } },
  { id: 'retry_backoff', label: { de: 'Mit Backoff & Cap wiederholen', en: 'Retry with capped backoff' } },
  { id: 'ask_again', label: { de: 'Nutzer informieren & erneut fragen', en: 'Inform user & ask again' } },
  { id: 'narrow_request', label: { de: 'Anfrage / Filter eingrenzen', en: 'Narrow request filters / limit' } },
  { id: 'contact_operator', label: { de: 'Betreiber / Admin kontaktieren', en: 'Contact gateway operator' } },
];

interface WorkflowDraftStep {
  id: string;
  type: 'tool' | 'approval' | 'ai' | 'note';
  title: string;
  toolName?: string;
  args?: Record<string, unknown>;
  prompt?: string;
  text?: string;
}

const WORKFLOW_STARTER_JSON = JSON.stringify(
  [
    {
      id: 'step_1',
      type: 'tool',
      title: 'Kunde im CRM suchen',
      toolName: 'crm.search_leads',
      args: { query: 'Meier' },
    },
    {
      id: 'step_2',
      type: 'approval',
      title: 'Fachliche Freigabe durch Mara',
    },
    {
      id: 'step_3',
      type: 'ai',
      title: 'Vertriebs-Zusammenfassung erstellen',
      prompt: 'Fasse das Suchergebnis für den Rückruf zusammen.',
    },
  ],
  null,
  2
);

const WORKFLOW_TEMPLATE_4_STEPS = JSON.stringify(
  [
    {
      id: 'step_1',
      type: 'tool',
      title: 'Kunde im CRM suchen',
      toolName: 'crm.search_leads',
      args: { query: 'Meier' },
    },
    {
      id: 'step_2',
      type: 'approval',
      title: 'Fachliche Freigabe durch Mara',
    },
    {
      id: 'step_3',
      type: 'ai',
      title: 'Vertriebs-Zusammenfassung erstellen',
      prompt: 'Fasse das Suchergebnis in 2 Sätzen zusammen.',
    },
    {
      id: 'step_4',
      type: 'note',
      title: 'Ergebnis im Audit-Protokoll ablegen',
      text: 'Kundenprofil geprüft und freigegeben.',
    },
  ],
  null,
  2
);

export const DevLabWorkspace: React.FC<DevLabWorkspaceProps> = ({
  mission,
  simulator,
  tokensByAlias,
  extra,
  lang,
  hintsUsed,
  sandboxConsoleMode = false,
  onComplete,
}) => {
  const defaultToken = tokensByAlias.kit ?? '';
  const initialSessionId = typeof extra?.sessionId === 'string' ? extra.sessionId : '';

  // =========================================================================
  // Mode 1: Request Console (DL-01, DL-02, Sandbox)
  // =========================================================================
  const [httpMethod, setHttpMethod] = useState<'POST' | 'GET'>('POST');
  const [contentType, setContentType] = useState('application/json');
  const [authHeader, setAuthHeader] = useState(defaultToken ? `Bearer ${defaultToken}` : '');
  const [sessionHeader, setSessionHeader] = useState(initialSessionId);
  const [protocolHeader, setProtocolHeader] = useState('2025-11-25');
  const [bodyText, setBodyText] = useState(
    mission.id === 'dev-2-call-response'
      ? JSON.stringify(
          {
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: {
              name: 'crm.search_leads',
              arguments: { query: 'Meier', tenant_id: 'anything' },
            },
          },
          null,
          2
        )
      : JSON.stringify(
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2025-11-25' },
          },
          null,
          2
        )
  );
  const [lastConsoleResponse, setLastConsoleResponse] = useState<GatewayHttpResponse | null>(null);
  const [consoleHistory, setConsoleHistory] = useState<
    { id: number; methodLabel: string; status: number; sessionId?: string }[]
  >([]);
  const consoleProgressRef = useRef({
    didInit: false,
    didNotif: false,
    didList: false,
    sawSafeArgs: false,
    sawSchemaErr: false,
  });
  const [consoleFlags, setConsoleFlags] = useState({ ...consoleProgressRef.current });

  const sendConsoleRequest = async () => {
    playClick();
    const headers: Record<string, string> = {};
    if (contentType.trim()) headers['Content-Type'] = contentType.trim();
    if (authHeader.trim()) headers['Authorization'] = authHeader.trim();
    if (sessionHeader.trim()) headers['Mcp-Session-Id'] = sessionHeader.trim();
    if (protocolHeader.trim()) headers['MCP-Protocol-Version'] = protocolHeader.trim();

    const res = await simulator.handleRequest({
      method: httpMethod,
      headers,
      rawBody: bodyText,
    });
    setLastConsoleResponse(res);

    let parsedMethod: string = httpMethod;
    try {
      const parsed = JSON.parse(bodyText);
      if (parsed && typeof parsed.method === 'string') parsedMethod = parsed.method;
    } catch {
      parsedMethod = 'invalid-json';
    }

    const returnedSid = res.headers['Mcp-Session-Id'];
    setConsoleHistory((prev) => [
      { id: prev.length + 1, methodLabel: parsedMethod, status: res.status, sessionId: returnedSid },
      ...prev.slice(0, 9),
    ]);

    if (res.status >= 200 && res.status < 300) {
      playPass();
    } else {
      playBlock();
    }

    const bodyErr =
      res.body && typeof res.body === 'object' && 'error' in (res.body as Record<string, unknown>)
        ? (res.body as { error?: { code?: number; message?: string } }).error
        : undefined;
    const safeArgsStage = res.trace.find((st) => st.stage === 'safeargs_schema');
    const sawSafeArgsOverride =
      Boolean(safeArgsStage?.metadata?.safeargs_override) ||
      Boolean(res.auditEvent?.metadata?.safeargs_override);

    const nextFlags = { ...consoleProgressRef.current };
    if (parsedMethod === 'initialize' && res.status === 200 && returnedSid) {
      nextFlags.didInit = true;
    }
    if (parsedMethod === 'notifications/initialized' && res.status === 202) {
      nextFlags.didNotif = true;
    }
    if (parsedMethod === 'tools/list' && res.status === 200) {
      nextFlags.didList = true;
    }
    if (sawSafeArgsOverride) {
      nextFlags.sawSafeArgs = true;
    }
    if (res.status === 400 && bodyErr?.code === -32602) {
      nextFlags.sawSchemaErr = true;
    }
    consoleProgressRef.current = nextFlags;
    setConsoleFlags(nextFlags);
  };

  const verifyConsoleMission = async () => {
    if (!mission.evaluate || !onComplete) return;
    const evaluation = await mission.evaluate({
      state: simulator.state,
      tokensByAlias,
      callResults: [],
      hintsUsed,
      uiAnswers: { ...consoleProgressRef.current },
    });
    if (evaluation.passed) playVictory();
    else playBlock();
    onComplete(evaluation);
  };

  // =========================================================================
  // Mode 2: Error Atlas (DL-03)
  // =========================================================================
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [atlasMistakes, setAtlasMistakes] = useState(0);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [atlasFeedback, setAtlasFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const activeCard = ERROR_ATLAS_CARDS[activeCardIdx] ?? ERROR_ATLAS_CARDS[0];

  const handleAtlasPick = async (reaction: ErrorReactionId) => {
    if (matchedIds.includes(activeCard.id)) return;
    if (reaction === activeCard.correctReaction) {
      playPass();
      const nextMatched = [...matchedIds, activeCard.id];
      setMatchedIds(nextMatched);
      setAtlasFeedback({
        ok: true,
        message:
          lang === 'de'
            ? `Korrekt! HTTP ${activeCard.http} / ${activeCard.rpcCode} richtig zugeordnet.`
            : `Correct! Matched HTTP ${activeCard.http} / ${activeCard.rpcCode}.`,
      });
      const nextUnmatchedIdx = ERROR_ATLAS_CARDS.findIndex((c) => !nextMatched.includes(c.id));
      if (nextUnmatchedIdx !== -1) {
        setActiveCardIdx(nextUnmatchedIdx);
      } else if (mission.evaluate && onComplete) {
        const evaluation = await mission.evaluate({
          state: simulator.state,
          tokensByAlias,
          callResults: [],
          hintsUsed,
          uiAnswers: { matchedCount: nextMatched.length, mistakes: atlasMistakes },
        });
        playVictory();
        onComplete(evaluation);
      }
    } else {
      playBlock();
      setAtlasMistakes((m) => m + 1);
      setAtlasFeedback({
        ok: false,
        message: activeCard.wrongExplanation[lang],
      });
    }
  };

  // =========================================================================
  // Mode 3: Sandboxed Web Worker Code Editor (DL-04, DL-05, DL-07)
  // =========================================================================
  const [code, setCode] = useState(mission.starterCode ?? '');
  const [workerRunning, setWorkerRunning] = useState(false);
  const [workerOutcome, setWorkerOutcome] = useState<WorkerRunOutcome | null>(null);
  const [hasPassedWorker, setHasPassedWorker] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [loopDemoResponse, setLoopDemoResponse] = useState<GatewayHttpResponse | null>(null);

  const codeLineCount = useMemo(() => Math.max(code.split('\n').length, 12), [code]);

  const runLoopGuardDemo = async () => {
    playClick();
    const freshSetup = await mission.setup();
    const sim = new GatewaySimulator(freshSetup.state);
    const tok = freshSetup.tokensByAlias.kit;
    const init = await sim.handleRequest({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
    });
    const sid = init.headers['Mcp-Session-Id'];
    let last: GatewayHttpResponse | null = null;
    for (let i = 1; i <= 11; i++) {
      last = await sim.handleRequest({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tok}`,
          'Mcp-Session-Id': sid,
        },
        body: {
          jsonrpc: '2.0',
          id: i + 1,
          method: 'tools/call',
          params: { name: 'crm.delete_contact', arguments: { contact_id: 'c_99' } },
        },
      });
    }
    setLoopDemoResponse(last);
    playAlert();
  };

  const runWorkerTests = async () => {
    playClick();
    setWorkerRunning(true);
    setWorkerOutcome(null);

    try {
      const freshSetup = await mission.setup();
      const sim = new GatewaySimulator(freshSetup.state);
      const token = freshSetup.tokensByAlias.kit;
      const url = 'https://gw.acme-gmbh.example/api/public/mcp-gateway';

      let outcome: WorkerRunOutcome;

      if (mission.id === 'dev-4-write-client') {
        let initCalls = 0;
        let injected404 = false;
        let injected429 = false;
        let injected503Count = 0;
        let count401 = 0;
        let count403 = 0;

        const fetchHandler = createSimulatorFetchAdapter(
          (req) => sim.handleRequest(req),
          {
            onRequest: async (req): Promise<GatewayHttpResponse | null> => {
              let parsed: { method?: string; params?: { name?: string; arguments?: Record<string, unknown> } } = {};
              try {
                parsed = JSON.parse(req.rawBody ?? '{}');
              } catch {
                parsed = {};
              }
              if (parsed.method === 'initialize') {
                initCalls += 1;
                return null;
              }
              const q = String(parsed.params?.arguments?.query ?? '');
              if (q === '__trigger_404' && !injected404) {
                injected404 = true;
                return {
                  status: 404,
                  headers: { 'Content-Type': 'application/json' },
                  body: {
                    jsonrpc: '2.0',
                    id: 1,
                    error: { code: -32000, message: 'Session nicht gefunden oder abgelaufen.' },
                  },
                  trace: [],
                };
              }
              if (q === '__trigger_429' && !injected429) {
                injected429 = true;
                return {
                  status: 429,
                  headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
                  body: {
                    jsonrpc: '2.0',
                    id: 1,
                    error: { code: -32002, message: 'Maximal 60 Aufrufe pro Minute sind erlaubt.' },
                  },
                  trace: [],
                };
              }
              if (q === '__trigger_503' && injected503Count < 2) {
                injected503Count += 1;
                return {
                  status: 503,
                  headers: { 'Content-Type': 'application/json' },
                  body: {
                    jsonrpc: '2.0',
                    id: 1,
                    error: { code: -32603, message: 'Upstream-Server nicht erreichbar.' },
                  },
                  trace: [],
                };
              }
              if (q === '__trigger_401') {
                count401 += 1;
                return {
                  status: 401,
                  headers: { 'Content-Type': 'application/json' },
                  body: {
                    jsonrpc: '2.0',
                    id: 1,
                    error: { code: -32001, message: 'API-Token wurde widerrufen.' },
                  },
                  trace: [],
                };
              }
              if (parsed.params?.name === 'crm.delete_contact') {
                count403 += 1;
                return null; // let simulator return real 403
              }
              return null;
            },
          }
        );

        const harness = `
          assert(typeof createGatewayClient === 'function', 'createGatewayClient function must be defined');
          const client = createGatewayClient({ url: ${JSON.stringify(url)}, token: ${JSON.stringify(token)} });

          await runTest('1. Session reuse across listTools() & callTool()', async () => {
            const list = await client.listTools();
            assert(list && Array.isArray(list.tools) && list.tools.length > 0, 'listTools() should return tools array');
            const res = await client.callTool('crm.search_leads', { query: 'Meier' });
            assert(res && res.content, 'callTool() should return result content');
          });

          await runTest('2. HTTP 404 triggers re-initialize once and succeeds', async () => {
            const res = await client.callTool('crm.search_leads', { query: '__trigger_404' });
            assert(res && res.content, 'Expected call to succeed after single re-initialize');
          });

          await runTest('3. HTTP 429 honors Retry-After and retries once', async () => {
            const res = await client.callTool('crm.search_leads', { query: '__trigger_429' });
            assert(res && res.content, 'Expected call to succeed after waiting for Retry-After');
          });

          await runTest('4. HTTP 503 (-32603) retries with backoff and succeeds', async () => {
            const res = await client.callTool('crm.search_leads', { query: '__trigger_503' });
            assert(res && res.content, 'Expected call to recover from transient 503/-32603');
          });

          await runTest('5. HTTP 401 and 403 throw immediately without retry', async () => {
            let threw401 = false;
            try { await client.callTool('crm.search_leads', { query: '__trigger_401' }); } catch (e) { threw401 = true; }
            assert(threw401, '401 must throw');
            let threw403 = false;
            try { await client.callTool('crm.delete_contact', { contact_id: 'c_1' }); } catch (e) { threw403 = true; }
            assert(threw403, '403 must throw');
          });
        `;

        outcome = await runCodeInSandboxWorker({
          playerCode: code,
          testHarnessCode: harness,
          fetchHandler,
        });

        // Append host-verified invariants (exact init count, zero 401/403 retry, zero token leak)
        const tokenLeaked = outcome.logs.some((l) => l.message.includes(token));
        const initCountOk = initCalls === 2; // 1 initial + 1 re-init on 404
        const noRetry401403 = count401 === 1 && count403 === 1;
        outcome.tests.push({
          name: '6. Exact session count, zero 401/403 retries & zero token in logs',
          passed: initCountOk && noRetry401403 && !tokenLeaked,
          detail: !initCountOk
            ? `Expected 2 initialize calls (1 initial + 1 on 404), got ${initCalls}`
            : !noRetry401403
            ? `401 calls=${count401} (want 1), 403 calls=${count403} (want 1)`
            : tokenLeaked
            ? 'Raw API token appeared in console output!'
            : 'OK',
        });

        const allPassed = outcome.ok && outcome.tests.length === 6 && outcome.tests.every((tItem) => tItem.passed);
        setWorkerOutcome(outcome);
        if (allPassed) {
          setHasPassedWorker(true);
          if (mission.evaluate && onComplete) {
            const evaluation = await mission.evaluate({
              state: sim.state,
              tokensByAlias: freshSetup.tokensByAlias,
              callResults: [],
              hintsUsed,
              uiAnswers: { workerAllPassed: true, tokenLeakedInLogs: tokenLeaked },
            });
            playVictory();
            onComplete(evaluation);
          }
        } else {
          playBlock();
        }
      } else if (mission.id === 'dev-5-runaway-agent') {
        const init = await sim.handleRequest({
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
        });
        const sid = init.headers['Mcp-Session-Id'];
        let totalToolCalls = 0;
        let hitLoopGuard = false;

        const fetchHandler = createSimulatorFetchAdapter(async (req) => {
          totalToolCalls += 1;
          const res = await sim.handleRequest(req);
          if (res.errorDe?.includes('Loop-Schutz')) {
            hitLoopGuard = true;
          }
          return res;
        });

        const harness = `
          assert(typeof runSalesAgent === 'function', 'runSalesAgent function must be defined');
          let seq = 10;
          async function callTool(name, args) {
            const res = await fetch(${JSON.stringify(url)}, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + ${JSON.stringify(token)},
                'Mcp-Session-Id': ${JSON.stringify(sid)},
              },
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: seq++,
                method: 'tools/call',
                params: { name, arguments: args },
              }),
            });
            const body = await res.json();
            return { ok: res.ok, status: res.status, body };
          }
          await runTest('1. Agent stops immediately on first failed tool call', async () => {
            const results = await runSalesAgent(callTool);
            assert(Array.isArray(results) && results.length === 1, 'Expected exactly 1 call before stopping, got ' + (results ? results.length : 0));
          });
        `;

        outcome = await runCodeInSandboxWorker({
          playerCode: code,
          testHarnessCode: harness,
          fetchHandler,
        });

        outcome.tests.push({
          name: '2. Gateway Loop Guard never triggered (total calls === 1)',
          passed: totalToolCalls === 1 && !hitLoopGuard,
          detail: hitLoopGuard
            ? `Loop guard fired after ${totalToolCalls} consecutive identical calls!`
            : totalToolCalls !== 1
            ? `Expected 1 total gateway call, observed ${totalToolCalls}`
            : 'OK',
        });

        const allPassed = outcome.ok && outcome.tests.every((x) => x.passed);
        setWorkerOutcome(outcome);
        if (allPassed) {
          setHasPassedWorker(true);
          if (mission.evaluate && onComplete) {
            const evaluation = await mission.evaluate({
              state: sim.state,
              tokensByAlias: freshSetup.tokensByAlias,
              callResults: [],
              hintsUsed,
              uiAnswers: { workerAllPassed: true },
            });
            playVictory();
            onComplete(evaluation);
          }
        } else {
          playBlock();
        }
      } else if (mission.id === 'dev-7-waiting-human') {
        const init = await sim.handleRequest({
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
        });
        const sid = init.headers['Mcp-Session-Id'];

        const fetchHandler = createSimulatorFetchAdapter(async (req) => {
          let parsed: { params?: { arguments?: { opportunity_id?: string } } } = {};
          try {
            parsed = JSON.parse(req.rawBody ?? '{}');
          } catch {
            parsed = {};
          }
          const oppId = parsed.params?.arguments?.opportunity_id ?? '';
          return sim.handleRequest({
            ...req,
            approvalTimeoutMs: 120,
            requestedByActor: 'Kit',
            onApprovalCreated: (apr) => {
              if (oppId === 'opp_approve') {
                setTimeout(() => sim.decideApproval(apr.id, 'approved', { name: 'Mara', role: 'admin' }), 25);
              } else if (oppId === 'opp_reject') {
                setTimeout(() => sim.decideApproval(apr.id, 'rejected', { name: 'Mara', role: 'admin' }), 25);
              }
              // opp_timeout: intentionally undecided -> 408
            },
          });
        });

        const harness = `
          assert(typeof callWithApproval === 'function', 'callWithApproval function must be defined');

          await runTest('1. Approved (200) emits waiting_for_approval & returns approved', async () => {
            const statuses = [];
            const res = await callWithApproval({
              url: ${JSON.stringify(url)},
              token: ${JSON.stringify(token)},
              sessionId: ${JSON.stringify(sid)},
              name: 'crm.update_opportunity',
              args: { opportunity_id: 'opp_approve', amount: 15000 },
              onStatus: (s) => statuses.push(s),
            });
            assert(statuses.includes('waiting_for_approval'), 'Must call onStatus("waiting_for_approval")');
            assert(res && res.outcome === 'approved' && res.result, 'Expected { outcome: "approved", result }');
          });

          await runTest('2. Timeout (408) returns { outcome: "timeout" }', async () => {
            const statuses = [];
            const res = await callWithApproval({
              url: ${JSON.stringify(url)},
              token: ${JSON.stringify(token)},
              sessionId: ${JSON.stringify(sid)},
              name: 'crm.update_opportunity',
              args: { opportunity_id: 'opp_timeout', amount: 15000 },
              onStatus: (s) => statuses.push(s),
            });
            assert(statuses.includes('waiting_for_approval'), 'Must emit waiting_for_approval');
            assert(res && res.outcome === 'timeout', 'Expected { outcome: "timeout" } on HTTP 408');
          });

          await runTest('3. Rejected (403) returns { outcome: "rejected" }', async () => {
            const statuses = [];
            const res = await callWithApproval({
              url: ${JSON.stringify(url)},
              token: ${JSON.stringify(token)},
              sessionId: ${JSON.stringify(sid)},
              name: 'crm.update_opportunity',
              args: { opportunity_id: 'opp_reject', amount: 15000 },
              onStatus: (s) => statuses.push(s),
            });
            assert(statuses.includes('waiting_for_approval'), 'Must emit waiting_for_approval');
            assert(res && res.outcome === 'rejected', 'Expected { outcome: "rejected" } on HTTP 403');
          });
        `;

        outcome = await runCodeInSandboxWorker({
          playerCode: code,
          testHarnessCode: harness,
          fetchHandler,
        });

        const allPassed = outcome.ok && outcome.tests.length === 3 && outcome.tests.every((x) => x.passed);
        setWorkerOutcome(outcome);
        if (allPassed) {
          setHasPassedWorker(true);
          if (mission.evaluate && onComplete) {
            const evaluation = await mission.evaluate({
              state: sim.state,
              tokensByAlias: freshSetup.tokensByAlias,
              callResults: [],
              hintsUsed,
              uiAnswers: { workerAllPassed: true },
            });
            playVictory();
            onComplete(evaluation);
          }
        } else {
          playBlock();
        }
      }
    } finally {
      setWorkerRunning(false);
    }
  };

  // =========================================================================
  // Mode 4: Plug It In (DL-06)
  // =========================================================================
  const [plugPicks, setPlugPicks] = useState<Record<string, string>>({});

  const verifyPlugItIn = async () => {
    if (!mission.evaluate || !onComplete) return;
    const evaluation = await mission.evaluate({
      state: simulator.state,
      tokensByAlias,
      callResults: [],
      hintsUsed,
      uiAnswers: { plugPicks },
    });
    if (evaluation.passed) playVictory();
    else playBlock();
    onComplete(evaluation);
  };

  // =========================================================================
  // Mode 5: Workflow Builder (DL-08)
  // =========================================================================
  const [wfJson, setWfJson] = useState(WORKFLOW_STARTER_JSON);
  const [wfReviewed, setWfReviewed] = useState(false);
  const [wfError, setWfError] = useState<string | null>(null);
  const [wfSessionId, setWfSessionId] = useState<string | null>(null);
  const [wfCurrentIdx, setWfCurrentIdx] = useState(0);
  const [wfStepLogs, setWfStepLogs] = useState<
    { stepId: string; type: string; status: 'ok' | 'error'; detail: string }[]
  >([]);
  const [wfLastResponse, setWfLastResponse] = useState<GatewayHttpResponse | null>(null);

  const parsedWorkflow = useMemo<{ steps: WorkflowDraftStep[] | null; err: string | null }>(() => {
    try {
      const parsed = JSON.parse(wfJson);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return { steps: null, err: lang === 'de' ? 'Workflow muss ein nicht-leeres JSON-Array sein.' : 'Workflow must be a non-empty JSON array.' };
      }
      const validTypes = new Set(['tool', 'approval', 'ai', 'note']);
      for (const s of parsed) {
        if (!s || typeof s !== 'object' || !validTypes.has(s.type) || typeof s.title !== 'string') {
          return {
            steps: null,
            err:
              lang === 'de'
                ? 'Jeder Schritt braucht "type" (tool|approval|ai|note) und "title".'
                : 'Every step needs "type" (tool|approval|ai|note) and "title".',
          };
        }
      }
      return { steps: parsed as WorkflowDraftStep[], err: null };
    } catch {
      return { steps: null, err: lang === 'de' ? 'Ungültiges JSON-Format.' : 'Invalid JSON syntax.' };
    }
  }, [wfJson, lang]);

  const workflowHasAllTypes = useMemo(() => {
    if (!parsedWorkflow.steps) return false;
    const types = new Set(parsedWorkflow.steps.map((s) => s.type));
    return types.has('tool') && types.has('approval') && types.has('ai') && types.has('note');
  }, [parsedWorkflow.steps]);

  const handleMarkReviewed = () => {
    playClick();
    if (!parsedWorkflow.steps) {
      setWfError(parsedWorkflow.err);
      playBlock();
      return;
    }
    setWfError(null);
    setWfReviewed(true);
    setWfCurrentIdx(0);
    setWfStepLogs([]);
    setWfLastResponse(null);
    playPass();
  };

  const handleExecuteNextWorkflowStep = async () => {
    playClick();
    if (!parsedWorkflow.steps) {
      setWfError(parsedWorkflow.err);
      playBlock();
      return;
    }
    if (!wfReviewed) {
      setWfError(
        lang === 'de'
          ? 'Gateway blockiert Start: Workflow muss zuerst geprüft (reviewed = true) sein!'
          : 'Gateway blocked start: workflow must be marked reviewed = true before execution!'
      );
      playBlock();
      return;
    }
    if (wfCurrentIdx >= parsedWorkflow.steps.length) return;
    setWfError(null);

    const step = parsedWorkflow.steps[wfCurrentIdx];
    let sid = wfSessionId;
    if (!sid && step.type === 'tool') {
      const init = await simulator.handleRequest({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${defaultToken}` },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
      });
      sid = init.headers['Mcp-Session-Id'];
      setWfSessionId(sid);
    }

    if (step.type === 'tool') {
      const res = await simulator.handleRequest({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${defaultToken}`,
          'Mcp-Session-Id': sid ?? '',
        },
        body: {
          jsonrpc: '2.0',
          id: wfCurrentIdx + 10,
          method: 'tools/call',
          params: {
            name: step.toolName || 'crm.search_leads',
            arguments: step.args ?? { query: 'Meier' },
          },
        },
      });
      setWfLastResponse(res);
      const ok = res.status === 200;
      if (ok) playPass();
      else playBlock();
      setWfStepLogs((prev) => [
        ...prev,
        {
          stepId: step.id || `s_${wfCurrentIdx + 1}`,
          type: 'tool',
          status: ok ? 'ok' : 'error',
          detail: ok
            ? `${step.toolName || 'crm.search_leads'} → HTTP 200 OK`
            : `HTTP ${res.status}: ${res.errorDe ?? 'Error'}`,
        },
      ]);
      if (!ok) return; // No automatic retry!
    } else if (step.type === 'approval') {
      playPass();
      setWfStepLogs((prev) => [
        ...prev,
        {
          stepId: step.id || `s_${wfCurrentIdx + 1}`,
          type: 'approval',
          status: 'ok',
          detail:
            lang === 'de'
              ? `Freigegeben durch Mara (admin): ${step.title}`
              : `Approved by Mara (admin): ${step.title}`,
        },
      ]);
    } else if (step.type === 'ai') {
      playPass();
      setWfStepLogs((prev) => [
        ...prev,
        {
          stepId: step.id || `s_${wfCurrentIdx + 1}`,
          type: 'ai',
          status: 'ok',
          detail:
            lang === 'de'
              ? `AI-Synthese abgeschlossen: „Lead Meier GmbH qualifiziert (Kontext geschützt).“`
              : `AI synthesis complete: "Lead Meier GmbH qualified (context protected)."`,
        },
      ]);
    } else if (step.type === 'note') {
      playPass();
      setWfStepLogs((prev) => [
        ...prev,
        {
          stepId: step.id || `s_${wfCurrentIdx + 1}`,
          type: 'note',
          status: 'ok',
          detail: step.text || step.title,
        },
      ]);
    }

    const nextIdx = wfCurrentIdx + 1;
    setWfCurrentIdx(nextIdx);

    if (nextIdx >= parsedWorkflow.steps.length && mission.evaluate && onComplete) {
      const evaluation = await mission.evaluate({
        state: simulator.state,
        tokensByAlias,
        callResults: [],
        hintsUsed,
        uiAnswers: {
          workflowHasAllTypes,
          workflowReviewed: wfReviewed,
          workflowCompleted: true,
        },
      });
      if (evaluation.passed) playVictory();
      else playBlock();
      onComplete(evaluation);
    }
  };

  // =========================================================================
  // Render helpers
  // =========================================================================
  const mobileNote = (
    <div className="md:hidden rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
      {t(UI_TEXT.desktopNote, lang)}
    </div>
  );

  // --- REQUEST CONSOLE ---
  if (mission.taskMode === 'dev_request_console' || sandboxConsoleMode) {
    return (
      <div className="space-y-5">
        {mobileNote}

        {/* Mission Checklist Bar */}
        {!sandboxConsoleMode && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              {mission.id === 'dev-1-handshake' ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {consoleFlags.didInit ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    )}
                    1. initialize (200)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {consoleFlags.didNotif ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    )}
                    2. notifications/initialized (202)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {consoleFlags.didList ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    )}
                    3. tools/list (200)
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {consoleFlags.sawSafeArgs ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    )}
                    1. SafeArgs tenant_id override
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    {consoleFlags.sawSchemaErr ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-400" />
                    )}
                    2. Schema violation (400 / -32602)
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={verifyConsoleMission}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {t(UI_TEXT.verifyMission, lang)}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Request Builder */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  aria-label="HTTP Method"
                  value={httpMethod}
                  onChange={(e) => setHttpMethod(e.target.value as 'POST' | 'GET')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs font-semibold text-sky-700 dark:text-sky-400"
                >
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                </select>
                <span className="font-mono text-xs text-slate-700 dark:text-slate-200">
                  /api/public/mcp-gateway
                </span>
              </div>
              <button
                type="button"
                onClick={sendConsoleRequest}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {lang === 'de' ? 'Request senden' : 'Send Request'}
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHttpMethod('POST');
                  setSessionHeader('');
                  setBodyText(
                    JSON.stringify(
                      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
                      null,
                      2
                    )
                  );
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono hover:border-sky-500"
              >
                initialize
              </button>
              <button
                type="button"
                onClick={() => {
                  setHttpMethod('POST');
                  setBodyText(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }, null, 2));
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono hover:border-sky-500"
              >
                notifications/initialized
              </button>
              <button
                type="button"
                onClick={() => {
                  setHttpMethod('POST');
                  setBodyText(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, null, 2));
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono hover:border-sky-500"
              >
                tools/list
              </button>
              <button
                type="button"
                onClick={() => {
                  setHttpMethod('POST');
                  setBodyText(
                    JSON.stringify(
                      {
                        jsonrpc: '2.0',
                        id: 3,
                        method: 'tools/call',
                        params: {
                          name: 'crm.search_leads',
                          arguments: { query: 'Meier', tenant_id: 'anything' },
                        },
                      },
                      null,
                      2
                    )
                  );
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono hover:border-sky-500"
              >
                tools/call (SafeArgs)
              </button>
              <button
                type="button"
                onClick={() => {
                  setHttpMethod('POST');
                  setBodyText(
                    JSON.stringify(
                      {
                        jsonrpc: '2.0',
                        id: 4,
                        method: 'tools/call',
                        params: {
                          name: 'crm.search_leads',
                          arguments: { limit: 'ten' },
                        },
                      },
                      null,
                      2
                    )
                  );
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono hover:border-sky-500"
              >
                tools/call (Schema Error)
              </button>
            </div>

            {/* Headers */}
            <div className="space-y-2.5">
              <div className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                HTTP Headers
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-mono text-slate-600 dark:text-slate-400">Content-Type</span>
                  <input
                    type="text"
                    value={contentType}
                    onChange={(e) => setContentType(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-mono text-slate-600 dark:text-slate-400">MCP-Protocol-Version</span>
                  <input
                    type="text"
                    value={protocolHeader}
                    onChange={(e) => setProtocolHeader(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="font-mono text-slate-600 dark:text-slate-400">Authorization</span>
                <input
                  type="text"
                  value={authHeader}
                  onChange={(e) => setAuthHeader(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  Mcp-Session-Id ({lang === 'de' ? 'leer lassen bei initialize!' : 'leave empty for initialize!'})
                </span>
                <input
                  type="text"
                  value={sessionHeader}
                  onChange={(e) => setSessionHeader(e.target.value)}
                  placeholder="UUID"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs"
                />
              </label>
            </div>

            {/* JSON Body */}
            <label className="block space-y-1 text-xs">
              <span className="font-mono text-slate-600 dark:text-slate-400">JSON-RPC 2.0 Body</span>
              <textarea
                rows={9}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                spellCheck={false}
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1220] font-mono text-xs leading-relaxed"
              />
            </label>
          </div>

          {/* Response Viewer */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'de' ? 'Gateway-Antwort' : 'Gateway Response'}
              </h3>
              {lastConsoleResponse && (
                <span
                  className={`font-mono text-xs font-bold ${
                    lastConsoleResponse.status < 300
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  HTTP {lastConsoleResponse.status}
                  {lastConsoleResponse.auditEvent?.jsonRpcCode
                    ? ` · JSON-RPC ${lastConsoleResponse.auditEvent.jsonRpcCode}`
                    : ''}
                </span>
              )}
            </div>

            {lastConsoleResponse ? (
              <div className="space-y-3">
                {/* Response Headers */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220] p-3 space-y-1.5 text-xs font-mono">
                  <div className="text-[11px] text-slate-500">Response Headers</div>
                  {Object.entries(lastConsoleResponse.headers).map(([k, v]) => (
                    <div key={k} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">
                        {k}: <strong className="text-sky-700 dark:text-sky-400">{v}</strong>
                      </span>
                      {k === 'Mcp-Session-Id' && (
                        <button
                          type="button"
                          onClick={() => {
                            playClick();
                            setSessionHeader(v);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-sans font-semibold text-[11px]"
                        >
                          <Copy className="w-3 h-3" />
                          {lang === 'de' ? 'Session-ID übernehmen' : 'Use returned Session-Id'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Response Body */}
                <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-72 leading-relaxed">
                  {lastConsoleResponse.body === null
                    ? '(202 Accepted — empty body)'
                    : JSON.stringify(lastConsoleResponse.body, null, 2)}
                </pre>

                {consoleHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-slate-500">
                      {lang === 'de' ? 'Letzte Requests' : 'Recent Requests'}
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                      {consoleHistory.map((h) => (
                        <span
                          key={h.id}
                          className="text-slate-600 dark:text-slate-400"
                        >
                          #{h.id} {h.methodLabel} →{' '}
                          <strong className={h.status < 300 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {h.status}
                          </strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'de'
                  ? 'Sende einen JSON-RPC-Request links, um Status, Header und Pipeline live zu sehen.'
                  : 'Send a JSON-RPC request on the left to inspect HTTP status, headers, and the pipeline live.'}
              </div>
            )}
          </div>
        </div>

        <PipelineView response={lastConsoleResponse} lang={lang} />
      </div>
    );
  }

  // --- ERROR ATLAS (DL-03) ---
  if (mission.taskMode === 'dev_error_atlas') {
    return (
      <div className="space-y-5">
        {mobileNote}

        {/* Deck progress bar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span>
              {lang === 'de' ? 'Zugeordnet' : 'Matched'}:{' '}
              <strong className="text-sky-600 dark:text-sky-400 tabular-nums">
                {matchedIds.length}/{ERROR_ATLAS_CARDS.length}
              </strong>
            </span>
            <span>
              {lang === 'de' ? 'Fehlversuche' : 'Mistakes'}:{' '}
              <strong className={atlasMistakes <= 2 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {atlasMistakes}
              </strong>
            </span>
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
            {ERROR_ATLAS_CARDS.map((c, idx) => {
              const done = matchedIds.includes(c.id);
              const isCurrent = idx === activeCardIdx;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setActiveCardIdx(idx);
                    setAtlasFeedback(null);
                  }}
                  className={`py-1.5 rounded text-xs font-mono border transition-colors ${
                    done
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : isCurrent
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {c.http}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Error Card + Reactions */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-xl border border-rose-500/30 bg-white dark:bg-[#111B2E] p-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                HTTP {activeCard.http} · JSON-RPC {activeCard.rpcCode}
              </span>
              <span className="text-slate-500">
                #{activeCardIdx + 1}/{ERROR_ATLAS_CARDS.length}
              </span>
            </div>

            {activeCard.extraHeader && (
              <div className="px-3 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 font-mono text-xs text-amber-800 dark:text-amber-300">
                Header: {activeCard.extraHeader}
              </div>
            )}

            <div className="p-4 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs space-y-2">
              <div>{`{ "jsonrpc": "2.0", "error": {`}</div>
              <div className="pl-3 text-rose-400">{`"code": ${activeCard.rpcCode},`}</div>
              <div className="pl-3 text-amber-300">{`"message": "${activeCard.messageDe}"`}</div>
              <div>{`} }`}</div>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-400">
              <strong>EN:</strong> {activeCard.messageEn}
            </div>

            {atlasFeedback && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                  atlasFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                }`}
              >
                {atlasFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                )}
                <span>{atlasFeedback.message}</span>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'de' ? 'Wie muss dein Client reagieren?' : 'How should your client react?'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REACTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={matchedIds.includes(activeCard.id)}
                  onClick={() => handleAtlasPick(opt.id)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-sky-500 hover:bg-sky-500/5 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50"
                >
                  {opt.label[lang]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- CODE WORKER EDITOR (DL-04, DL-05, DL-07) ---
  if (mission.taskMode === 'dev_code_worker') {
    return (
      <div className="space-y-5">
        {mobileNote}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Code Editor */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-700 dark:text-slate-200">
                <Code2 className="w-4 h-4 text-sky-500" />
                <span>client.ts</span>
                <span className="text-slate-400">· Web Worker Sandbox</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {mission.id === 'dev-5-runaway-agent' && (
                  <button
                    type="button"
                    onClick={runLoopGuardDemo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-medium hover:bg-amber-500/10"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {lang === 'de' ? 'Loop-Schutz #11 testen' : 'Watch Loop Guard (#11)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setCode(mission.starterCode ?? '');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:border-sky-500"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {lang === 'de' ? 'Zurücksetzen' : 'Reset'}
                </button>
                {mission.referenceCode && hasPassedWorker && (
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      setShowReference((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {lang === 'de' ? 'Referenzlösung' : 'Reference Solution'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={workerRunning}
                  onClick={runWorkerTests}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {workerRunning
                    ? lang === 'de'
                      ? 'Läuft…'
                      : 'Running…'
                    : lang === 'de'
                    ? 'Tests im Worker ausführen'
                    : 'Run Tests in Worker'}
                </button>
              </div>
            </div>

            <div className="flex bg-[#0B1220] text-slate-100 font-mono text-xs overflow-x-auto">
              <div
                aria-hidden="true"
                className="py-3 px-3 text-right select-none text-slate-500 border-r border-slate-800 leading-5 shrink-0"
              >
                {Array.from({ length: codeLineCount }).map((_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <textarea
                aria-label="Client code editor"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const next = code.substring(0, start) + '  ' + code.substring(end);
                    setCode(next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 2;
                    });
                  }
                }}
                rows={Math.max(codeLineCount, 20)}
                spellCheck={false}
                className="flex-1 p-3 bg-transparent text-slate-100 leading-5 focus:outline-none resize-y min-h-[380px]"
              />
            </div>

            {showReference && mission.referenceCode && (
              <div className="border-t border-slate-800 bg-slate-950 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono text-emerald-400">
                  <span>{lang === 'de' ? 'Referenzlösung' : 'Reference Solution'}</span>
                  <button
                    type="button"
                    onClick={() => setCode(mission.referenceCode ?? '')}
                    className="underline"
                  >
                    {lang === 'de' ? 'In Editor übernehmen' : 'Copy into editor'}
                  </button>
                </div>
                <pre className="text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed">
                  {mission.referenceCode}
                </pre>
              </div>
            )}
          </div>

          {/* Test Results & Console Logs */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'de' ? 'Simulator-Testsuite (Web Worker)' : 'Simulator Test Suite (Web Worker)'}
              </h3>

              {!workerOutcome ? (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {lang === 'de'
                    ? 'Dein Code wird sicher in einem isolierten Web Worker ausgeführt (mit Timeout-Schutz) und ruft über fetch() den echten Gateway-Simulator auf.'
                    : 'Your code executes safely inside an isolated Web Worker (with timeout guard), issuing fetch() calls directly against the simulated gateway.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {workerOutcome.error && (
                    <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-mono text-rose-700 dark:text-rose-300">
                      {workerOutcome.error}
                    </div>
                  )}

                  {workerOutcome.tests.map((test, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${
                        test.passed
                          ? 'border-emerald-500/40 bg-emerald-500/5'
                          : 'border-rose-500/40 bg-rose-500/5'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                        {test.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <span>{test.name}</span>
                      </div>
                      {!test.passed && (
                        <div className="pl-6 font-mono text-[11px] text-rose-700 dark:text-rose-300">
                          {test.detail}
                        </div>
                      )}
                    </div>
                  ))}

                  <div className="text-[11px] font-mono text-slate-500 pt-1">
                    Gateway fetch() calls: {workerOutcome.fetchCount}
                  </div>
                </div>
              )}
            </div>

            {/* Captured Worker Console */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 space-y-2">
              <div className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                Worker Console Output
              </div>
              <div className="rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-[11px] min-h-[84px] max-h-40 overflow-y-auto space-y-1">
                {!workerOutcome || workerOutcome.logs.length === 0 ? (
                  <span className="text-slate-500">
                    {lang === 'de' ? '(Keine Ausgaben)' : '(No console output)'}
                  </span>
                ) : (
                  workerOutcome.logs.map((entry, idx) => (
                    <div
                      key={idx}
                      className={
                        entry.level === 'error'
                          ? 'text-rose-400'
                          : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-slate-200'
                      }
                    >
                      [{entry.level}] {entry.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {loopDemoResponse && <PipelineView response={loopDemoResponse} lang={lang} />}
      </div>
    );
  }

  // --- PLUG IT IN (DL-06) ---
  if (mission.taskMode === 'dev_plug_in') {
    return (
      <div className="space-y-5">
        {mobileNote}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {PLUG_IT_IN_CHALLENGES.map((ch) => {
            const selectedId = plugPicks[ch.id];
            const selectedOpt = ch.options.find((o) => o.id === selectedId);
            return (
              <div
                key={ch.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-sky-500" />
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-100">
                      {ch.clientName}
                    </h3>
                  </div>
                  {selectedOpt && (
                    <span
                      className={`text-xs font-mono font-semibold ${
                        selectedOpt.valid && !selectedOpt.isHardcodedTrap
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : selectedOpt.isHardcodedTrap
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {selectedOpt.valid && !selectedOpt.isHardcodedTrap
                        ? 'SAFE'
                        : selectedOpt.isHardcodedTrap
                        ? 'SECRET TRAP'
                        : 'INVALID'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{ch.description[lang]}</p>

                <div className="space-y-2.5">
                  {ch.options.map((opt) => {
                    const active = selectedId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          playClick();
                          setPlugPicks((prev) => ({ ...prev, [ch.id]: opt.id }));
                        }}
                        className={`w-full text-left rounded-lg border p-3 space-y-2 transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label[lang]}
                        </div>
                        <pre className="p-2.5 rounded bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
                          {opt.code}
                        </pre>
                      </button>
                    );
                  })}
                </div>

                {selectedOpt && (
                  <div
                    className={`p-2.5 rounded-lg border text-xs ${
                      selectedOpt.valid && !selectedOpt.isHardcodedTrap
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : selectedOpt.isHardcodedTrap
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {selectedOpt.feedback[lang]}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={Object.keys(plugPicks).length < PLUG_IT_IN_CHALLENGES.length}
            onClick={verifyPlugItIn}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm transition-colors disabled:opacity-40"
          >
            <CheckCircle2 className="w-4 h-4" />
            {t(UI_TEXT.verifyMission, lang)}
          </button>
        </div>
      </div>
    );
  }

  // --- WORKFLOW BUILDER (DL-08) ---
  return (
    <div className="space-y-5">
      {mobileNote}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* JSON Authoring */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-sky-500" />
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Workflow JSON (tool · approval · ai · note)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                playClick();
                setWfJson(WORKFLOW_TEMPLATE_4_STEPS);
                setWfReviewed(false);
                setWfCurrentIdx(0);
                setWfStepLogs([]);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs hover:border-sky-500"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-500" />
              {lang === 'de' ? '4-Schritte-Vorlage laden' : 'Load 4-Step Template'}
            </button>
          </div>

          <textarea
            rows={16}
            value={wfJson}
            onChange={(e) => {
              setWfJson(e.target.value);
              setWfReviewed(false);
              setWfCurrentIdx(0);
              setWfStepLogs([]);
            }}
            spellCheck={false}
            className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#0B1220] text-slate-100 font-mono text-xs leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={workflowHasAllTypes ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'}>
              {workflowHasAllTypes
                ? lang === 'de'
                  ? 'Alle 4 Typen (tool, approval, ai, note) vorhanden.'
                  : 'All 4 step types (tool, approval, ai, note) present.'
                : lang === 'de'
                ? 'Füge noch fehlende Typen hinzu (tool, approval, ai, note).'
                : 'Add missing step types so tool, approval, ai, and note are all included.'}
            </span>
            <button
              type="button"
              onClick={handleMarkReviewed}
              className="px-3.5 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold text-xs hover:bg-emerald-500/20"
            >
              {wfReviewed
                ? lang === 'de'
                  ? 'Geprüft (reviewed = true)'
                  : 'Reviewed (reviewed = true)'
                : lang === 'de'
                ? 'Von Mara prüfen lassen (reviewed)'
                : 'Mark as Reviewed (Mara)'}
            </button>
          </div>
        </div>

        {/* Step-by-Step Runner */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'de' ? 'Schrittweise Ausführung (Kits Token)' : 'Step-by-Step Execution (Kit’s Token)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                reviewed: <strong className="font-mono">{String(wfReviewed)}</strong> ·{' '}
                {lang === 'de' ? '1 Tool-Schritt pro Klick · kein Auto-Retry' : '1 tool step at a time · no auto-retry'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExecuteNextWorkflowStep}
              disabled={Boolean(parsedWorkflow.steps && wfCurrentIdx >= parsedWorkflow.steps.length)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" />
              {wfCurrentIdx === 0
                ? lang === 'de'
                  ? 'Schritt 1 starten'
                  : 'Execute Step 1'
                : lang === 'de'
                ? `Nächster Schritt (${wfCurrentIdx + 1})`
                : `Execute Step ${wfCurrentIdx + 1}`}
            </button>
          </div>

          {wfError && (
            <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{wfError}</span>
            </div>
          )}

          {/* Visual Step Queue */}
          {parsedWorkflow.steps && (
            <div className="space-y-2">
              {parsedWorkflow.steps.map((step, idx) => {
                const done = idx < wfCurrentIdx;
                const active = idx === wfCurrentIdx;
                return (
                  <div
                    key={step.id || idx}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                      done
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : active
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <span className="font-mono text-slate-500 w-4 text-center">{idx + 1}</span>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {step.title}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          type: {step.type}
                          {step.toolName ? ` · ${step.toolName}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Execution Log */}
          {wfStepLogs.length > 0 && (
            <div className="rounded-lg bg-slate-950 text-slate-200 p-3 font-mono text-[11px] space-y-1">
              {wfStepLogs.map((log, i) => (
                <div key={i} className={log.status === 'ok' ? 'text-emerald-400' : 'text-rose-400'}>
                  [{log.type}] {log.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {wfLastResponse && <PipelineView response={wfLastResponse} lang={lang} />}
    </div>
  );
};
