import { GatewayHttpRequest, GatewayHttpResponse } from './types';

export interface WorkerLogEntry {
  level: 'log' | 'warn' | 'error';
  message: string;
}

export interface WorkerTestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface WorkerRunOutcome {
  ok: boolean;
  error?: string;
  timedOut?: boolean;
  logs: WorkerLogEntry[];
  tests: WorkerTestResult[];
  fetchCount: number;
}

/**
 * Strips light TypeScript annotations so player TypeScript code can run
 * cleanly inside a sandboxed browser Web Worker without eval on main thread.
 * Carefully avoids touching JavaScript object literal properties like { method: 'POST' }.
 */
export function transpileSimpleTs(code: string): string {
  const TS_TYPE =
    '(?:Record<[^>]+>|Promise<[^>]+>|Array<[^>]+>|string|number|boolean|any|unknown|void|never|null|undefined|object)(?:\\[\\])*(?:\\s*\\|\\s*(?:Record<[^>]+>|Promise<[^>]+>|Array<[^>]+>|string|number|boolean|any|unknown|void|never|null|undefined|object)(?:\\[\\])*)*';

  return code
    // Strip interface/type declarations
    .replace(/^\s*(?:export\s+)?interface\s+\w+\s*\{[^}]*\}/gm, '')
    .replace(/^\s*(?:export\s+)?type\s+\w+\s*=\s*[^;]+;/gm, '')
    // Strip export keywords
    .replace(/\bexport\s+(async\s+)?function\b/g, '$1function')
    .replace(/\bexport\s+(const|let|var)\b/g, '$1')
    // Strip variable type annotations: let x: string | null = ...
    .replace(new RegExp(`\\b(const|let|var)\\s+(\\w+)\\s*:\\s*${TS_TYPE}`, 'g'), '$1 $2')
    // Strip function return type annotations: ): Promise<any> { or ): string =>
    .replace(new RegExp(`\\)\\s*:\\s*${TS_TYPE}\\s*(?=\\{|=>)`, 'g'), ') ')
    // Strip simple parameter type annotations ONLY for known TS types: (a: string, b?: number)
    .replace(new RegExp(`([,(]\\s*\\w+)\\??\\s*:\\s*${TS_TYPE}(?=\\s*[,)=])`, 'g'), '$1')
    // Strip destructured parameter inline type annotation: ({ a, b }: { ... })
    .replace(/(\}\s*):\s*\{[^}]*\}(?=\s*[,)])/g, '$1')
    // Strip `as Type` assertions
    .replace(new RegExp(`\\s+as\\s+${TS_TYPE}`, 'g'), '');
}

export async function runCodeInSandboxWorker(params: {
  playerCode: string;
  testHarnessCode: string;
  fetchHandler: (url: string, init: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
    status: number;
    headers: Record<string, string>;
    bodyText: string;
  }>;
  timeoutMs?: number;
}): Promise<WorkerRunOutcome> {
  const timeoutMs = params.timeoutMs ?? 8000;
  const compiledPlayer = transpileSimpleTs(params.playerCode);
  const logs: WorkerLogEntry[] = [];
  let fetchCount = 0;

  const workerScript = `
    const __pendingFetches = new Map();
    let __fetchSeq = 1;

    function __emitLog(level, args) {
      const msg = args.map(a => {
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a); } catch { return String(a); }
      }).join(' ');
      self.postMessage({ type: 'log', level, message: msg });
    }

    const console = {
      log: (...args) => __emitLog('log', args),
      info: (...args) => __emitLog('log', args),
      warn: (...args) => __emitLog('warn', args),
      error: (...args) => __emitLog('error', args),
    };

    function fetch(url, init = {}) {
      return new Promise((resolve, reject) => {
        const id = __fetchSeq++;
        __pendingFetches.set(id, { resolve, reject });
        const normalizedHeaders = {};
        if (init && init.headers) {
          if (typeof init.headers.forEach === 'function') {
            init.headers.forEach((v, k) => { normalizedHeaders[k] = String(v); });
          } else {
            for (const [k, v] of Object.entries(init.headers)) {
              normalizedHeaders[k] = String(v);
            }
          }
        }
        self.postMessage({
          type: 'fetch',
          id,
          url: String(url),
          init: {
            method: (init && init.method) || 'GET',
            headers: normalizedHeaders,
            body: init && init.body !== undefined ? String(init.body) : undefined,
          }
        });
      });
    }

    function sleep(ms) {
      // Accelerated timer inside training sandbox so Retry-After: 60 tests finish quickly
      const scaled = Math.min(Math.max(Number(ms) || 0, 0), 120);
      return new Promise(r => setTimeout(r, scaled));
    }

    const __origSetTimeout = self.setTimeout;
    self.setTimeout = function(fn, ms, ...rest) {
      const scaled = Math.min(Math.max(Number(ms) || 0, 0), 120);
      return __origSetTimeout(fn, scaled, ...rest);
    };

    self.onmessage = async (event) => {
      const data = event.data;
      if (data.type === 'fetch_response') {
        const pending = __pendingFetches.get(data.id);
        if (pending) {
          __pendingFetches.delete(data.id);
          const hdrs = data.headers || {};
          const lowerMap = {};
          for (const [k, v] of Object.entries(hdrs)) {
            lowerMap[k.toLowerCase()] = v;
          }
          pending.resolve({
            ok: data.status >= 200 && data.status < 300,
            status: data.status,
            headers: {
              get: (name) => lowerMap[String(name).toLowerCase()] ?? null,
              entries: () => Object.entries(hdrs),
            },
            text: async () => data.bodyText ?? '',
            json: async () => JSON.parse(data.bodyText || 'null'),
          });
        }
        return;
      }
      if (data.type === 'run') {
        try {
          const results = [];
          const runTest = async (name, fn) => {
            try {
              await fn();
              results.push({ name, passed: true, detail: 'OK' });
            } catch (err) {
              results.push({ name, passed: false, detail: err && err.message ? err.message : String(err) });
            }
          };
          const assert = (cond, msg) => {
            if (!cond) throw new Error(msg || 'Assertion failed');
          };

          ${compiledPlayer}

          ${params.testHarnessCode}

          self.postMessage({ type: 'done', ok: true, tests: results });
        } catch (err) {
          self.postMessage({
            type: 'done',
            ok: false,
            error: err && err.message ? err.message : String(err),
            tests: [],
          });
        }
      }
    };
  `;

  const blob = new Blob([workerScript], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  return new Promise<WorkerRunOutcome>((resolve) => {
    const worker = new Worker(blobUrl);
    let settled = false;

    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: false,
        timedOut: true,
        error: `Worker execution timed out after ${timeoutMs}ms.`,
        logs,
        tests: [],
        fetchCount,
      });
    }, timeoutMs);

    worker.onmessage = async (ev) => {
      const msg = ev.data;
      if (msg.type === 'log') {
        logs.push({ level: msg.level, message: msg.message });
      } else if (msg.type === 'fetch') {
        fetchCount += 1;
        try {
          const res = await params.fetchHandler(msg.url, msg.init);
          if (!settled) {
            worker.postMessage({
              type: 'fetch_response',
              id: msg.id,
              status: res.status,
              headers: res.headers,
              bodyText: res.bodyText,
            });
          }
        } catch (err) {
          if (!settled) {
            worker.postMessage({
              type: 'fetch_response',
              id: msg.id,
              status: 503,
              headers: { 'Content-Type': 'application/json' },
              bodyText: JSON.stringify({ error: String(err) }),
            });
          }
        }
      } else if (msg.type === 'done') {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve({
          ok: Boolean(msg.ok),
          error: msg.error,
          logs,
          tests: msg.tests ?? [],
          fetchCount,
        });
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve({
        ok: false,
        error: err.message || 'Syntax or runtime error in worker.',
        logs,
        tests: [],
        fetchCount,
      });
    };

    worker.postMessage({ type: 'run' });
  });
}

export function createSimulatorFetchAdapter(
  handleRequest: (req: GatewayHttpRequest) => Promise<GatewayHttpResponse>,
  overrides?: {
    onRequest?: (req: GatewayHttpRequest, count: number) => Promise<GatewayHttpResponse | null>;
  }
) {
  let count = 0;
  return async (
    _url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string }
  ) => {
    count += 1;
    const req: GatewayHttpRequest = {
      method: init.method ?? 'POST',
      headers: init.headers ?? {},
      rawBody: init.body,
      approvalTimeoutMs: 120,
    };
    const custom = overrides?.onRequest ? await overrides.onRequest(req, count) : null;
    const res = custom ?? (await handleRequest(req));
    return {
      status: res.status,
      headers: res.headers,
      bodyText: res.body === null || res.body === undefined ? '' : JSON.stringify(res.body),
    };
  };
}
