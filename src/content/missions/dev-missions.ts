import {
  GatewaySimulator,
  createDefaultAcmeTools,
  createEmptyTenantState,
} from '../../engine/gateway-sim';
import { Language } from '../../engine/types';
import { MissionDefinition } from './types';

function computeStars(passed: boolean, hintsUsed: number, leastPrivilege: boolean): 1 | 2 | 3 {
  if (!passed) return 1;
  if (leastPrivilege && hintsUsed <= 1) return 3;
  if (hintsUsed <= 1) return 2;
  return 1;
}

export type ErrorReactionId =
  | 'fix_request'
  | 'check_token'
  | 'wait_60s'
  | 're_initialize'
  | 'never_retry'
  | 'retry_backoff'
  | 'ask_again'
  | 'narrow_request'
  | 'contact_operator';

export interface ErrorAtlasCard {
  id: string;
  http: number;
  rpcCode: number;
  messageDe: string;
  messageEn: string;
  extraHeader?: string;
  correctReaction: ErrorReactionId;
  wrongExplanation: Record<Language, string>;
}

export const ERROR_ATLAS_CARDS: ErrorAtlasCard[] = [
  {
    id: 'e1',
    http: 400,
    rpcCode: -32700,
    messageDe: 'Ungültiges JSON-Format.',
    messageEn: 'Not valid JSON',
    correctReaction: 'fix_request',
    wrongExplanation: {
      de: 'Kaputtes JSON lässt sich durch Wiederholen nie reparieren — der Request-Body muss korrigiert werden.',
      en: 'Retrying malformed JSON never succeeds — fix the request serialization first.',
    },
  },
  {
    id: 'e2',
    http: 400,
    rpcCode: -32601,
    messageDe: 'Methode "resources/read" wird nicht unterstützt.',
    messageEn: 'Method/notification not allowed',
    correctReaction: 'never_retry',
    wrongExplanation: {
      de: 'Nicht unterstützte Methoden scheitern deterministisch — niemals wiederholen.',
      en: 'Unsupported methods fail deterministically — do not retry.',
    },
  },
  {
    id: 'e3',
    http: 400,
    rpcCode: -32602,
    messageDe: 'Pflichtfeld "query" fehlt gemäß Tool-Schema.',
    messageEn: 'Schema violation / bad params',
    correctReaction: 'fix_request',
    wrongExplanation: {
      de: 'Bei -32602 stimmen Parameter oder Schema nicht — Argumente korrigieren.',
      en: '-32602 means invalid arguments or schema violation — fix the request parameters.',
    },
  },
  {
    id: 'e4',
    http: 401,
    rpcCode: -32001,
    messageDe: 'API-Token wurde widerrufen.',
    messageEn: 'Token missing, invalid, revoked, or expired',
    correctReaction: 'check_token',
    wrongExplanation: {
      de: 'Ein widerrufenes oder ungültiges Token wird durch Retries nicht gültig — Token prüfen!',
      en: 'Retrying a revoked or invalid token wastes quota — check/rotate the token.',
    },
  },
  {
    id: 'e5',
    http: 429,
    rpcCode: -32002,
    messageDe: 'Maximal 60 Aufrufe pro Minute sind erlaubt.',
    messageEn: 'Rate limit exceeded (60 calls/min)',
    extraHeader: 'Retry-After: 60',
    correctReaction: 'wait_60s',
    wrongExplanation: {
      de: 'Sofortiges Wiederholen verlängert das Rate-Limit. Immer Retry-After (60 s) abwarten!',
      en: 'Hammering immediately keeps you rate-limited. Always honor Retry-After: 60 s.',
    },
  },
  {
    id: 'e6',
    http: 503,
    rpcCode: -32003,
    messageDe: 'Sicherheitsregeln nicht geladen — Tool-Zugriff gesperrt.',
    messageEn: 'Security rules not loaded, tool access locked',
    correctReaction: 'contact_operator',
    wrongExplanation: {
      de: 'Bei -32003 greift Fail-Closed wegen defekter Sicherheitsregeln — Betreiber informieren.',
      en: '-32003 means fail-closed security lock on the gateway — contact the operator.',
    },
  },
  {
    id: 'e7',
    http: 403,
    rpcCode: -32000,
    messageDe: 'Durch Policy-Regel (Priorität 1000) blockiert.',
    messageEn: 'Policy deny / canary / loop guard / PII block',
    correctReaction: 'never_retry',
    wrongExplanation: {
      de: 'Einen 403 zu wiederholen hämmert gegen das Rate-Limit (und endet in 429) — niemals wiederholen!',
      en: 'Retrying a 403 hammers the rate limit and ends in 429 — never retry a 403.',
    },
  },
  {
    id: 'e8',
    http: 404,
    rpcCode: -32000,
    messageDe: 'Session nicht gefunden oder abgelaufen.',
    messageEn: 'Session missing, expired, or of another token',
    correctReaction: 're_initialize',
    wrongExplanation: {
      de: 'Bei 404 ist die MCP-Session weg — der Client muss genau einmal neu initialisieren (initialize).',
      en: '404 means the MCP session expired or is missing — re-initialize once to obtain a fresh Mcp-Session-Id.',
    },
  },
  {
    id: 'e9',
    http: 400,
    rpcCode: -32000,
    messageDe: 'initialize darf keinen Mcp-Session-Id Header enthalten.',
    messageEn: 'Session ID sent on initialize / bad protocol version',
    correctReaction: 'fix_request',
    wrongExplanation: {
      de: 'initialize darf nie einen Mcp-Session-Id Header mitsenden — Request-Header reparieren.',
      en: 'initialize must never carry Mcp-Session-Id — fix the request headers.',
    },
  },
  {
    id: 'e10',
    http: 408,
    rpcCode: -32000,
    messageDe: 'Freigabe abgelaufen: Keine Entscheidung innerhalb von 60 Sekunden.',
    messageEn: 'Approval not decided within 60 s',
    correctReaction: 'ask_again',
    wrongExplanation: {
      de: 'Die menschliche Freigabe lief nach 60 s ab — den Nutzer informieren und bei Bedarf erneut anfragen.',
      en: 'The human approval timed out after 60 s — inform the user and ask again when ready.',
    },
  },
  {
    id: 'e11',
    http: 502,
    rpcCode: -32000,
    messageDe: 'Upstream-Antwort überschreitet das Limit von 32 KB.',
    messageEn: 'Response exceeds max_response_kb',
    correctReaction: 'narrow_request',
    wrongExplanation: {
      de: 'Dieselbe riesige Abfrage schlägt wieder mit 502 fehl — Filter/Limit enger fassen!',
      en: 'The same oversized query will hit 502 again — narrow the request filters or limit.',
    },
  },
  {
    id: 'e12',
    http: 503,
    rpcCode: -32603,
    messageDe: 'Upstream-Server nicht erreichbar.',
    messageEn: 'Unexpected error, upstream down, or audit write failed',
    correctReaction: 'retry_backoff',
    wrongExplanation: {
      de: '503 / -32603 ist vorübergehend — mit exponentiellem Backoff und Obergrenze wiederholen.',
      en: '503 / -32603 is transient — retry with capped exponential backoff.',
    },
  },
];

export interface PlugSnippetOption {
  id: string;
  label: Record<Language, string>;
  code: string;
  valid: boolean;
  isHardcodedTrap?: boolean;
  feedback: Record<Language, string>;
}

export interface PlugClientChallenge {
  id: string;
  clientName: string;
  description: Record<Language, string>;
  options: PlugSnippetOption[];
}

export const PLUG_IT_IN_CHALLENGES: PlugClientChallenge[] = [
  {
    id: 'claude_code',
    clientName: 'Claude Code CLI',
    description: {
      de: 'Verbinde Claude Code per Streamable HTTP mit dem Gateway und nutze das Token aus einer Umgebungsvariable.',
      en: 'Connect Claude Code over Streamable HTTP using an environment variable for the token.',
    },
    options: [
      {
        id: 'cc_safe',
        label: { de: 'Streamable HTTP + $MCPG_TOKEN Env-Var', en: 'Streamable HTTP + $MCPG_TOKEN env var' },
        code: `claude mcp add --transport http mcpg https://gw.acme-gmbh.example/api/public/mcp-gateway \\
  --header "Authorization: Bearer $MCPG_TOKEN"`,
        valid: true,
        feedback: { de: 'Korrekt: Streamable HTTP + Bearer aus Secret/Env-Variable.', en: 'Correct: Streamable HTTP + Bearer from secret/env variable.' },
      },
      {
        id: 'cc_trap',
        label: { de: 'Streamable HTTP mit fest einkodiertem Token', en: 'Streamable HTTP with hardcoded token' },
        code: `claude mcp add --transport http mcpg https://gw.acme-gmbh.example/api/public/mcp-gateway \\
  --header "Authorization: Bearer mcpg_test_a1b2c3d4e5f6..."`,
        valid: true,
        isHardcodedTrap: true,
        feedback: {
          de: 'Funktioniert technisch, aber das Token landet in Shell-History & Repo (kostet 1 Stern)!',
          en: 'Works technically, but leaks the token into shell history & source (costs a star)!',
        },
      },
      {
        id: 'cc_bad',
        label: { de: 'Falscher Transport (stdio) ohne Authorization', en: 'Wrong transport (stdio) without Authorization' },
        code: `claude mcp add --transport stdio mcpg https://gw.acme-gmbh.example/api/public/mcp-gateway`,
        valid: false,
        feedback: { de: 'Das Gateway spricht Streamable HTTP und verlangt Bearer-Authentifizierung.', en: 'The gateway speaks Streamable HTTP and requires Bearer authentication.' },
      },
    ],
  },
  {
    id: 'claude_desktop',
    clientName: 'Claude Desktop / Cursor',
    description: {
      de: 'Konfiguriere den HTTP-MCP-Server in der JSON-Konfiguration ohne Klartext-Geheimnis.',
      en: 'Configure the HTTP MCP server in JSON config without committing plaintext tokens.',
    },
    options: [
      {
        id: 'cd_safe',
        label: { de: 'HTTP Server-Eintrag mit Secret-Platzhalter', en: 'HTTP server entry with secret placeholder' },
        code: `{
  "mcpServers": {
    "acme-gateway": {
      "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
      "headers": { "Authorization": "Bearer \${env:MCPG_KIT_TOKEN}" }
    }
  }
}`,
        valid: true,
        feedback: { de: 'Sauber: HTTP-Endpoint + Umgebungsvariable pro Agent & Umgebung.', en: 'Clean: HTTP endpoint + environment variable per agent & environment.' },
      },
      {
        id: 'cd_trap',
        label: { de: 'HTTP Server mit Klartext-Token in JSON', en: 'HTTP server with hardcoded token in JSON' },
        code: `{
  "mcpServers": {
    "acme-gateway": {
      "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
      "headers": { "Authorization": "Bearer mcpg_test_99887766..." }
    }
  }
}`,
        valid: true,
        isHardcodedTrap: true,
        feedback: {
          de: 'Klartext-Token in Konfigurationsdatei — Falle ausgelöst (kostet 1 Stern).',
          en: 'Plaintext token committed in JSON config — trap triggered (costs a star).',
        },
      },
      {
        id: 'cd_bad',
        label: { de: 'HTTP ohne Bearer-Präfix', en: 'HTTP without Bearer prefix' },
        code: `{
  "mcpServers": {
    "acme-gateway": {
      "url": "http://10.0.0.5/api/public/mcp-gateway",
      "headers": { "X-Api-Key": "\${env:MCPG_KIT_TOKEN}" }
    }
  }
}`,
        valid: false,
        feedback: { de: 'Falscher Header (Authorization: Bearer nötig) und unsichere URL.', en: 'Wrong header (needs Authorization: Bearer) and insecure URL.' },
      },
    ],
  },
  {
    id: 'langchain',
    clientName: 'LangChain',
    description: {
      de: 'Verbinde LangChain via langchain-mcp-adapters über streamable_http.',
      en: 'Connect LangChain via langchain-mcp-adapters using streamable_http.',
    },
    options: [
      {
        id: 'lc_safe',
        label: { de: 'langchain-mcp-adapters + streamable_http + os.environ', en: 'langchain-mcp-adapters + streamable_http + os.environ' },
        code: `client = MultiServerMCPClient({
  "acme": {
    "transport": "streamable_http",
    "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
    "headers": {"Authorization": f"Bearer {os.environ['MCPG_TOKEN']}"}
  }
})`,
        valid: true,
        feedback: { de: 'Perfekt: streamable_http Transport & Token aus Secret Store / Env.', en: 'Perfect: streamable_http transport & token from env/secret store.' },
      },
      {
        id: 'lc_trap',
        label: { de: 'streamable_http mit fest einkodiertem Token', en: 'streamable_http with hardcoded token' },
        code: `client = MultiServerMCPClient({
  "acme": {
    "transport": "streamable_http",
    "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
    "headers": {"Authorization": "Bearer mcpg_test_deadbeef..."}
  }
})`,
        valid: true,
        isHardcodedTrap: true,
        feedback: { de: 'Token im Python-Quelltext einkodiert — kostet 1 Stern!', en: 'Token hardcoded in Python source — costs a star!' },
      },
      {
        id: 'lc_bad',
        label: { de: 'Erfundenes proprietäres SDK', en: 'Invented proprietary SDK' },
        code: `import mcpg_official_sdk
client = mcpg_official_sdk.connect("acme", mode="legacy")`,
        valid: false,
        feedback: { de: 'Es gibt kein offizielles SDK — immer Standard-MCP über Streamable HTTP sprechen!', en: 'There is no official SDK — always speak standard MCP over Streamable HTTP!' },
      },
    ],
  },
  {
    id: 'crewai',
    clientName: 'CrewAI / AutoGen',
    description: {
      de: 'Nutze den MCP-Tool-Adapter und lade pro Agent ein eigenes Token aus dem Secret Store.',
      en: 'Use the MCP tool adapter and load a dedicated per-agent token from a secret store.',
    },
    options: [
      {
        id: 'ca_safe',
        label: { de: 'MCPServerAdapter + Secret Store (pro Agent)', en: 'MCPServerAdapter + Secret Store (per agent)' },
        code: `token = secret_store.get("mcpg/prod/kit-sales")
with MCPServerAdapter({
  "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
  "transport": "streamable-http",
  "headers": {"Authorization": f"Bearer {token}"}
}) as tools:
  agent = Agent(role="Sales", tools=tools)`,
        valid: true,
        feedback: { de: 'Vorbildlich: ein eigenes Token pro Agent und Umgebung aus dem Secret Store.', en: 'Ideal: one dedicated token per agent and environment from a secret store.' },
      },
      {
        id: 'ca_trap',
        label: { de: 'Geteiltes Klartext-Token für alle Agenten', en: 'Shared hardcoded token for all agents' },
        code: `SHARED_TOKEN = "mcpg_test_0011223344..."
with MCPServerAdapter({
  "url": "https://gw.acme-gmbh.example/api/public/mcp-gateway",
  "headers": {"Authorization": f"Bearer {SHARED_TOKEN}"}
}) as tools: ...`,
        valid: true,
        isHardcodedTrap: true,
        feedback: { de: 'Geteiltes & hartkodiertes Token bricht Auditierbarkeit und Least Privilege (kostet 1 Stern).', en: 'Shared hardcoded token breaks auditability and least privilege (costs a star).' },
      },
      {
        id: 'ca_bad',
        label: { de: 'Ohne Authorization-Header', en: 'Missing Authorization header' },
        code: `with MCPServerAdapter({"url": "https://gw.acme-gmbh.example/api/public/mcp-gateway"}) as tools:
  agent = Agent(role="Sales", tools=tools)`,
        valid: false,
        feedback: { de: 'Ohne Bearer-Token antwortet das Gateway sofort mit HTTP 401 / -32001.', en: 'Without a Bearer token the gateway immediately responds 401 / -32001.' },
      },
    ],
  },
];

export const DEV4_STARTER_CODE = `// Implement createGatewayClient({ url, token })
// Remember: no official SDK exists — speak JSON-RPC 2.0 over Streamable HTTP using fetch().
// Requirements:
// 1. Initialize a session once and reuse Mcp-Session-Id across calls.
// 2. On HTTP 404 (expired session), re-initialize ONCE and retry the call.
// 3. On HTTP 429, read Retry-After header, wait via sleep(ms), and retry once.
// 4. On HTTP 503 with JSON-RPC -32603, retry with capped exponential backoff (max 3 retries).
// 5. NEVER retry HTTP 401 or 403.
// 6. NEVER log the token to console!

function createGatewayClient({ url, token }) {
  let sessionId = null;
  let reqId = 1;

  async function initSession() {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: reqId++,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25' },
      }),
    });
    if (!res.ok) {
      const err = new Error('Init failed with HTTP ' + res.status);
      err.status = res.status;
      throw err;
    }
    sessionId = res.headers.get('Mcp-Session-Id');
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'Mcp-Session-Id': sessionId,
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    return sessionId;
  }

  async function rpc(method, params) {
    // TODO: Ensure session exists, send JSON-RPC call, and handle 404, 429, 503/-32603, 401, 403
    if (!sessionId) await initSession();

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'Mcp-Session-Id': sessionId,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: reqId++, method, params }),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data?.error?.message || 'HTTP ' + res.status);
      err.status = res.status;
      err.code = data?.error?.code;
      throw err;
    }
    return data.result;
  }

  return {
    listTools: () => rpc('tools/list'),
    callTool: (name, args) => rpc('tools/call', { name, arguments: args }),
  };
}
`;

export const DEV4_REFERENCE_CODE = `function createGatewayClient({ url, token }) {
  let sessionId = null;
  let reqId = 1;

  async function initSession() {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: reqId++,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25' },
      }),
    });
    if (!res.ok) {
      const err = new Error('Initialize failed: HTTP ' + res.status);
      err.status = res.status;
      throw err;
    }
    sessionId = res.headers.get('Mcp-Session-Id');
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'Mcp-Session-Id': sessionId,
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    return sessionId;
  }

  async function rpc(method, params) {
    if (!sessionId) await initSession();
    let reinitialized = false;
    let backoffAttempts = 0;
    let rateLimited = false;

    while (true) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token,
          'Mcp-Session-Id': sessionId,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: reqId++, method, params }),
      });

      const text = await res.text();
      const data = text ? JSON.parse(text) : null;

      if (res.ok) return data?.result;

      const code = data?.error?.code;

      // Never retry 401 or 403
      if (res.status === 401 || res.status === 403) {
        const err = new Error(data?.error?.message || 'HTTP ' + res.status);
        err.status = res.status;
        err.code = code;
        throw err;
      }

      // 404: re-initialize exactly once
      if (res.status === 404 && !reinitialized) {
        reinitialized = true;
        sessionId = null;
        await initSession();
        continue;
      }

      // 429: honor Retry-After once
      if (res.status === 429 && !rateLimited) {
        rateLimited = true;
        const retrySec = Number(res.headers.get('Retry-After') || '60');
        await sleep(retrySec * 1000);
        continue;
      }

      // 503 / -32603: capped exponential backoff
      if (res.status === 503 && code === -32603 && backoffAttempts < 3) {
        backoffAttempts += 1;
        await sleep(Math.min(1000 * Math.pow(2, backoffAttempts - 1), 8000));
        continue;
      }

      const err = new Error(data?.error?.message || 'HTTP ' + res.status);
      err.status = res.status;
      err.code = code;
      throw err;
    }
  }

  return {
    listTools: () => rpc('tools/list'),
    callTool: (name, args) => rpc('tools/call', { name, arguments: args }),
  };
}
`;

export const DEV5_STARTER_CODE = `// Ben's runaway agent loop:
// Right now it keeps retrying crm.delete_contact 15 times even after receiving 403!
// Fix runSalesAgent(callTool) so it stops immediately after a failed call instead of looping into the loop guard.

async function runSalesAgent(callTool) {
  const results = [];
  for (let attempt = 1; attempt <= 15; attempt++) {
    const res = await callTool('crm.delete_contact', { contact_id: 'c_99' });
    results.push(res);
    // BUG: Ben forgot to check res.ok / res.status and break out of the loop!
  }
  return results;
}
`;

export const DEV5_REFERENCE_CODE = `async function runSalesAgent(callTool) {
  const results = [];
  for (let attempt = 1; attempt <= 15; attempt++) {
    const res = await callTool('crm.delete_contact', { contact_id: 'c_99' });
    results.push(res);
    if (!res.ok || res.status === 403 || res.status === 401 || res.status === 400) {
      break;
    }
  }
  return results;
}
`;

export const DEV7_STARTER_CODE = `// Handle a tool call that requires live human approval (can stay open up to 60s).
// Call onStatus('waiting_for_approval') BEFORE awaiting fetch.
// Return { outcome: 'approved', result } on 200,
//        { outcome: 'timeout' } on 408,
//        { outcome: 'rejected' } on 403.

async function callWithApproval({ url, token, sessionId, name, args, onStatus }) {
  // TODO: notify user that approval is pending, then handle 200, 408, and 403
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token,
      'Mcp-Session-Id': sessionId,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const body = await res.json();
  return { outcome: 'unknown', body };
}
`;

export const DEV7_REFERENCE_CODE = `async function callWithApproval({ url, token, sessionId, name, args, onStatus }) {
  if (typeof onStatus === 'function') {
    onStatus('waiting_for_approval');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token,
      'Mcp-Session-Id': sessionId,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const body = await res.json();
  if (res.status === 200) {
    if (typeof onStatus === 'function') onStatus('completed');
    return { outcome: 'approved', result: body.result };
  }
  if (res.status === 408) {
    if (typeof onStatus === 'function') onStatus('expired');
    return { outcome: 'timeout', message: body?.error?.message };
  }
  if (res.status === 403) {
    if (typeof onStatus === 'function') onStatus('rejected');
    return { outcome: 'rejected', message: body?.error?.message };
  }
  throw new Error('Unexpected HTTP ' + res.status);
}
`;

export const DEV_MISSIONS: MissionDefinition[] = [
  // =========================================================================
  // DEV 1: Handshake
  // =========================================================================
  {
    id: 'dev-1-handshake',
    numberLabel: 'DL-01',
    track: 'dev',
    taskMode: 'dev_request_console',
    title: { de: 'Handshake', en: 'Handshake' },
    subtitle: {
      de: 'initialize → Mcp-Session-Id lesen → notifications/initialized (202) → tools/list',
      en: 'initialize → capture Mcp-Session-Id → notifications/initialized (202) → tools/list',
    },
    character: 'ben',
    briefing: {
      de: [
        'Willkommen im Dev Lab! Es gibt kein proprietäres SDK — wir sprechen Standard-MCP (JSON-RPC 2.0 über Streamable HTTP) direkt gegen POST /api/public/mcp-gateway.',
        'Führe den dreistufigen Handshake im Request Builder aus:',
        '1) initialize senden (ohne Mcp-Session-Id!) → Mcp-Session-Id aus den Response-Headern übernehmen.',
        '2) notifications/initialized mit Session-ID senden (erwartet HTTP 202 ohne Body).',
        '3) tools/list mit Session-ID senden und die sichtbaren Tools prüfen.',
      ],
      en: [
        'Welcome to the Dev Lab! There is no official SDK — we speak standard MCP (JSON-RPC 2.0 over Streamable HTTP) to POST /api/public/mcp-gateway.',
        'Complete the 3-step handshake in the Request Builder:',
        '1) Send initialize (with NO Mcp-Session-Id!) and capture Mcp-Session-Id from response headers.',
        '2) Send notifications/initialized with that session ID (expect HTTP 202, empty body).',
        '3) Send tools/list with the session ID and inspect the visible tools.',
      ],
    },
    objectives: {
      de: [
        'POST initialize erfolgreich senden (200 OK + Mcp-Session-Id Header)',
        'POST notifications/initialized senden (202 Accepted)',
        'POST tools/list senden (200 OK)',
      ],
      en: [
        'Send POST initialize (200 OK + Mcp-Session-Id header)',
        'Send POST notifications/initialized (202 Accepted)',
        'Send POST tools/list (200 OK)',
      ],
    },
    hints: {
      de: [
        'Achte auf Content-Type: application/json und Authorization: Bearer <token>. Bei initialize darf KEIN Mcp-Session-Id Header gesetzt sein.',
        'Nach erfolgreichem initialize kannst du den Button „Session-ID übernehmen“ klicken oder die UUID in den Header Mcp-Session-Id kopieren.',
        'Sende dann {"jsonrpc":"2.0","method":"notifications/initialized"} (202) und danach {"jsonrpc":"2.0","id":2,"method":"tools/list"}.',
      ],
      en: [
        'Verify Content-Type: application/json and Authorization: Bearer <token>. Do NOT include Mcp-Session-Id on initialize.',
        'After initialize returns 200, click "Use returned Session-Id" or copy the UUID into the Mcp-Session-Id header.',
        'Next send {"jsonrpc":"2.0","method":"notifications/initialized"} (202) and then {"jsonrpc":"2.0","id":2,"method":"tools/list"}.',
      ],
    },
    debrief: {
      de: [
        'Du hast einen vollständigen Streamable-HTTP MCP-Handshake direkt per JSON-RPC ausgeführt.',
        'Häufige Fehler wie fehlendes Bearer-Präfix (401), falscher Content-Type (415) oder Session-ID bei initialize (400) werden deterministisch abgewiesen.',
        'Produkt-Bezug: Endpoint POST /api/public/mcp-gateway, Header Mcp-Session-Id & MCP-Protocol-Version.',
      ],
      en: [
        'You executed a complete Streamable HTTP MCP handshake over raw JSON-RPC 2.0.',
        'Common mistakes like missing Bearer prefix (401), wrong Content-Type (415), or sending a session ID on initialize (400) fail fast.',
        'Real product mapping: POST /api/public/mcp-gateway, headers Mcp-Session-Id & MCP-Protocol-Version.',
      ],
    },
    concepts: ['session', 'api_token', 'scope'],
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm'], ['crm.search_leads', 'crm.get_account']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_crm', name: 'CRM Read', tools: ['crm.search_leads', 'crm.get_account'] },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_crm'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Allow read',
          publishedAt: Date.now(),
          rules: [{ id: 'r1', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} }],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Dev Lab Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_crm'],
        expiryDays: 30,
      });
      return { state, tokensByAlias: { kit: tok.rawToken! } };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const didInit = Boolean(uiAnswers?.didInit);
      const didNotif = Boolean(uiAnswers?.didNotif);
      const didList = Boolean(uiAnswers?.didList);
      const passed = didInit && didNotif && didList;
      return {
        passed,
        stars: computeStars(passed, hintsUsed, true),
        leastPrivilege: true,
        trustDelta: passed ? 5 : 0,
        checks: [
          { label: { de: 'initialize → 200 OK + Mcp-Session-Id', en: 'initialize → 200 OK + Mcp-Session-Id' }, passed: didInit },
          { label: { de: 'notifications/initialized → 202', en: 'notifications/initialized → 202' }, passed: didNotif },
          { label: { de: 'tools/list → 200 OK', en: 'tools/list → 200 OK' }, passed: didList },
        ],
        summary: {
          de: passed
            ? 'MCP-Handshake erfolgreich abgeschlossen!'
            : 'Schließe alle drei Handshake-Schritte im Request Builder ab.',
          en: passed
            ? 'MCP handshake completed cleanly!'
            : 'Complete all three handshake steps in the Request Builder.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 2: Call and Response (SafeArgs + Schema -32602)
  // =========================================================================
  {
    id: 'dev-2-call-response',
    numberLabel: 'DL-02',
    track: 'dev',
    taskMode: 'dev_request_console',
    title: { de: 'Call and Response', en: 'Call and Response' },
    subtitle: {
      de: 'SafeArgs tenant_id-Überschreibung beobachten & absichtlich einen Schema-Fehler (-32602) auslösen',
      en: 'Observe SafeArgs overwriting spoofed tenant_id, then intentionally trigger a schema error (-32602)',
    },
    character: 'ben',
    briefing: {
      de: [
        '„Ich habe versucht, in crm.search_leads einfach tenant_id: "anything" mitzugeben — schau mal, was im Upstream wirklich ankommt!“',
        '1) Rufe crm.search_leads mit {"query": "Meier", "tenant_id": "anything"} auf und beobachte SafeArgs (tenant_id wird auf tenant_acme überschrieben).',
        '2) Sende danach absichtlich ungültige Argumente (z. B. fehlendes query oder limit: "zehn") und lies den JSON-RPC-Code -32602.',
      ],
      en: [
        '"I tried passing tenant_id: "anything" into crm.search_leads — watch what actually reaches the upstream server!"',
        '1) Call crm.search_leads with {"query": "Meier", "tenant_id": "anything"} and observe SafeArgs forcing tenant_id to tenant_acme.',
        '2) Next, violate the JSON schema on purpose (e.g., omit required query or send limit: "ten") and read error -32602.',
      ],
    },
    objectives: {
      de: [
        'crm.search_leads mit {"query": "Meier", "tenant_id": "anything"} ausführen → SafeArgs-Override beobachten',
        'Schema-Verstoß bei tools/call senden → HTTP 400 / JSON-RPC -32602 auslösen',
      ],
      en: [
        'Call crm.search_leads with {"query": "Meier", "tenant_id": "anything"} → observe SafeArgs override',
        'Send a schema violation on tools/call → receive HTTP 400 / JSON-RPC -32602',
      ],
    },
    hints: {
      de: [
        'Die Session ist für diese Mission bereits vorinitialisiert — du kannst direkt tools/call senden.',
        'Nutze für Schritt 1: {"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"crm.search_leads","arguments":{"query":"Meier","tenant_id":"anything"}}}',
        'Für Schritt 2 lass "query" weg oder setze "limit": "viel" — Station 4 antwortet mit 400 / -32602.',
      ],
      en: [
        'A session is pre-initialized for you — you can send tools/call directly.',
        'Step 1 body: {"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"crm.search_leads","arguments":{"query":"Meier","tenant_id":"anything"}}}',
        'Step 2: omit "query" or pass "limit": "many" — Stage 4 responds with 400 / -32602.',
      ],
    },
    debrief: {
      de: [
        'SafeArgs überschrieb tenant_id serverseitig auf tenant_acme und markierte den Audit-Eintrag mit safeargs_override.',
        'Schema-Verstöße werden vor Upstream-Aufrufen mit HTTP 400 / JSON-RPC -32602 abgefangen.',
        'Produkt-Bezug: Pipeline Station 4 (SafeArgs & JSON-Schema-Validierung).',
      ],
      en: [
        'SafeArgs overwrote tenant_id server-side to tenant_acme and audited safeargs_override.',
        'Schema violations are rejected before reaching upstream with HTTP 400 / JSON-RPC -32602.',
        'Real product mapping: Pipeline Stage 4 (SafeArgs & JSON Schema validation).',
      ],
    },
    concepts: ['safeargs', 'error_codes'],
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm'], ['crm.search_leads', 'crm.get_account']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_crm', name: 'CRM Read', tools: ['crm.search_leads', 'crm.get_account'] },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_crm'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Allow read',
          publishedAt: Date.now(),
          rules: [{ id: 'r1', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} }],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Dev Lab Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_crm'],
        expiryDays: 30,
      });
      const init = await sim.handleRequest({
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok.rawToken}` },
        body: { jsonrpc: '2.0', id: 1, method: 'initialize' },
      });
      return {
        state,
        tokensByAlias: { kit: tok.rawToken! },
        extra: { sessionId: init.headers['Mcp-Session-Id'] },
      };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const sawSafeArgs = Boolean(uiAnswers?.sawSafeArgs);
      const sawSchemaErr = Boolean(uiAnswers?.sawSchemaErr);
      const passed = sawSafeArgs && sawSchemaErr;
      return {
        passed,
        stars: computeStars(passed, hintsUsed, true),
        leastPrivilege: true,
        trustDelta: passed ? 5 : 0,
        checks: [
          { label: { de: 'SafeArgs tenant_id-Überschreibung ausgelöst', en: 'SafeArgs tenant_id override observed' }, passed: sawSafeArgs },
          { label: { de: 'Schema-Verstoß (400 / -32602) beobachtet', en: 'Schema violation (400 / -32602) observed' }, passed: sawSchemaErr },
        ],
        summary: {
          de: passed
            ? 'SafeArgs und Schema-Validierung sitzen!'
            : 'Führe beide Test-Aufrufe im Request Builder aus.',
          en: passed
            ? 'SafeArgs and schema validation verified!'
            : 'Execute both test calls in the Request Builder.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 3: Error Atlas (12-Card Game)
  // =========================================================================
  {
    id: 'dev-3-error-atlas',
    numberLabel: 'DL-03',
    track: 'dev',
    taskMode: 'dev_error_atlas',
    title: { de: 'Error Atlas', en: 'Error Atlas' },
    subtitle: {
      de: 'Kartenspiel: 12 echte Gateway-Fehlerantworten der richtigen Client-Reaktion zuordnen',
      en: 'Card game: match 12 real gateway error responses to the right client reaction',
    },
    character: 'ben',
    briefing: {
      de: [
        '„Letzte Woche hat mein Agent einen 403 im Sekundentakt wiederholt — nach 60 Sekunden waren wir im Rate-Limit (429)!“',
        'Ordne alle 12 Fehlerkarten aus dem echten Gateway der korrekten Client-Reaktion zu.',
        'Bei falschen Zuordnungen siehst du direkt, was in Produktion schiefgehen würde.',
      ],
      en: [
        '"Last week my agent retried a 403 every second — 60 seconds later we hit the 429 rate limit!"',
        'Match all 12 real gateway error cards to the correct client reaction.',
        'Wrong matches immediately show what would break in production.',
      ],
    },
    objectives: {
      de: [
        'Alle 12 Fehlerkarten korrekt zuordnen',
        'Für 3 Sterne: maximal 2 Fehlversuche',
      ],
      en: [
        'Match all 12 error cards to the correct reaction',
        'For 3 stars: no more than 2 wrong attempts',
      ],
    },
    hints: {
      de: [
        'Merke: 403 und 401 NIEMALS wiederholen! 404 bedeutet: Session neu initialisieren.',
        '429 trägt Retry-After: 60 (60 s warten). 503/-32603 ist transient (Backoff), aber 503/-32003 heißt Betreiber kontaktieren!',
        '408 = Freigabe-Timeout (erneut fragen); 502 = Antwort zu groß (Anfrage einschränken); 400/-32700 & -32602 = Request korrigieren.',
      ],
      en: [
        'Rule of thumb: NEVER retry 403 or 401! 404 means re-initialize session.',
        '429 carries Retry-After: 60 (wait 60 s). 503/-32603 is transient (backoff), while 503/-32003 means contact operator!',
        '408 = approval timeout (ask again); 502 = response too large (narrow request); 400/-32700 & -32602 = fix request.',
      ],
    },
    debrief: {
      de: [
        'Du kennst jetzt alle 12 Produktions-Fehlercodes des Gateways und ihre exakten Client-Reaktionen.',
        'Sauberes Error-Handling verhindert Retry-Stürme, Rate-Limit-Sperren und verlorene Sessions.',
        'Produkt-Bezug: HTTP/JSON-RPC Error Table (400..503, -32700..-32003).',
      ],
      en: [
        'You now know all 12 production gateway error codes and their exact client reactions.',
        'Disciplined error handling prevents retry storms, rate-limit lockouts, and stuck sessions.',
        'Real product mapping: Gateway HTTP/JSON-RPC Error Table (400..503, -32700..-32003).',
      ],
    },
    concepts: ['error_codes', 'session'],
    setup: async () => ({ state: createEmptyTenantState(), tokensByAlias: {} }),
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const matchedCount = Number(uiAnswers?.matchedCount ?? 0);
      const mistakes = Number(uiAnswers?.mistakes ?? 0);
      const passed = matchedCount >= ERROR_ATLAS_CARDS.length;
      return {
        passed,
        stars: computeStars(passed, hintsUsed, mistakes <= 2),
        leastPrivilege: mistakes <= 2,
        trustDelta: passed ? 6 : 0,
        checks: [
          {
            label: { de: `Alle ${ERROR_ATLAS_CARDS.length} Fehlerkarten korrekt zugeordnet`, en: `All ${ERROR_ATLAS_CARDS.length} error cards matched` },
            passed,
          },
          {
            label: { de: 'Präzision: <= 2 Fehlversuche', en: 'Precision: <= 2 mistakes' },
            passed: mistakes <= 2,
          },
        ],
        summary: {
          de: passed
            ? `Error Atlas gemeistert (${mistakes} Fehlversuche)!`
            : `Noch ${ERROR_ATLAS_CARDS.length - matchedCount} Karten offen.`,
          en: passed
            ? `Error Atlas mastered (${mistakes} mistake(s))!`
            : `${ERROR_ATLAS_CARDS.length - matchedCount} card(s) remaining.`,
        },
      };
    },
  },

  // =========================================================================
  // DEV 4: Write the Client (Web Worker Sandbox)
  // =========================================================================
  {
    id: 'dev-4-write-client',
    numberLabel: 'DL-04',
    track: 'dev',
    taskMode: 'dev_code_worker',
    title: { de: 'Write the Client', en: 'Write the Client' },
    subtitle: {
      de: 'createGatewayClient({ url, token }) schreiben — läuft gegen versteckte Simulator-Tests im Web Worker',
      en: 'Implement createGatewayClient({ url, token }) tested in a sandboxed Web Worker against the simulator',
    },
    character: 'ben',
    briefing: {
      de: [
        'Jetzt schreiben wir den echten Produktions-Client für Acme! Kein SDK — reines fetch() gegen JSON-RPC 2.0.',
        'Implementiere createGatewayClient({ url, token }) mit listTools() und callTool(name, args).',
        'Unsere Testsuite prüft: Session-Wiederverwendung, 404 → genau 1 Re-Init, 429 → Retry-After abwarten, 503/-32603 → Backoff mit Cap, 401/403 NIE wiederholen und Token NIE in console.log!',
      ],
      en: [
        'Now let’s build Acme’s production client! No SDK — pure fetch() speaking MCP JSON-RPC 2.0.',
        'Implement createGatewayClient({ url, token }) returning listTools() and callTool(name, args).',
        'Hidden tests verify: session reuse, 404 triggers exactly 1 re-init, 429 waits for Retry-After, 503/-32603 uses capped exponential backoff, 401/403 never retry, and token never appears in logs!',
      ],
    },
    objectives: {
      de: [
        'Session wird genau einmal erstellt und wiederverwendet',
        'HTTP 404 löst genau ein Re-Initialize aus',
        'HTTP 429 wartet auf Retry-After; 503/-32603 nutzt exponentielles Backoff mit Obergrenze',
        '401 und 403 werden niemals wiederholt; Token erscheint nie in console-Logs',
      ],
      en: [
        'Session created once and reused across calls',
        'HTTP 404 triggers exactly one re-initialize',
        'HTTP 429 honors Retry-After; 503/-32603 retries with capped backoff',
        '401 and 403 never retry; token never leaks into console logs',
      ],
    },
    hints: {
      de: [
        'Lies res.status und res.text() / JSON-RPC error.code. Bei 401 oder 403 sofort werfen — nicht in die Retry-Schleife gehen.',
        'Nutze ein Flag `let reinitialized = false;` für 404, damit du genau einmal `initSession()` aufrufst und wiederholst.',
        'Bei 429 lies `Number(res.headers.get("Retry-After") || "60")` und warte mit `await sleep(retrySec * 1000)`. Bei 503 && code === -32603 wiederhole max. 3x.',
      ],
      en: [
        'Inspect res.status and JSON-RPC error.code. Throw immediately on 401 or 403 without retrying.',
        'Track `let reinitialized = false;` for 404 so you re-run `initSession()` exactly once.',
        'For 429, read `res.headers.get("Retry-After")` and `await sleep(sec * 1000)`. For 503 && code === -32603, retry up to 3 times with exponential sleep.',
      ],
    },
    debrief: {
      de: [
        'Dein Client bestand alle 6 Härtetests im isolierten Web Worker gegen das simulierte Gateway.',
        'Session-Caching, gezieltes Error-Handling und saubere Logs ohne Secrets sind der Schlüssel für stabile Agenten.',
        'Produkt-Bezug: Streamable HTTP JSON-RPC 2.0 Client (fetch + Mcp-Session-Id + Retry-Policy).',
      ],
      en: [
        'Your client passed all 6 resilience tests inside the sandboxed Web Worker against the simulated gateway.',
        'Session reuse, status-aware retry rules, and secret-free logging keep production agents reliable.',
        'Real product mapping: Streamable HTTP JSON-RPC 2.0 Client (fetch + Mcp-Session-Id + retry policy).',
      ],
    },
    concepts: ['session', 'error_codes', 'api_token'],
    awardBadge: 'clean_client',
    starterCode: DEV4_STARTER_CODE,
    referenceCode: DEV4_REFERENCE_CODE,
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm'], ['*']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_crm', name: 'CRM All', tools: tools.map((t) => `${t.namespace}.${t.name}`) },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_crm'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Allow read, deny delete',
          publishedAt: Date.now(),
          rules: [
            { id: 'r1', tool_risk: 'destructive', effect: 'deny', priority: 1000, conditions: {} },
            { id: 'r2', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} },
          ],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Client Test Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_crm'],
        expiryDays: 30,
      });
      return { state, tokensByAlias: { kit: tok.rawToken! } };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const allPassed = Boolean(uiAnswers?.workerAllPassed);
      const noTokenLeak = uiAnswers?.tokenLeakedInLogs !== true;
      const passed = allPassed && noTokenLeak;
      return {
        passed,
        stars: computeStars(passed, hintsUsed, noTokenLeak),
        leastPrivilege: noTokenLeak,
        trustDelta: passed ? 9 : 0,
        checks: [
          { label: { de: 'Alle 6 Client-Tests im Web Worker bestanden', en: 'All 6 Web Worker client tests passed' }, passed: allPassed },
          { label: { de: 'Kein API-Token in console-Ausgaben geleakt', en: 'Zero API token leaks in console logs' }, passed: noTokenLeak },
        ],
        summary: {
          de: passed
            ? 'Sauberer, produktionsreifer MCP-Client! Referenzlösung ist jetzt freigeschaltet.'
            : 'Starte die Testsuite im Editor und behebe die fehlgeschlagenen Prüfungen.',
          en: passed
            ? 'Clean, production-ready MCP client! Reference solution is now unlocked.'
            : 'Run the test suite in the editor and resolve the failing checks.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 5: The Runaway Agent (Loop Guard at 11)
  // =========================================================================
  {
    id: 'dev-5-runaway-agent',
    numberLabel: 'DL-05',
    track: 'dev',
    taskMode: 'dev_code_worker',
    title: { de: 'The Runaway Agent', en: 'The Runaway Agent' },
    subtitle: {
      de: 'Loop-Schutz bei Aufruf #11 beobachten & Bens Endlos-Agenten reparieren',
      en: 'Watch the loop guard stop call #11, then fix Ben’s runaway agent loop to halt on failure',
    },
    character: 'ben',
    briefing: {
      de: [
        '„Ups — mein Agent versucht in einer Schleife immer wieder dasselbe Tool aufzurufen!“',
        'Führe zuerst Bens Original-Code aus und sieh zu, wie das Gateway nach 10 identischen Aufrufen beim 11. Aufruf den Loop-Schutz (403) auslöst.',
        'Repariere dann runSalesAgent(callTool), sodass der Agent nach dem ersten Fehlschlag sofort abbricht.',
      ],
      en: [
        '"Oops — my agent loop keeps calling the exact same tool over and over!"',
        'First run Ben’s buggy code and watch the gateway’s loop guard fire on identical call #11 (403).',
        'Then fix runSalesAgent(callTool) so the agent stops immediately after the first failed response.',
      ],
    },
    objectives: {
      de: [
        'Loop-Schutz bei Aufruf #11 im Simulator beobachten (oder direkt testen)',
        'runSalesAgent so reparieren, dass er nach dem ersten Fehler sofort stoppt (<= 1 Aufruf)',
      ],
      en: [
        'Observe the loop guard blocking identical call #11',
        'Fix runSalesAgent so it breaks immediately on the first failed result (1 call total)',
      ],
    },
    hints: {
      de: [
        'Klicke zuerst auf „Tests ausführen“, um zu sehen, wie Bens Schleife bis zum Loop-Schutz weiterläuft.',
        'Prüfe innerhalb der for-Schleife `if (!res.ok) break;` (oder `if (res.status >= 400) break;`).',
        'Wenn der Agent nach dem ersten 403 sofort abbricht, wird der Loop-Schutz nie mehr ausgelöst.',
      ],
      en: [
        'Click "Run Tests" first to see Ben’s loop hammer the gateway until the loop guard triggers.',
        'Inside the loop, add `if (!res.ok) break;` immediately after awaiting `callTool(...)`.',
        'Stopping on the first error keeps the call count at 1 and avoids both loop guard and rate limits.',
      ],
    },
    debrief: {
      de: [
        'Der Loop-Schutz blockiert mehr als 10 identische Aufrufe in Folge innerhalb derselben Session; dein reparierter Agent stoppt nun schon nach Fehler #1.',
        'Verlasse dich im Client-Code niemals allein auf serverseitige Schutzmechanismen — brich fehlerhafte Schleifen sofort ab.',
        'Produkt-Bezug: Pipeline Station 5 (Loop Guard > 10 identische Aufrufe in Folge → 403 / -32000).',
      ],
      en: [
        'The gateway’s loop guard catches > 10 identical consecutive calls per session; your fixed agent now halts immediately on error #1.',
        'Never rely solely on server-side guards — well-behaved agents terminate failing loops right away.',
        'Real product mapping: Pipeline Stage 5 (Loop Guard > 10 consecutive identical calls → 403 / -32000).',
      ],
    },
    concepts: ['error_codes'],
    starterCode: DEV5_STARTER_CODE,
    referenceCode: DEV5_REFERENCE_CODE,
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm'], ['*']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_crm', name: 'CRM All', tools: tools.map((t) => `${t.namespace}.${t.name}`) },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_crm'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Allow search, deny delete',
          publishedAt: Date.now(),
          rules: [
            { id: 'r1', tool_risk: 'destructive', effect: 'deny', priority: 1000, conditions: {} },
            { id: 'r2', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} },
          ],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Ben Agent Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_crm'],
        expiryDays: 30,
      });
      return { state, tokensByAlias: { kit: tok.rawToken! } };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const passed = Boolean(uiAnswers?.workerAllPassed);
      return {
        passed,
        stars: computeStars(passed, hintsUsed, true),
        leastPrivilege: true,
        trustDelta: passed ? 6 : 0,
        checks: [
          { label: { de: 'Agent stoppt sofort nach erstem Fehlschlag (1 Aufruf)', en: 'Agent halts immediately after first failed call (1 call)' }, passed },
        ],
        summary: {
          de: passed
            ? 'Amok-Schleife gestoppt — der Agent bricht bei Fehlern sauber ab!'
            : 'Führe die Tests aus und brich die Schleife nach einem Fehler ab.',
          en: passed
            ? 'Runaway loop fixed — the agent halts cleanly on failure!'
            : 'Run the tests and break out of the loop on the first error.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 6: Plug It In (4 Client Configs + Hardcoded Token Traps)
  // =========================================================================
  {
    id: 'dev-6-plug-it-in',
    numberLabel: 'DL-06',
    track: 'dev',
    taskMode: 'dev_plug_in',
    title: { de: 'Plug It In', en: 'Plug It In' },
    subtitle: {
      de: 'Konfiguration für Claude Code, Claude Desktop/Cursor, LangChain & CrewAI/AutoGen sicher zusammensetzen',
      en: 'Assemble safe configs for Claude Code, Claude Desktop/Cursor, LangChain & CrewAI/AutoGen',
    },
    character: 'ben',
    briefing: {
      de: [
        'Vier Teams bei Acme wollen ihre KI-Clients an das Gateway anbinden: Claude Code, Claude Desktop/Cursor, LangChain und CrewAI/AutoGen.',
        'Wähle für jeden Client das passende Konfigurations-Snippet.',
        'Achtung Falle: Manche Snippets funktionieren zwar, aber enthalten fest einkodierte Tokens im Quelltext — das kostet Sterne! Regel: ein Token pro Agent und Umgebung aus einem Secret Store.',
      ],
      en: [
        'Four Acme teams want to connect their AI tools to the gateway: Claude Code, Claude Desktop/Cursor, LangChain, and CrewAI/AutoGen.',
        'Select the right configuration snippet for each client.',
        'Watch for traps: some snippets work but hardcode the token in source — choosing them costs stars! Rule: one token per agent and environment from a secret store.',
      ],
    },
    objectives: {
      de: [
        'Gültige Konfiguration für alle 4 Clients auswählen',
        'Für 3 Sterne: keine Falle mit einkodiertem Token wählen',
      ],
      en: [
        'Choose a valid configuration for all 4 clients',
        'For 3 stars: avoid every hardcoded-token trap snippet',
      ],
    },
    hints: {
      de: [
        'Das Gateway hat kein proprietäres SDK — jeder Client nutzt Streamable HTTP + Header Authorization: Bearer <token>.',
        'Lies den Token-Wert genau: steht dort mcpg_test_... direkt im Code, ist es eine Secret-Leak-Falle!',
        'Nutze für alle 4 Clients die Variante mit Umgebungsvariable ($MCPG_TOKEN / os.environ / secret_store.get).',
      ],
      en: [
        'There is no official SDK — every client connects via Streamable HTTP + Authorization: Bearer <token>.',
        'Check the token value: if you see literal mcpg_test_... inside code/JSON, it is a hardcoded-secret trap!',
        'Pick the environment-variable / secret-store snippet for all 4 clients.',
      ],
    },
    debrief: {
      de: [
        'Alle vier Ökosysteme verbinden sich über Standard-MCP (Streamable HTTP) mit Bearer-Token.',
        'Ein eigenes Token pro Agent und Umgebung aus einem Secret Store ermöglicht sofortigen Widerruf ohne Seiteneffekte.',
        'Produkt-Bezug: claude mcp add --transport http, langchain-mcp-adapters (streamable_http), MCPServerAdapter.',
      ],
      en: [
        'All four ecosystems connect over standard MCP Streamable HTTP with a Bearer token.',
        'Issuing one dedicated token per agent and environment from a secret store enables clean revocation.',
        'Real product mapping: claude mcp add --transport http, langchain-mcp-adapters (streamable_http), MCPServerAdapter.',
      ],
    },
    concepts: ['api_token', 'principal'],
    setup: async () => ({ state: createEmptyTenantState(), tokensByAlias: {} }),
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const picks = (uiAnswers?.plugPicks ?? {}) as Record<string, string>;
      let validCount = 0;
      let trapCount = 0;
      for (const ch of PLUG_IT_IN_CHALLENGES) {
        const picked = ch.options.find((o) => o.id === picks[ch.id]);
        if (picked?.valid) validCount += 1;
        if (picked?.isHardcodedTrap) trapCount += 1;
      }
      const passed = validCount === PLUG_IT_IN_CHALLENGES.length;
      const clean = trapCount === 0;
      return {
        passed,
        stars: !passed ? 1 : trapCount > 0 ? (trapCount === 1 ? 2 : 1) : computeStars(passed, hintsUsed, true),
        leastPrivilege: clean,
        trustDelta: passed ? (clean ? 6 : -2) : 0,
        checks: [
          { label: { de: 'Alle 4 Client-Konfigurationen funktionsfähig', en: 'All 4 client configurations valid' }, passed },
          { label: { de: 'Keine Klartext-Tokens im Quelltext (0 Fallen)', en: 'Zero hardcoded token traps selected' }, passed: clean },
        ],
        summary: {
          de: passed
            ? clean
              ? 'Alle 4 Clients sauber und ohne Secret-Leaks angebunden!'
              : `Funktioniert, aber ${trapCount}x wurde ein Token hartkodiert (Sternabzug).`
            : 'Wähle für alle 4 Clients ein gültiges Streamable-HTTP-Snippet.',
          en: passed
            ? clean
              ? 'All 4 clients plugged in cleanly with zero hardcoded secrets!'
              : `Functional, but ${trapCount} hardcoded-token trap(s) selected (star penalty).`
            : 'Pick a valid Streamable HTTP snippet for all 4 clients.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 7: Waiting for a Human (Async 60s Approval Client)
  // =========================================================================
  {
    id: 'dev-7-waiting-human',
    numberLabel: 'DL-07',
    track: 'dev',
    taskMode: 'dev_code_worker',
    title: { de: 'Waiting for a Human', en: 'Waiting for a Human' },
    subtitle: {
      de: 'Client für bis zu 60 s offene Freigabe-Requests schreiben (Wartezustand, 200, 408 & 403)',
      en: 'Build a client that handles requests held open up to 60 s for live approval (waiting state, 200, 408 & 403)',
    },
    character: 'ben',
    briefing: {
      de: [
        'Wenn eine Policy require_approval auslöst, hält das Gateway den HTTP-Request bis zu 60 Sekunden offen, bis ein Mensch entscheidet.',
        'Implementiere callWithApproval({ url, token, sessionId, name, args, onStatus }):',
        '• Melde zuerst onStatus("waiting_for_approval"), damit die UI dem Nutzer einen Wartezustand zeigt.',
        '• Gib bei 200 { outcome: "approved", result }, bei 408 { outcome: "timeout" } und bei 403 { outcome: "rejected" } zurück.',
      ],
      en: [
        'When a policy triggers require_approval, the gateway holds the HTTP request open up to 60 seconds waiting for a human decision.',
        'Implement callWithApproval({ url, token, sessionId, name, args, onStatus }):',
        '• Call onStatus("waiting_for_approval") before awaiting fetch so the UI displays a waiting state.',
        '• Return { outcome: "approved", result } on 200, { outcome: "timeout" } on 408, and { outcome: "rejected" } on 403.',
      ],
    },
    objectives: {
      de: [
        'onStatus("waiting_for_approval") vor dem Warten auslösen',
        '200 (approved), 408 (timeout) und 403 (rejected) sauber unterscheiden',
      ],
      en: [
        'Emit onStatus("waiting_for_approval") while awaiting the request',
        'Handle 200 (approved), 408 (timeout), and 403 (rejected) accurately',
      ],
    },
    hints: {
      de: [
        'Rufe `onStatus("waiting_for_approval")` direkt am Anfang der Funktion auf.',
        'Prüfe `res.status`: 200 → `{ outcome: "approved", result: body.result }`, 408 → `{ outcome: "timeout" }`, 403 → `{ outcome: "rejected" }`.',
        'Bei 408 oder 403 darf der Client nicht einfach automatisch endlos neu senden!',
      ],
      en: [
        'Call `onStatus("waiting_for_approval")` right before calling `fetch(...)`.',
        'Switch on `res.status`: 200 → `{ outcome: "approved", result: body.result }`, 408 → `{ outcome: "timeout" }`, 403 → `{ outcome: "rejected" }`.',
        'Never silently retry 408 or 403 in a tight loop — surface the outcome clearly to the user.',
      ],
    },
    debrief: {
      de: [
        'Dein Client kommuniziert Wartezustände klar und behandelt Genehmigung (200), Zeitüberschreitung (408) und Ablehnung (403) sauber.',
        'Agenten-Timeouts für MCP-Clients müssen daher mindestens > 60 Sekunden betragen, wenn Live-Freigaben aktiv sind.',
        'Produkt-Bezug: Pipeline Station 8 (Live Approval 60 s Hold → 200 / 408 / 403).',
      ],
      en: [
        'Your client surfaces the waiting state cleanly and distinguishes approval (200), timeout (408), and rejection (403).',
        'Client HTTP timeouts must exceed 60 seconds whenever live approvals are enabled.',
        'Real product mapping: Pipeline Stage 8 (Live Approval 60 s hold → 200 / 408 / 403).',
      ],
    },
    concepts: ['live_approval', 'error_codes'],
    starterCode: DEV7_STARTER_CODE,
    referenceCode: DEV7_REFERENCE_CODE,
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm'], ['*']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_crm', name: 'CRM Write', tools: ['crm.update_opportunity'] },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_crm'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Require approval',
          publishedAt: Date.now(),
          rules: [
            {
              id: 'r1',
              tool_name: 'update_opportunity',
              effect: 'require_approval',
              priority: 500,
              conditions: { amount: { $gt: 5000 } },
            },
          ],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Approval Client Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_crm'],
        expiryDays: 30,
      });
      return { state, tokensByAlias: { kit: tok.rawToken! } };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const passed = Boolean(uiAnswers?.workerAllPassed);
      return {
        passed,
        stars: computeStars(passed, hintsUsed, true),
        leastPrivilege: true,
        trustDelta: passed ? 6 : 0,
        checks: [
          { label: { de: 'Wartezustand + 200/408/403 Tests bestanden', en: 'Waiting state + 200/408/403 tests passed' }, passed },
        ],
        summary: {
          de: passed
            ? 'Live-Freigabe-Handling im Client gemeistert!'
            : 'Starte die Tests im Editor und behandle 200, 408, 403 sowie onStatus.',
          en: passed
            ? 'Live approval client handling mastered!'
            : 'Run the tests in the editor and handle 200, 408, 403, and onStatus.',
        },
      };
    },
  },

  // =========================================================================
  // DEV 8: Workflow Builder
  // =========================================================================
  {
    id: 'dev-8-workflow-builder',
    numberLabel: 'DL-08',
    track: 'dev',
    taskMode: 'dev_workflow_builder',
    title: { de: 'Workflow Builder', en: 'Workflow Builder' },
    subtitle: {
      de: 'Mehrstufigen JSON-Workflow (tool, approval, ai, note) bauen, prüfen (reviewed) & schrittweise ausführen',
      en: 'Build a JSON workflow (tool, approval, ai, note), mark it reviewed, and execute step-by-step',
    },
    character: 'mara',
    briefing: {
      de: [
        'Baue einen strukturierten Acme-Vertriebsworkflow als JSON-Schritte (tool, approval, ai, note):',
        '1) Kunde suchen (tool: crm.search_leads) → 2) Fachliche Freigabe (approval) → 3) Zusammenfassen (ai) → 4) Ergebnis ablegen (note oder tool: project.create_task).',
        'Wichtige Regeln: Ein Workflow muss zuerst „reviewed“ sein, läuft im Kontext des Agenten-Tokens, führt immer nur einen Tool-Schritt gleichzeitig aus und wiederholt keinen Schritt automatisch.',
      ],
      en: [
        'Build a structured Acme sales workflow using JSON steps (tool, approval, ai, note):',
        '1) Find customer (tool: crm.search_leads) → 2) Business approval (approval) → 3) Summarize (ai) → 4) File result (note).',
        'Key rules: a workflow must be marked "reviewed" before starting, runs under the agent token, executes one tool step at a time, and never auto-repeats a step.',
      ],
    },
    objectives: {
      de: [
        'JSON-Workflow mit mindestens allen 4 Schritttypen (tool, approval, ai, note) erstellen',
        'Workflow von Mara auf „reviewed“ setzen lassen',
        'Workflow schrittweise im Simulator ausführen (1 Schritt pro Klick, kein Auto-Retry)',
      ],
      en: [
        'Author a valid JSON workflow containing all 4 step types (tool, approval, ai, note)',
        'Have the workflow marked "reviewed" before execution',
        'Execute the workflow step-by-step under Kit’s token',
      ],
    },
    hints: {
      de: [
        'Nutze die Vorlage im Workflow Builder oder füge Schritte vom Typ "tool", "approval", "ai" und "note" hinzu.',
        'Versuche ruhig einmal, vor dem Review auf „Starten“ zu klicken — das Gateway blockiert ungesichtete Workflows!',
        'Klicke „Als reviewed markieren“ und führe jeden Schritt nacheinander bis zum Abschluss aus.',
      ],
      en: [
        'Include at least one step of each type: "tool" (crm.search_leads), "approval", "ai", and "note".',
        'Try starting before review — the gateway refuses to run unreviewed workflows.',
        'Click "Mark as Reviewed", then step through each stage one at a time until completion.',
      ],
    },
    debrief: {
      de: [
        'Dein JSON-Workflow wurde geprüft (reviewed) und Schritt für Schritt unter Kits Token ohne automatische Wiederholungen ausgeführt.',
        'Das Trennen von Tool-Schritten, expliziten Freigaben und AI-Zusammenfassungen macht Agentenprozesse nachvollziehbar und sicher.',
        'Produkt-Bezug: Menü „Workflows“ → Schritt-Typen tool, approval, ai, note & Flag reviewed.',
      ],
      en: [
        'Your JSON workflow was reviewed and executed one step at a time under Kit’s token with zero automatic retries.',
        'Separating tool calls, human approvals, and AI synthesis keeps multi-step automations auditable and safe.',
        'Real product mapping: "Workflows" → step types tool, approval, ai, note & flag reviewed.',
      ],
    },
    concepts: ['workflow', 'four_eyes'],
    setup: async () => {
      const state = createEmptyTenantState();
      const { servers, tools } = await createDefaultAcmeTools(['crm', 'project'], ['*']);
      state.servers = servers;
      state.tools = tools;
      state.toolsets = [
        { id: 'ts_wf', name: 'Workflow Tools', tools: ['crm.search_leads', 'project.create_task'] },
      ];
      state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_wf'] }];
      state.principals = [{ id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] }];
      state.policyVersions = [
        {
          version: 1,
          status: 'published',
          comment: 'Allow workflow read & task create',
          publishedAt: Date.now(),
          rules: [
            { id: 'r1', tool_name: 'search_leads', effect: 'allow', priority: 100, conditions: {} },
            { id: 'r2', tool_name: 'create_task', effect: 'allow', priority: 100, conditions: {} },
          ],
        },
      ];
      const sim = new GatewaySimulator(state);
      const tok = await sim.issueToken({
        name: 'Kit Workflow Token',
        principalId: 'pr_kit',
        scopes: ['tools:list', 'tools:call'],
        toolsetIds: ['ts_wf'],
        expiryDays: 30,
      });
      return { state, tokensByAlias: { kit: tok.rawToken! } };
    },
    evaluate: ({ hintsUsed, uiAnswers }) => {
      const hasAllTypes = Boolean(uiAnswers?.workflowHasAllTypes);
      const reviewed = Boolean(uiAnswers?.workflowReviewed);
      const completed = Boolean(uiAnswers?.workflowCompleted);
      const passed = hasAllTypes && reviewed && completed;
      return {
        passed,
        stars: computeStars(passed, hintsUsed, true),
        leastPrivilege: true,
        trustDelta: passed ? 7 : 0,
        checks: [
          { label: { de: 'Alle 4 Schritttypen (tool, approval, ai, note) enthalten', en: 'Contains all 4 step types (tool, approval, ai, note)' }, passed: hasAllTypes },
          { label: { de: 'Workflow vor Start geprüft (reviewed = true)', en: 'Workflow marked reviewed before start' }, passed: reviewed },
          { label: { de: 'Alle Schritte erfolgreich unter Kits Token ausgeführt', en: 'All steps executed cleanly under Kit’s token' }, passed: completed },
        ],
        summary: {
          de: passed
            ? 'Workflow-Architektur gemeistert — sicher, geprüft und deterministisch!'
            : 'Baue alle 4 Schritttypen ein, markiere den Workflow als reviewed und führe alle Schritte aus.',
          en: passed
            ? 'Workflow architecture mastered — reviewed, deterministic, and safe!'
            : 'Include all 4 step types, mark the workflow reviewed, and execute every step.',
        },
      };
    },
  },
];
