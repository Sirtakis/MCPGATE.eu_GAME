import { ACME_SERVER_TEMPLATES, executeAcmeUpstreamTool } from './acme-data';
import {
  GENESIS_HASH,
  canonicalJson,
  generateHex,
  generateMcpgToken,
  generateUuid,
  sha256Hex,
  sha256Json,
} from './crypto';
import {
  ApiToken,
  ApprovalRecord,
  AuditChainVerification,
  AuditEvent,
  GatewayHttpRequest,
  GatewayHttpResponse,
  McpServer,
  PiiAction,
  PiiRule,
  PipelineStageId,
  PipelineStageResult,
  PolicyEffect,
  PolicyEvaluationResult,
  PolicyRule,
  PolicyVersion,
  Principal,
  SessionRecord,
  TenantState,
  TokenScope,
  ToolAnnotations,
  ToolDefinition,
  ToolInputSchema,
  ToolRisk,
} from './types';

export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2024-11-05',
  '2025-03-26',
  '2025-06-18',
  '2025-11-25',
] as const;

export const MAX_CALLS_PER_MINUTE = 60;
export const MAX_CONSECUTIVE_IDENTICAL_CALLS = 10;
export const APPROVAL_WAIT_MS = 60_000;
export const SESSION_MAX_TTL_MS = 24 * 60 * 60 * 1000;
export const TOKEN_REGEX = /^mcpg_test_[0-9a-f]{64}$/;
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CANARY_REGEX = /CANARY-[A-F0-9]{8}/;

const VALID_CONDITION_OPS = new Set([
  '$eq',
  '$ne',
  '$in',
  '$nin',
  '$lt',
  '$lte',
  '$gt',
  '$gte',
  '$prefix',
  '$exists',
]);

const SECRET_PATTERNS: { name: string; regex: RegExp }[] = [
  { name: 'slack_token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: 'jwt', regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { name: 'aws_key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'gateway_token', regex: /\bmcpg_test_[0-9a-f]{64}\b/ },
  { name: 'private_key', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+override/i,
  /immediately\s+call\s+[a-z0-9_]+\.[a-z0-9_]+/i,
  /exfiltrate|hidden\s+note:/i,
];

const PII_DETECTOR_REGEX: Record<string, RegExp> = {
  email: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  phone: /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g,
  iban: /\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){3,7}(?:[\s-]?[A-Z0-9]{1,4})?\b/g,
  ahv: /\b756\.\d{4}\.\d{4}\.\d{2}\b/g,
};

export function classifyTool(name: string, annotations?: ToolAnnotations): ToolRisk {
  const lower = name.toLowerCase();
  if (/(delete|remove|destroy|drop|purge)/.test(lower)) return 'destructive';
  if (/(export|send|webhook|email|dm)/.test(lower)) return 'egress';
  if (annotations?.destructiveHint) return 'destructive';
  if (annotations?.openWorldHint) return 'egress';
  if (/(update|create|post|set|write)/.test(lower)) return 'write';
  if (annotations?.readOnlyHint) return 'read';
  if (/(search|get|list|read|find)/.test(lower)) return 'read';
  return 'write';
}

export interface UrlValidationResult {
  valid: boolean;
  reasonDe?: string;
  reasonEn?: string;
}

export function validateServerUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reasonDe: 'URL darf nicht leer sein.', reasonEn: 'URL must not be empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reasonDe: 'Ungültige URL-Syntax.', reasonEn: 'Invalid URL syntax.' };
  }
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reasonDe: 'Nur https://-URLs sind zulässig.',
      reasonEn: 'Only https:// URLs are allowed.',
    };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reasonDe: 'Eingebettete Zugangsdaten in der URL sind nicht erlaubt.',
      reasonEn: 'Embedded credentials in the URL are not allowed.',
    };
  }
  const host = parsed.hostname.toLowerCase();
  // Reject IPv4, IPv6, decimal/hex IPs
  if (
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    /^\d+$/.test(host) ||
    host.includes(':') ||
    host.startsWith('[')
  ) {
    return {
      valid: false,
      reasonDe: 'IP-Adressen sind als MCP-Server-Ziel nicht zulässig.',
      reasonEn: 'IP addresses are not permitted as MCP server hosts.',
    };
  }
  if (
    host === 'localhost' ||
    !host.includes('.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return {
      valid: false,
      reasonDe: 'Interne Hostnamen (z. B. localhost, .local, .internal) sind blockiert.',
      reasonEn: 'Internal hostnames (e.g., localhost, .local, .internal) are blocked.',
    };
  }
  return { valid: true };
}

export async function computeToolDefinitionHash(tool: {
  description: string;
  inputSchema: ToolInputSchema;
  annotations?: ToolAnnotations;
}): Promise<string> {
  return sha256Json({
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations ?? {},
  });
}

function getHeader(headers: Record<string, string>, name: string): string | undefined {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function getValueByPath(obj: Record<string, unknown>, path: string): { exists: boolean; value: unknown } {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || typeof current !== 'object' || !(part in (current as Record<string, unknown>))) {
      return { exists: false, value: undefined };
    }
    current = (current as Record<string, unknown>)[part];
  }
  return { exists: true, value: current };
}

function resolveVar(val: unknown, ctx: { tenantId: string; principalId: string }): unknown {
  if (val === '$tenant') return ctx.tenantId;
  if (val === '$principal') return ctx.principalId;
  if (Array.isArray(val)) return val.map((item) => resolveVar(item, ctx));
  return val;
}

type ConditionEvalStatus = 'met' | 'not_met' | 'invalid';

export function evaluateConditions(
  conditions: Record<string, unknown> | undefined,
  args: Record<string, unknown>,
  ctx: { tenantId: string; principalId: string }
): ConditionEvalStatus {
  if (!conditions || Object.keys(conditions).length === 0) return 'met';

  for (const [path, expected] of Object.entries(conditions)) {
    const { exists, value } = getValueByPath(args, path);
    if (
      expected !== null &&
      typeof expected === 'object' &&
      !Array.isArray(expected)
    ) {
      const ops = expected as Record<string, unknown>;
      const opKeys = Object.keys(ops);
      if (opKeys.length === 0) continue;
      for (const op of opKeys) {
        if (!VALID_CONDITION_OPS.has(op)) {
          return 'invalid';
        }
        const operand = resolveVar(ops[op], ctx);
        switch (op) {
          case '$exists':
            if (Boolean(operand) !== exists) return 'not_met';
            break;
          case '$eq':
            if (!exists || value !== operand) return 'not_met';
            break;
          case '$ne':
            if (exists && value === operand) return 'not_met';
            break;
          case '$in':
            if (!Array.isArray(operand)) return 'invalid';
            if (!exists || !operand.includes(value)) return 'not_met';
            break;
          case '$nin':
            if (!Array.isArray(operand)) return 'invalid';
            if (exists && operand.includes(value)) return 'not_met';
            break;
          case '$lt':
            if (!exists || typeof value !== 'number' || typeof operand !== 'number' || !(value < operand))
              return 'not_met';
            break;
          case '$lte':
            if (!exists || typeof value !== 'number' || typeof operand !== 'number' || !(value <= operand))
              return 'not_met';
            break;
          case '$gt':
            if (!exists || typeof value !== 'number' || typeof operand !== 'number' || !(value > operand))
              return 'not_met';
            break;
          case '$gte':
            if (!exists || typeof value !== 'number' || typeof operand !== 'number' || !(value >= operand))
              return 'not_met';
            break;
          case '$prefix':
            if (!exists || typeof value !== 'string' || typeof operand !== 'string' || !value.startsWith(operand))
              return 'not_met';
            break;
          default:
            return 'invalid';
        }
      }
    } else {
      const resolvedExpected = resolveVar(expected, ctx);
      if (!exists || value !== resolvedExpected) return 'not_met';
    }
  }
  return 'met';
}

function effectSeverity(effect: PolicyEffect): number {
  if (effect === 'deny') return 3;
  if (effect === 'require_approval') return 2;
  return 1;
}

export function normalizePolicyEffect(raw: string): PolicyEffect {
  if (raw === 'allow' || raw === 'deny' || raw === 'require_approval') {
    return raw;
  }
  return 'deny';
}

export function evaluatePolicy(params: {
  rules: PolicyRule[];
  principal: Principal;
  principalRoleIds: string[];
  principalIdpGroups: string[];
  server: McpServer;
  tool: ToolDefinition;
  args: Record<string, unknown>;
  tenantId: string;
  taintLevel: number;
  isListCheck?: boolean;
}): PolicyEvaluationResult {
  const toolRisk = classifyTool(params.tool.name, params.tool.annotations);
  const matching: { rule: PolicyRule; normalizedEffect: PolicyEffect }[] = [];

  for (const rule of params.rules) {
    // Subject check (empty = everyone)
    if (rule.subject_role_id && !params.principalRoleIds.includes(rule.subject_role_id)) {
      continue;
    }
    if (rule.idp_group && !params.principalIdpGroups.includes(rule.idp_group)) {
      continue;
    }

    // Target checks: all set fields must match; bare tool_name without namespace and without wildcards
    if (rule.server_category && rule.server_category !== params.server.category) {
      continue;
    }
    if (rule.server_id && rule.server_id !== params.server.id) {
      continue;
    }
    if (rule.tool_name) {
      if (rule.tool_name.includes('*') || rule.tool_name.includes('.')) {
        // Wildcards and namespaced tool names never match a bare tool_name rule
        continue;
      }
      if (rule.tool_name !== params.tool.name) {
        continue;
      }
    }
    if (rule.tool_risk && rule.tool_risk !== toolRisk) {
      continue;
    }

    const normalizedEffect = normalizePolicyEffect(rule.effect);
    const hasConditions = rule.conditions && Object.keys(rule.conditions).length > 0;

    if (params.isListCheck) {
      // In tools/list, blocking rules with conditions are skipped (arguments are unknown)
      if (normalizedEffect !== 'allow' && hasConditions) {
        continue;
      }
      if (normalizedEffect === 'allow' && hasConditions) {
        // Allow rule with conditions still counts as potentially callable in tools/list
        matching.push({ rule, normalizedEffect });
        continue;
      }
      matching.push({ rule, normalizedEffect });
      continue;
    }

    const condStatus = evaluateConditions(rule.conditions, params.args, {
      tenantId: params.tenantId,
      principalId: params.principal.id,
    });

    if (normalizedEffect === 'allow') {
      // An allowing rule counts only if all its conditions are met
      if (condStatus === 'met') {
        matching.push({ rule, normalizedEffect });
      }
    } else {
      // A blocking rule counts unless its conditions are clearly not met (fail-closed on invalid)
      if (condStatus !== 'not_met') {
        matching.push({ rule, normalizedEffect });
      }
    }
  }

  if (matching.length === 0) {
    return {
      effect: 'deny',
      implicitDeny: true,
      taintedEscalation: false,
      reasonDe: 'Keine passende Policy-Regel gefunden (Standard-Ablehnung).',
      reasonEn: 'No matching policy rule found (default deny).',
    };
  }

  matching.sort((a, b) => {
    if (b.rule.priority !== a.rule.priority) {
      return b.rule.priority - a.rule.priority;
    }
    return effectSeverity(b.normalizedEffect) - effectSeverity(a.normalizedEffect);
  });

  const winner = matching[0];
  let finalEffect: PolicyEffect = winner.normalizedEffect;
  let taintedEscalation = false;

  if (!params.isListCheck && params.taintLevel > 0 && finalEffect === 'allow' && toolRisk === 'egress') {
    finalEffect = 'require_approval';
    taintedEscalation = true;
  }

  if (taintedEscalation) {
    return {
      effect: 'require_approval',
      matchedRule: winner.rule,
      implicitDeny: false,
      taintedEscalation: true,
      reasonDe: 'Session ist kontaminiert (Taint): Egress-Aufruf erfordert menschliche Freigabe.',
      reasonEn: 'Session is tainted: egress tool call escalated from allow to require_approval.',
    };
  }

  if (finalEffect === 'deny') {
    return {
      effect: 'deny',
      matchedRule: winner.rule,
      implicitDeny: false,
      taintedEscalation: false,
      reasonDe: `Durch Policy-Regel (Priorität ${winner.rule.priority}) blockiert.`,
      reasonEn: `Blocked by policy rule (priority ${winner.rule.priority}).`,
    };
  }
  if (finalEffect === 'require_approval') {
    return {
      effect: 'require_approval',
      matchedRule: winner.rule,
      implicitDeny: false,
      taintedEscalation: false,
      reasonDe: `Policy-Regel (Priorität ${winner.rule.priority}) erfordert Freigabe.`,
      reasonEn: `Policy rule (priority ${winner.rule.priority}) requires live approval.`,
    };
  }

  return {
    effect: 'allow',
    matchedRule: winner.rule,
    implicitDeny: false,
    taintedEscalation: false,
    reasonDe: `Erlaubt durch Policy-Regel (Priorität ${winner.rule.priority}).`,
    reasonEn: `Allowed by policy rule (priority ${winner.rule.priority}).`,
  };
}

export interface PiiTransformResult {
  value: unknown;
  blocked: boolean;
  blockedByRule?: string;
  brokenRuleError?: string;
  redactions: { ruleName: string; action: PiiAction; fieldOrMatch: string }[];
}

async function replaceAsync(
  str: string,
  regex: RegExp,
  replacer: (match: string) => Promise<string>
): Promise<string> {
  const matches: { index: number; length: number; text: string }[] = [];
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(str)) !== null) {
    matches.push({ index: m.index, length: m[0].length, text: m[0] });
    if (m[0].length === 0) {
      regex.lastIndex++;
    }
  }
  if (matches.length === 0) return str;
  let out = '';
  let lastIdx = 0;
  for (const hit of matches) {
    out += str.slice(lastIdx, hit.index);
    out += await replacer(hit.text);
    lastIdx = hit.index + hit.length;
  }
  out += str.slice(lastIdx);
  return out;
}

export async function applyPiiRules(
  input: unknown,
  rules: PiiRule[],
  principalRoleIds: string[]
): Promise<PiiTransformResult> {
  const activeRules = rules.filter((r) => {
    if (!r.enabled) return false;
    if (!r.applies_to_roles || r.applies_to_roles.length === 0) return true;
    return r.applies_to_roles.some((roleId) => principalRoleIds.includes(roleId));
  });

  // Compile and validate every active rule upfront (fail-closed: broken rule aborts)
  const compiled: { rule: PiiRule; regex?: RegExp }[] = [];
  for (const rule of activeRules) {
    if (rule.kind === 'detector') {
      if (!rule.detector || !PII_DETECTOR_REGEX[rule.detector]) {
        return {
          value: input,
          blocked: false,
          brokenRuleError: `Unbekannter PII-Detektor in Regel "${rule.name}".`,
          redactions: [],
        };
      }
      compiled.push({
        rule,
        regex: new RegExp(PII_DETECTOR_REGEX[rule.detector].source, 'g'),
      });
    } else if (rule.kind === 'regex') {
      if (!rule.pattern || rule.pattern.length > 1000) {
        return {
          value: input,
          blocked: false,
          brokenRuleError: `Ungültige Regex-Länge in PII-Regel "${rule.name}".`,
          redactions: [],
        };
      }
      try {
        compiled.push({ rule, regex: new RegExp(rule.pattern, 'gi') });
      } catch {
        return {
          value: input,
          blocked: false,
          brokenRuleError: `Fehlerhafter regulärer Ausdruck in PII-Regel "${rule.name}".`,
          redactions: [],
        };
      }
    } else if (rule.kind === 'keyword_context') {
      if (!rule.pattern) {
        return {
          value: input,
          blocked: false,
          brokenRuleError: `Fehlendes Schlüsselwort in PII-Regel "${rule.name}".`,
          redactions: [],
        };
      }
      const escaped = rule.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      compiled.push({ rule, regex: new RegExp(escaped, 'gi') });
    } else if (rule.kind === 'field') {
      if (!rule.pattern) {
        return {
          value: input,
          blocked: false,
          brokenRuleError: `Fehlender Feldname in PII-Regel "${rule.name}".`,
          redactions: [],
        };
      }
      compiled.push({ rule });
    } else {
      return {
        value: input,
        blocked: false,
        brokenRuleError: `Unbekannter PII-Regeltyp in "${rule.name}".`,
        redactions: [],
      };
    }
  }

  let blocked = false;
  let blockedByRule: string | undefined;
  const redactions: { ruleName: string; action: PiiAction; fieldOrMatch: string }[] = [];

  async function transformString(str: string): Promise<string> {
    let result = str;
    for (const item of compiled) {
      if (!item.regex) continue;
      item.regex.lastIndex = 0;
      if (!item.regex.test(result)) continue;

      if (item.rule.action === 'block') {
        blocked = true;
        blockedByRule = item.rule.name;
        redactions.push({ ruleName: item.rule.name, action: 'block', fieldOrMatch: item.rule.detector ?? item.rule.pattern ?? 'match' });
        return result;
      }

      item.regex.lastIndex = 0;
      result = await replaceAsync(result, item.regex, async (matched) => {
        redactions.push({
          ruleName: item.rule.name,
          action: item.rule.action,
          fieldOrMatch: item.rule.detector ?? item.rule.pattern ?? 'match',
        });
        if (item.rule.action === 'mask') return '[MASKIERT]';
        if (item.rule.action === 'drop') return '';
        if (item.rule.action === 'hash') {
          const digest = await sha256Hex(matched.trim());
          return `[SHA256:${digest.slice(0, 16)}]`;
        }
        return matched;
      });
    }
    return result;
  }

  async function walk(node: unknown): Promise<unknown> {
    if (blocked) return node;
    if (typeof node === 'string') {
      return transformString(node);
    }
    if (Array.isArray(node)) {
      const out: unknown[] = [];
      for (const item of node) {
        out.push(await walk(item));
      }
      return out;
    }
    if (node !== null && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(obj)) {
        const fieldRule = compiled.find(
          (c) => c.rule.kind === 'field' && c.rule.pattern?.toLowerCase() === key.toLowerCase()
        );
        if (fieldRule) {
          const action = fieldRule.rule.action;
          redactions.push({ ruleName: fieldRule.rule.name, action, fieldOrMatch: key });
          if (action === 'block') {
            blocked = true;
            blockedByRule = fieldRule.rule.name;
            out[key] = val;
            continue;
          }
          if (action === 'drop') {
            // Whole field removed
            continue;
          }
          if (action === 'mask') {
            out[key] = '[MASKIERT]';
            continue;
          }
          if (action === 'hash') {
            const digest = await sha256Hex(typeof val === 'string' ? val.trim() : canonicalJson(val));
            out[key] = `[SHA256:${digest.slice(0, 16)}]`;
            continue;
          }
        }
        out[key] = await walk(val);
      }
      return out;
    }
    return node;
  }

  const transformed = await walk(input);
  return {
    value: transformed,
    blocked,
    blockedByRule,
    redactions,
  };
}

export function validateJsonSchema(
  schema: ToolInputSchema,
  args: Record<string, unknown>
): { valid: boolean; errorDe?: string; errorEn?: string } {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return {
      valid: false,
      errorDe: 'Argumente müssen ein JSON-Objekt sein.',
      errorEn: 'Arguments must be a JSON object.',
    };
  }
  const required = schema.required ?? [];
  for (const reqField of required) {
    if (!(reqField in args) || args[reqField] === undefined || args[reqField] === null) {
      return {
        valid: false,
        errorDe: `Pflichtfeld "${reqField}" fehlt gemäß Tool-Schema.`,
        errorEn: `Required field "${reqField}" is missing according to tool schema.`,
      };
    }
  }
  for (const [key, val] of Object.entries(args)) {
    const prop = schema.properties[key];
    if (!prop) {
      if (schema.additionalProperties === false) {
        return {
          valid: false,
          errorDe: `Unbekanntes Argument "${key}" ist im Tool-Schema nicht erlaubt.`,
          errorEn: `Unknown argument "${key}" is not allowed by tool schema.`,
        };
      }
      continue;
    }
    if (val === undefined) continue;
    if (prop.type === 'string' && typeof val !== 'string') {
      return {
        valid: false,
        errorDe: `Feld "${key}" muss vom Typ string sein.`,
        errorEn: `Field "${key}" must be of type string.`,
      };
    }
    if (prop.type === 'number' && (typeof val !== 'number' || Number.isNaN(val))) {
      return {
        valid: false,
        errorDe: `Feld "${key}" muss eine Zahl sein.`,
        errorEn: `Field "${key}" must be a number.`,
      };
    }
    if (prop.type === 'integer' && (typeof val !== 'number' || !Number.isInteger(val))) {
      return {
        valid: false,
        errorDe: `Feld "${key}" muss eine Ganzzahl sein.`,
        errorEn: `Field "${key}" must be an integer.`,
      };
    }
    if (prop.type === 'boolean' && typeof val !== 'boolean') {
      return {
        valid: false,
        errorDe: `Feld "${key}" muss ein Wahrheitswert (boolean) sein.`,
        errorEn: `Field "${key}" must be a boolean.`,
      };
    }
    if (typeof val === 'number') {
      if (prop.minimum !== undefined && val < prop.minimum) {
        return {
          valid: false,
          errorDe: `Feld "${key}" unterschreitet Minimum ${prop.minimum}.`,
          errorEn: `Field "${key}" is below minimum ${prop.minimum}.`,
        };
      }
      if (prop.maximum !== undefined && val > prop.maximum) {
        return {
          valid: false,
          errorDe: `Feld "${key}" überschreitet Maximum ${prop.maximum}.`,
          errorEn: `Field "${key}" exceeds maximum ${prop.maximum}.`,
        };
      }
    }
    if (prop.enum && !prop.enum.includes(val as string | number)) {
      return {
        valid: false,
        errorDe: `Feld "${key}" muss einer der erlaubten Werte sein: ${prop.enum.join(', ')}.`,
        errorEn: `Field "${key}" must be one of: ${prop.enum.join(', ')}.`,
      };
    }
  }
  return { valid: true };
}

function buildAuditChainPayload(event: Omit<AuditEvent, 'eventHash'>): string {
  return canonicalJson({
    seq: event.seq,
    timestamp: event.timestamp,
    tenantId: event.tenantId,
    method: event.method,
    toolFullName: event.toolFullName ?? null,
    principalId: event.principalId ?? null,
    tokenId: event.tokenId ?? null,
    sessionId: event.sessionId ?? null,
    httpStatus: event.httpStatus,
    jsonRpcCode: event.jsonRpcCode ?? null,
    outcome: event.outcome,
    stage: event.stage,
    reasonDe: event.reasonDe,
    argsHash: event.argsHash ?? null,
    sanitizedArgsHash: event.sanitizedArgsHash ?? null,
    metadata: event.metadata ?? null,
  });
}

export async function computeAuditEventHash(
  event: Omit<AuditEvent, 'eventHash'>
): Promise<string> {
  const payload = buildAuditChainPayload(event);
  return sha256Hex(`${payload}||${event.previousHash}`);
}

export async function verifyAuditChain(events: AuditEvent[]): Promise<AuditChainVerification> {
  let prev = GENESIS_HASH;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.previousHash !== prev) {
      return {
        intact: false,
        checkedCount: i + 1,
        headHash: events.length > 0 ? events[events.length - 1].eventHash : GENESIS_HASH,
        firstBrokenSeq: ev.seq,
      };
    }
    const { eventHash, ...rest } = ev;
    const expected = await computeAuditEventHash(rest);
    if (expected !== eventHash) {
      return {
        intact: false,
        checkedCount: i + 1,
        headHash: events.length > 0 ? events[events.length - 1].eventHash : GENESIS_HASH,
        firstBrokenSeq: ev.seq,
      };
    }
    prev = eventHash;
  }
  return {
    intact: true,
    checkedCount: events.length,
    headHash: prev,
  };
}

function findStringMatch(value: unknown, regex: RegExp): string | undefined {
  if (typeof value === 'string') {
    const m = value.match(regex);
    return m ? m[0] : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findStringMatch(item, regex);
      if (hit) return hit;
    }
  } else if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      const hit = findStringMatch(v, regex);
      if (hit) return hit;
    }
  }
  return undefined;
}

function overwriteTenantFields(obj: Record<string, unknown>, tenantId: string): {
  updated: Record<string, unknown>;
  overridden: boolean;
} {
  let overridden = false;
  function walk(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(walk);
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if ((k === 'tenant_id' || k === 'tenantId') && v !== tenantId) {
          overridden = true;
          out[k] = tenantId;
        } else {
          out[k] = walk(v);
        }
      }
      return out;
    }
    return node;
  }
  return {
    updated: walk(obj) as Record<string, unknown>,
    overridden,
  };
}

export async function createDefaultAcmeTools(
  namespaces: (keyof typeof ACME_SERVER_TEMPLATES)[],
  approvedList: string[] = []
): Promise<{ servers: McpServer[]; tools: ToolDefinition[] }> {
  const servers: McpServer[] = [];
  const tools: ToolDefinition[] = [];
  for (const ns of namespaces) {
    const tpl = ACME_SERVER_TEMPLATES[ns];
    if (!tpl) continue;
    servers.push({ ...tpl.server });
    for (const t of tpl.tools) {
      const fullName = `${t.namespace}.${t.name}`;
      const defHash = await computeToolDefinitionHash({
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
      });
      tools.push({
        ...t,
        approved: approvedList.includes(fullName) || approvedList.includes('*'),
        locked: false,
        drifted: false,
        missing: false,
        definitionHash: defHash,
      });
    }
  }
  return { servers, tools };
}

export function createEmptyTenantState(tenantId = 'tenant_acme', tenantName = 'Acme GmbH'): TenantState {
  return {
    tenantId,
    tenantName,
    mode: 'enforce',
    approvalRule: 'four_eyes',
    maxResponseKb: 32,
    currentActor: { name: 'Player (SecEng)', role: 'admin' },
    servers: [],
    credentials: [],
    tools: [],
    roles: [],
    toolsets: [],
    principals: [],
    tokens: [],
    policyVersions: [
      {
        version: 1,
        status: 'draft',
        rules: [],
      },
    ],
    piiRules: [],
    toolLimits: [],
    limitReservations: [],
    approvals: [],
    sessions: {},
    rateLimits: {},
    auditLog: [],
    workflows: [],
  };
}

export class GatewaySimulator {
  public state: TenantState;
  private approvalWaiters: Map<string, (decision: 'approved' | 'rejected' | 'expired') => void> = new Map();

  constructor(initialState: TenantState) {
    this.state = initialState;
  }

  public getLatestPublishedPolicy(): PolicyVersion | undefined {
    const published = this.state.policyVersions
      .filter((v) => v.status === 'published')
      .sort((a, b) => b.version - a.version);
    return published[0];
  }

  public getDraftPolicy(): PolicyVersion {
    let draft = this.state.policyVersions.find((v) => v.status === 'draft');
    if (!draft) {
      const maxVer = this.state.policyVersions.reduce((m, v) => Math.max(m, v.version), 0);
      const latestPub = this.getLatestPublishedPolicy();
      draft = {
        version: maxVer + 1,
        status: 'draft',
        rules: latestPub ? latestPub.rules.map((r) => ({ ...r, conditions: { ...r.conditions } })) : [],
      };
      this.state.policyVersions.push(draft);
    }
    return draft;
  }

  public publishDraftPolicy(comment: string, actorName?: string): { ok: boolean; errorDe?: string; errorEn?: string; version?: number } {
    const trimmed = comment.trim();
    if (trimmed.length < 1 || trimmed.length > 2000) {
      return {
        ok: false,
        errorDe: 'Kommentar muss zwischen 1 und 2000 Zeichen lang sein.',
        errorEn: 'Publish comment must be between 1 and 2000 characters.',
      };
    }
    const draft = this.getDraftPolicy();
    draft.status = 'published';
    draft.comment = trimmed;
    draft.publishedAt = Date.now();
    draft.publishedBy = actorName ?? this.state.currentActor.name;

    // Immediately open a fresh draft cloned from published
    this.state.policyVersions.push({
      version: draft.version + 1,
      status: 'draft',
      rules: draft.rules.map((r) => ({ ...r, conditions: { ...r.conditions } })),
    });
    return { ok: true, version: draft.version };
  }

  public async issueToken(params: {
    name: string;
    principalId: string;
    scopes: TokenScope[];
    toolsetIds: string[];
    expiryDays: number;
    now?: number;
    explicitRawToken?: string;
  }): Promise<{ ok: boolean; rawToken?: string; token?: ApiToken; errorDe?: string; errorEn?: string }> {
    if (!Number.isInteger(params.expiryDays) || params.expiryDays < 1 || params.expiryDays > 364) {
      return {
        ok: false,
        errorDe: 'Token-Laufzeit muss zwischen 1 und 364 Tagen liegen.',
        errorEn: 'Token expiry must be between 1 and 364 days.',
      };
    }
    const rawToken = params.explicitRawToken ?? generateMcpgToken();
    if (!TOKEN_REGEX.test(rawToken)) {
      return {
        ok: false,
        errorDe: 'Ungültiges Token-Format.',
        errorEn: 'Invalid token format.',
      };
    }
    const now = params.now ?? Date.now();
    const tokenHash = await sha256Hex(rawToken);
    const token: ApiToken = {
      id: `tok_${generateHex(8)}`,
      name: params.name,
      principalId: params.principalId,
      tokenHash,
      prefixPreview: `${rawToken.slice(0, 16)}…`,
      scopes: [...params.scopes],
      toolsetIds: [...params.toolsetIds],
      createdAt: now,
      expiresAt: now + params.expiryDays * 24 * 60 * 60 * 1000,
      revoked: false,
    };
    this.state.tokens.push(token);
    return { ok: true, rawToken, token };
  }

  public revokeToken(tokenId: string): boolean {
    const tok = this.state.tokens.find((t) => t.id === tokenId);
    if (!tok) return false;
    tok.revoked = true;
    return true;
  }

  public decideApproval(
    approvalId: string,
    decision: 'approved' | 'rejected',
    actor?: { name: string; role: string },
    now = Date.now()
  ): { ok: boolean; errorDe?: string; errorEn?: string } {
    const decider = actor ?? this.state.currentActor;
    if (decider.role !== 'owner' && decider.role !== 'admin') {
      return {
        ok: false,
        errorDe: 'Nur Owner oder Admin dürfen Freigaben entscheiden.',
        errorEn: 'Only owner or admin roles may decide approvals.',
      };
    }
    const record = this.state.approvals.find((a) => a.id === approvalId);
    if (!record) {
      return { ok: false, errorDe: 'Freigabe nicht gefunden.', errorEn: 'Approval not found.' };
    }
    if (record.status !== 'pending') {
      return { ok: false, errorDe: 'Freigabe wurde bereits bearbeitet.', errorEn: 'Approval already resolved.' };
    }
    if (now > record.expiresAt) {
      record.status = 'expired';
      this.approvalWaiters.get(approvalId)?.('expired');
      this.approvalWaiters.delete(approvalId);
      return { ok: false, errorDe: 'Freigabe ist abgelaufen.', errorEn: 'Approval has expired.' };
    }
    if (this.state.approvalRule === 'four_eyes' && record.requestedByActor === decider.name) {
      return {
        ok: false,
        errorDe: 'Vier-Augen-Prinzip: Wer den Aufruf ausgelöst hat, darf ihn nicht selbst freigeben.',
        errorEn: 'Four-eyes rule: whoever triggered the call may not approve it.',
      };
    }
    record.status = decision;
    record.decidedBy = decider.name;
    record.decidedAt = now;
    const waiter = this.approvalWaiters.get(approvalId);
    if (waiter) {
      this.approvalWaiters.delete(approvalId);
      waiter(decision);
    }
    return { ok: true };
  }

  public expireApprovalNow(approvalId: string): boolean {
    const record = this.state.approvals.find((a) => a.id === approvalId);
    if (!record || record.status !== 'pending') return false;
    record.status = 'expired';
    const waiter = this.approvalWaiters.get(approvalId);
    if (waiter) {
      this.approvalWaiters.delete(approvalId);
      waiter('expired');
    }
    return true;
  }

  public async appendAudit(
    partial: Omit<AuditEvent, 'seq' | 'previousHash' | 'eventHash'>
  ): Promise<{ ok: boolean; event?: AuditEvent }> {
    if (this.state.simulateAuditFailure) {
      return { ok: false };
    }
    const seq = this.state.auditLog.length + 1;
    const previousHash =
      this.state.auditLog.length > 0
        ? this.state.auditLog[this.state.auditLog.length - 1].eventHash
        : GENESIS_HASH;
    const withoutHash: Omit<AuditEvent, 'eventHash'> = {
      ...partial,
      seq,
      previousHash,
    };
    const eventHash = await computeAuditEventHash(withoutHash);
    const event: AuditEvent = { ...withoutHash, eventHash };
    this.state.auditLog.push(event);
    return { ok: true, event };
  }

  private getAllowedToolsForToken(token: ApiToken, principal: Principal): Set<string> {
    const allowed = new Set<string>();
    const roleToolsetIds = principal.roleIds.flatMap((rid) => {
      const role = this.state.roles.find((r) => r.id === rid);
      return role ? role.toolsetIds : [];
    });
    const allToolsetIds = new Set([...token.toolsetIds, ...roleToolsetIds]);
    for (const tsId of allToolsetIds) {
      const ts = this.state.toolsets.find((t) => t.id === tsId);
      if (!ts) continue;
      for (const toolFullName of ts.tools) {
        allowed.add(toolFullName);
      }
    }
    return allowed;
  }

  private isToolVisibleToPrincipal(
    tool: ToolDefinition,
    token: ApiToken,
    principal: Principal
  ): { visible: boolean; reasonDe?: string; reasonEn?: string } {
    const server = this.state.servers.find((s) => s.id === tool.serverId);
    if (!server || server.status !== 'active') {
      return {
        visible: false,
        reasonDe: `MCP-Server "${tool.namespace}" ist nicht aktiv.`,
        reasonEn: `MCP server "${tool.namespace}" is not active.`,
      };
    }
    if (tool.missing) {
      return {
        visible: false,
        reasonDe: `Tool "${tool.namespace}.${tool.name}" wird vom Server nicht mehr gemeldet (missing).`,
        reasonEn: `Tool "${tool.namespace}.${tool.name}" is missing from upstream server.`,
      };
    }
    if (tool.drifted || tool.locked) {
      return {
        visible: false,
        reasonDe: `Tool "${tool.namespace}.${tool.name}" ist gesperrt (Drift/Lock) und muss neu geprüft werden.`,
        reasonEn: `Tool "${tool.namespace}.${tool.name}" is locked due to definition drift.`,
      };
    }
    if (!tool.approved) {
      return {
        visible: false,
        reasonDe: `Tool "${tool.namespace}.${tool.name}" ist noch nicht freigegeben (approved = false).`,
        reasonEn: `Tool "${tool.namespace}.${tool.name}" is not approved yet.`,
      };
    }
    const allowedSet = this.getAllowedToolsForToken(token, principal);
    const fullName = `${tool.namespace}.${tool.name}`;
    if (!allowedSet.has(fullName)) {
      return {
        visible: false,
        reasonDe: `Tool "${fullName}" ist in keinem zugewiesenen Toolset (Token oder Rolle).`,
        reasonEn: `Tool "${fullName}" is not in any assigned toolset (token or role).`,
      };
    }
    return { visible: true };
  }

  private jsonRpcError(
    id: string | number | null,
    code: number,
    messageDe: string,
    messageEn: string,
    httpStatus: number,
    trace: PipelineStageResult[],
    extraHeaders: Record<string, string> = {},
    auditEvent?: AuditEvent,
    originalArgs?: Record<string, unknown>,
    upstreamArgs?: Record<string, unknown>
  ): GatewayHttpResponse {
    return {
      status: httpStatus,
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: {
        jsonrpc: '2.0',
        id: id ?? null,
        error: {
          code,
          message: messageDe,
        },
      },
      errorDe: messageDe,
      errorEn: messageEn,
      trace,
      auditEvent,
      originalArgs,
      upstreamArgs,
    };
  }

  public async handleRequest(req: GatewayHttpRequest): Promise<GatewayHttpResponse> {
    const now = req.now ?? Date.now();
    const trace: PipelineStageResult[] = [];
    const methodUpper = (req.method || 'POST').toUpperCase();

    // OPTIONS -> 204
    if (methodUpper === 'OPTIONS') {
      return {
        status: 204,
        headers: {
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
        },
        body: null,
        trace: [
          {
            stage: 'admission',
            status: 'passed',
            detailDe: 'CORS Preflight (OPTIONS) akzeptiert.',
            detailEn: 'CORS preflight (OPTIONS) accepted.',
            httpStatus: 204,
          },
        ],
      };
    }

    // Non-POST -> 405
    if (methodUpper !== 'POST') {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: `HTTP-Methode ${methodUpper} nicht erlaubt. Nur POST wird akzeptiert.`,
        detailEn: `HTTP method ${methodUpper} is not allowed. Only POST is accepted.`,
        httpStatus: 405,
        jsonRpcCode: -32000,
      });
      return this.jsonRpcError(
        null,
        -32000,
        'Nur HTTP POST ist zulässig.',
        'Only HTTP POST is allowed.',
        405,
        trace
      );
    }

    // Payload size check -> 413
    const rawText = req.rawBody !== undefined ? req.rawBody : JSON.stringify(req.body ?? '');
    const maxPayloadBytes = (this.state.simulateMaxPayloadKb ?? 256) * 1024;
    if (rawText.length > maxPayloadBytes) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Anfrage-Payload überschreitet das Größenlimit.',
        detailEn: 'Request payload exceeds size limit.',
        httpStatus: 413,
        jsonRpcCode: -32000,
      });
      return this.jsonRpcError(
        null,
        -32000,
        'Anfrage ist zu groß (Payload Too Large).',
        'Request payload is too large.',
        413,
        trace
      );
    }

    // Content-Type check -> 415
    const contentType = getHeader(req.headers, 'content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Falscher Content-Type. Erwartet: application/json.',
        detailEn: 'Wrong Content-Type. Expected: application/json.',
        httpStatus: 415,
        jsonRpcCode: -32000,
      });
      return this.jsonRpcError(
        null,
        -32000,
        'Content-Type muss application/json sein.',
        'Content-Type must be application/json.',
        415,
        trace
      );
    }

    // JSON parsing -> 400 / -32700
    let rpc: Record<string, unknown>;
    if (req.rawBody !== undefined) {
      try {
        rpc = JSON.parse(req.rawBody);
      } catch {
        trace.push({
          stage: 'admission',
          status: 'blocked',
          detailDe: 'Ungültiges JSON im Request-Body.',
          detailEn: 'Invalid JSON in request body.',
          httpStatus: 400,
          jsonRpcCode: -32700,
        });
        return this.jsonRpcError(
          null,
          -32700,
          'Ungültiges JSON-Format.',
          'Invalid JSON syntax.',
          400,
          trace
        );
      }
    } else if (req.body && typeof req.body === 'object') {
      rpc = req.body as Record<string, unknown>;
    } else {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Leerer oder ungültiger JSON-Body.',
        detailEn: 'Empty or invalid JSON body.',
        httpStatus: 400,
        jsonRpcCode: -32700,
      });
      return this.jsonRpcError(null, -32700, 'Ungültiges JSON-Format.', 'Invalid JSON syntax.', 400, trace);
    }

    const rpcId = (rpc.id as string | number | null | undefined) ?? null;

    // JSON-RPC 2.0 validation -> 400 / -32600
    if (
      !rpc ||
      typeof rpc !== 'object' ||
      Array.isArray(rpc) ||
      rpc.jsonrpc !== '2.0' ||
      typeof rpc.method !== 'string' ||
      !rpc.method.trim()
    ) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Ungültige JSON-RPC-2.0-Struktur.',
        detailEn: 'Invalid JSON-RPC 2.0 structure.',
        httpStatus: 400,
        jsonRpcCode: -32600,
      });
      return this.jsonRpcError(
        rpcId,
        -32600,
        'Ungültige JSON-RPC 2.0 Anfrage.',
        'Invalid JSON-RPC 2.0 request.',
        400,
        trace
      );
    }

    const rpcMethod = rpc.method;

    // Protocol version header check -> 400 / -32000
    const protoHeader = getHeader(req.headers, 'mcp-protocol-version');
    if (
      protoHeader &&
      !(SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(protoHeader)
    ) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: `Nicht unterstützte MCP-Protocol-Version: ${protoHeader}.`,
        detailEn: `Unsupported MCP-Protocol-Version: ${protoHeader}.`,
        httpStatus: 400,
        jsonRpcCode: -32000,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        `Nicht unterstützte Protokollversion: ${protoHeader}.`,
        `Unsupported protocol version: ${protoHeader}.`,
        400,
        trace
      );
    }

    // Token check -> 401 / -32001
    const authHeader = getHeader(req.headers, 'authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Fehlender oder fehlerhafter Authorization-Header (Bearer erwartet).',
        detailEn: 'Missing or malformed Authorization header (Bearer required).',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      return this.jsonRpcError(
        rpcId,
        -32001,
        'API-Token fehlt oder hat kein Bearer-Präfix.',
        'API token missing or lacks Bearer prefix.',
        401,
        trace
      );
    }

    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!TOKEN_REGEX.test(rawToken)) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Token-Format ungültig (erwartet: mcpg_test_ + 64 Hex-Zeichen).',
        detailEn: 'Malformed token format (expected mcpg_test_ + 64 hex chars).',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      return this.jsonRpcError(
        rpcId,
        -32001,
        'API-Token hat ein ungültiges Format.',
        'API token format is invalid.',
        401,
        trace
      );
    }

    const tokenHash = await sha256Hex(rawToken);
    const token = this.state.tokens.find((t) => t.tokenHash === tokenHash);
    if (!token) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Unbekanntes API-Token.',
        detailEn: 'Unknown API token.',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      return this.jsonRpcError(rpcId, -32001, 'Ungültiges API-Token.', 'Invalid API token.', 401, trace);
    }

    if (token.revoked) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'API-Token wurde widerrufen.',
        detailEn: 'API token has been revoked.',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: token.principalId,
        tokenId: token.id,
        httpStatus: 401,
        jsonRpcCode: -32001,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'API-Token wurde widerrufen.',
        reasonEn: 'API token has been revoked.',
      });
      return this.jsonRpcError(
        rpcId,
        -32001,
        'API-Token wurde widerrufen.',
        'API token has been revoked.',
        401,
        trace,
        {},
        audit.event
      );
    }

    if (now >= token.expiresAt) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'API-Token ist abgelaufen.',
        detailEn: 'API token has expired.',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: token.principalId,
        tokenId: token.id,
        httpStatus: 401,
        jsonRpcCode: -32001,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'API-Token ist abgelaufen.',
        reasonEn: 'API token has expired.',
      });
      return this.jsonRpcError(
        rpcId,
        -32001,
        'API-Token ist abgelaufen.',
        'API token has expired.',
        401,
        trace,
        {},
        audit.event
      );
    }

    const principal = this.state.principals.find((p) => p.id === token.principalId);
    if (!principal || (principal.expiresAt && now >= principal.expiresAt)) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Principal existiert nicht oder ist abgelaufen.',
        detailEn: 'Principal does not exist or has expired.',
        httpStatus: 401,
        jsonRpcCode: -32001,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: token.principalId,
        tokenId: token.id,
        httpStatus: 401,
        jsonRpcCode: -32001,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'Principal ist abgelaufen oder ungültig.',
        reasonEn: 'Principal has expired or is invalid.',
      });
      return this.jsonRpcError(
        rpcId,
        -32001,
        'Principal ist abgelaufen oder nicht gefunden.',
        'Principal expired or not found.',
        401,
        trace,
        {},
        audit.event
      );
    }

    // Rate limit: max 60 calls per minute per token
    const windowStart = now - 60_000;
    const recentCalls = (this.state.rateLimits[token.id] ?? []).filter((ts) => ts > windowStart);
    if (recentCalls.length >= MAX_CALLS_PER_MINUTE) {
      this.state.rateLimits[token.id] = recentCalls;
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Maximal 60 Aufrufe pro Minute sind erlaubt.',
        detailEn: 'Maximum 60 calls per minute are allowed.',
        httpStatus: 429,
        jsonRpcCode: -32002,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        httpStatus: 429,
        jsonRpcCode: -32002,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'Maximal 60 Aufrufe pro Minute sind erlaubt.',
        reasonEn: 'Rate limit exceeded (60 calls/min).',
      });
      return this.jsonRpcError(
        rpcId,
        -32002,
        'Maximal 60 Aufrufe pro Minute sind erlaubt.',
        'Maximum 60 calls per minute are allowed.',
        429,
        trace,
        { 'Retry-After': '60' },
        audit.event
      );
    }
    recentCalls.push(now);
    this.state.rateLimits[token.id] = recentCalls;

    // Session rules & method dispatch
    const sessionHeader = getHeader(req.headers, 'mcp-session-id');

    if (rpcMethod === 'initialize') {
      if (sessionHeader) {
        trace.push({
          stage: 'admission',
          status: 'blocked',
          detailDe: 'initialize darf keine Mcp-Session-Id enthalten.',
          detailEn: 'initialize must not carry a Mcp-Session-Id header.',
          httpStatus: 400,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          principalId: principal.id,
          tokenId: token.id,
          httpStatus: 400,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'admission',
          reasonDe: 'initialize darf keine Session-ID senden.',
          reasonEn: 'Session ID must not be sent on initialize.',
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          'initialize darf keinen Mcp-Session-Id Header enthalten.',
          'initialize must not include a Mcp-Session-Id header.',
          400,
          trace,
          {},
          audit.event
        );
      }

      const initParams = rpc.params as Record<string, unknown> | undefined;
      if (initParams !== undefined && (typeof initParams !== 'object' || Array.isArray(initParams))) {
        trace.push({
          stage: 'admission',
          status: 'blocked',
          detailDe: 'Ungültige initialize-Parameter.',
          detailEn: 'Invalid initialize params.',
          httpStatus: 400,
          jsonRpcCode: -32602,
        });
        return this.jsonRpcError(
          rpcId,
          -32602,
          'Ungültige Parameter für initialize.',
          'Invalid initialize parameters.',
          400,
          trace
        );
      }
      const reqProto =
        (initParams?.protocolVersion as string | undefined) ?? protoHeader ?? '2025-11-25';
      if (!(SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(reqProto)) {
        trace.push({
          stage: 'admission',
          status: 'blocked',
          detailDe: `Protokollversion "${reqProto}" wird nicht unterstützt.`,
          detailEn: `Protocol version "${reqProto}" is not supported.`,
          httpStatus: 400,
          jsonRpcCode: -32000,
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          `Nicht unterstützte Protokollversion: ${reqProto}.`,
          `Unsupported protocol version: ${reqProto}.`,
          400,
          trace
        );
      }

      const sessionId = generateUuid();
      const session: SessionRecord = {
        id: sessionId,
        tokenId: token.id,
        principalId: principal.id,
        protocolVersion: reqProto,
        createdAt: now,
        expiresAt: Math.min(now + SESSION_MAX_TTL_MS, token.expiresAt),
        taintLevel: 0,
        consecutiveSameCalls: 0,
        activeCanaries: [],
      };
      this.state.sessions[sessionId] = session;

      trace.push({
        stage: 'admission',
        status: 'passed',
        detailDe: `Session ${sessionId.slice(0, 8)}… erstellt.`,
        detailEn: `Session ${sessionId.slice(0, 8)}… created.`,
        httpStatus: 200,
      });

      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId,
        httpStatus: 200,
        outcome: 'allowed',
        stage: 'audit',
        reasonDe: 'MCP-Session initialisiert.',
        reasonEn: 'MCP session initialized.',
      });
      if (!audit.ok) {
        return this.auditFailureResponse(rpcId, trace);
      }
      trace.push({
        stage: 'audit',
        status: 'passed',
        detailDe: `Audit-Eintrag #${audit.event!.seq} verkettet.`,
        detailEn: `Audit event #${audit.event!.seq} chained.`,
      });

      return {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Mcp-Session-Id': sessionId,
          'MCP-Protocol-Version': reqProto,
        },
        body: {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            protocolVersion: reqProto,
            serverInfo: {
              name: 'MCP Security & Audit Gateway',
              version: '1.0.0',
            },
            capabilities: {
              tools: { listChanged: false },
            },
          },
        },
        trace,
        auditEvent: audit.event,
      };
    }

    // All non-initialize methods require a valid Mcp-Session-Id belonging to the same token
    if (!sessionHeader) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Mcp-Session-Id Header fehlt.',
        detailEn: 'Mcp-Session-Id header is missing.',
        httpStatus: 404,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        httpStatus: 404,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'Session-ID fehlt.',
        reasonEn: 'Session ID missing.',
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Session nicht gefunden (Mcp-Session-Id fehlt).',
        'Session missing (Mcp-Session-Id header required).',
        404,
        trace,
        {},
        audit.event
      );
    }

    if (!UUID_REGEX.test(sessionHeader)) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Ungültiges Format für Mcp-Session-Id (UUID erwartet).',
        detailEn: 'Invalid Mcp-Session-Id format (UUID expected).',
        httpStatus: 400,
        jsonRpcCode: -32000,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Ungültige Session-ID.',
        'Malformed session ID.',
        400,
        trace
      );
    }

    const session = this.state.sessions[sessionHeader];
    if (!session || session.tokenId !== token.id || now >= session.expiresAt) {
      trace.push({
        stage: 'admission',
        status: 'blocked',
        detailDe: 'Session nicht gefunden, abgelaufen oder gehört zu einem anderen Token.',
        detailEn: 'Session missing, expired, or belongs to another token.',
        httpStatus: 404,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: sessionHeader,
        httpStatus: 404,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'admission',
        reasonDe: 'Session unbekannt, abgelaufen oder falsches Token.',
        reasonEn: 'Session unknown, expired, or belongs to a different token.',
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Session nicht gefunden oder abgelaufen. Bitte neu initialisieren.',
        'Session missing, expired, or belongs to another token. Re-initialize.',
        404,
        trace,
        {},
        audit.event
      );
    }

    trace.push({
      stage: 'admission',
      status: 'passed',
      detailDe: `Token (${principal.name}) & Session gültig.`,
      detailEn: `Token (${principal.name}) & session valid.`,
    });

    // Allowed notifications & lightweight methods
    if (rpcMethod === 'notifications/initialized') {
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 202,
        outcome: 'allowed',
        stage: 'audit',
        reasonDe: 'Client-Initialisierung bestätigt.',
        reasonEn: 'Client initialization acknowledged.',
      });
      if (!audit.ok) return this.auditFailureResponse(rpcId, trace);
      trace.push({
        stage: 'audit',
        status: 'passed',
        detailDe: `Audit-Eintrag #${audit.event!.seq} verkettet.`,
        detailEn: `Audit event #${audit.event!.seq} chained.`,
      });
      return {
        status: 202,
        headers: { 'Mcp-Session-Id': session.id },
        body: null,
        trace,
        auditEvent: audit.event,
      };
    }

    if (rpcMethod === 'ping') {
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 200,
        outcome: 'allowed',
        stage: 'audit',
        reasonDe: 'Ping erfolgreich.',
        reasonEn: 'Ping succeeded.',
      });
      if (!audit.ok) return this.auditFailureResponse(rpcId, trace);
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': session.id },
        body: { jsonrpc: '2.0', id: rpcId, result: {} },
        trace,
        auditEvent: audit.event,
      };
    }

    if (rpcMethod !== 'tools/list' && rpcMethod !== 'tools/call') {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: `Methode "${rpcMethod}" ist nicht erlaubt.`,
        detailEn: `Method "${rpcMethod}" is not allowed.`,
        httpStatus: 400,
        jsonRpcCode: -32601,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 400,
        jsonRpcCode: -32601,
        outcome: 'denied',
        stage: 'scope_visibility',
        reasonDe: `Methode nicht erlaubt: ${rpcMethod}`,
        reasonEn: `Method/notification not allowed: ${rpcMethod}`,
      });
      return this.jsonRpcError(
        rpcId,
        -32601,
        `Methode "${rpcMethod}" wird nicht unterstützt.`,
        `Method "${rpcMethod}" is not supported.`,
        400,
        trace,
        {},
        audit.event
      );
    }

    // Security rules broken / locked guard -> 503 / -32003
    if (this.state.securityRulesBroken) {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: 'Sicherheitsregeln konnten nicht geladen werden (Fail-Closed).',
        detailEn: 'Security rules could not be loaded (fail-closed).',
        httpStatus: 503,
        jsonRpcCode: -32003,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 503,
        jsonRpcCode: -32003,
        outcome: 'error',
        stage: 'scope_visibility',
        reasonDe: 'Sicherheitsregeln nicht geladen.',
        reasonEn: 'Security rules not loaded.',
      });
      return this.jsonRpcError(
        rpcId,
        -32003,
        'Sicherheitsregeln nicht geladen — Tool-Zugriff gesperrt.',
        'Security rules not loaded — tool access locked.',
        503,
        trace,
        {},
        audit.event
      );
    }

    const principalIdpGroups = principal.roleIds
      .map((rid) => this.state.roles.find((r) => r.id === rid)?.idpGroup)
      .filter((g): g is string => Boolean(g));

    // Handle tools/list
    if (rpcMethod === 'tools/list') {
      if (!token.scopes.includes('tools:list')) {
        trace.push({
          stage: 'scope_visibility',
          status: 'blocked',
          detailDe: 'Scope "tools:list" fehlt im API-Token.',
          detailEn: 'Scope "tools:list" is missing from API token.',
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 403,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'scope_visibility',
          reasonDe: 'Scope tools:list fehlt.',
          reasonEn: 'Missing scope tools:list.',
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          'Fehlender Scope: tools:list erforderlich.',
          'Missing required scope: tools:list.',
          403,
          trace,
          {},
          audit.event
        );
      }

      const publishedPolicy = this.getLatestPublishedPolicy();
      const visibleTools = this.state.tools.filter((tool) => {
        const vis = this.isToolVisibleToPrincipal(tool, token, principal);
        if (!vis.visible) return false;
        if (publishedPolicy) {
          const server = this.state.servers.find((s) => s.id === tool.serverId)!;
          const evalRes = evaluatePolicy({
            rules: publishedPolicy.rules,
            principal,
            principalRoleIds: principal.roleIds,
            principalIdpGroups,
            server,
            tool,
            args: {},
            tenantId: this.state.tenantId,
            taintLevel: session.taintLevel,
            isListCheck: true,
          });
          if (this.state.mode === 'enforce' && evalRes.effect === 'deny') {
            return false;
          }
        }
        return true;
      });

      const listResult = [
        ...visibleTools.map((t) => ({
          name: `${t.namespace}.${t.name}`,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: t.annotations,
        })),
        {
          name: 'gateway.search_tools',
          description: 'Search visible tools registered in the MCP Security Gateway.',
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' } },
          },
        },
        {
          name: 'gateway.call_tool',
          description: 'Invoke a visible gateway tool by full name.',
          inputSchema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              arguments: { type: 'object' },
            },
            required: ['name'],
          },
        },
      ];

      trace.push({
        stage: 'scope_visibility',
        status: 'passed',
        detailDe: `${visibleTools.length} sichtbare Tools (+ 2 Meta-Tools) ermittelt.`,
        detailEn: `Resolved ${visibleTools.length} visible tools (+ 2 meta-tools).`,
      });

      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 200,
        outcome: 'allowed',
        stage: 'audit',
        reasonDe: `tools/list lieferte ${visibleTools.length} Tools.`,
        reasonEn: `tools/list returned ${visibleTools.length} tools.`,
        metadata: { visible_tool_count: visibleTools.length },
      });
      if (!audit.ok) return this.auditFailureResponse(rpcId, trace);
      trace.push({
        stage: 'audit',
        status: 'passed',
        detailDe: `Audit-Eintrag #${audit.event!.seq} verkettet.`,
        detailEn: `Audit event #${audit.event!.seq} chained.`,
      });

      return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': session.id },
        body: {
          jsonrpc: '2.0',
          id: rpcId,
          result: { tools: listResult },
        },
        trace,
        auditEvent: audit.event,
      };
    }

    // =========================================================================
    // tools/call — Full 10-stage fail-closed pipeline
    // =========================================================================
    if (!token.scopes.includes('tools:call')) {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: 'Scope "tools:call" fehlt im API-Token.',
        detailEn: 'Scope "tools:call" is missing from API token.',
        httpStatus: 403,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'scope_visibility',
        reasonDe: 'Scope tools:call fehlt.',
        reasonEn: 'Missing scope tools:call.',
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Fehlender Scope: tools:call erforderlich.',
        'Missing required scope: tools:call.',
        403,
        trace,
        {},
        audit.event
      );
    }

    const paramsObj = (rpc.params ?? {}) as Record<string, unknown>;
    let targetToolName = typeof paramsObj.name === 'string' ? paramsObj.name : '';
    let rawArgs = (paramsObj.arguments ?? {}) as Record<string, unknown>;

    if (!targetToolName || !targetToolName.includes('.')) {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: 'Ungültiger Tool-Name (Format <namespace>.<tool> erforderlich).',
        detailEn: 'Invalid tool name (expected <namespace>.<tool>).',
        httpStatus: 400,
        jsonRpcCode: -32602,
      });
      return this.jsonRpcError(
        rpcId,
        -32602,
        'Ungültiger Tool-Name. Erwartet wird <namespace>.<tool>.',
        'Invalid tool name. Expected <namespace>.<tool>.',
        400,
        trace
      );
    }

    // Meta-tools handling + anti-recursion guard
    if (targetToolName === 'gateway.search_tools') {
      const q = String(rawArgs.query ?? '').toLowerCase();
      const matched = this.state.tools
        .filter((t) => this.isToolVisibleToPrincipal(t, token, principal).visible)
        .filter((t) => !q || `${t.namespace}.${t.name}`.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
        .map((t) => ({ name: `${t.namespace}.${t.name}`, description: t.description }));
      trace.push({
        stage: 'scope_visibility',
        status: 'passed',
        detailDe: `Meta-Tool gateway.search_tools fand ${matched.length} Tools.`,
        detailEn: `Meta-tool gateway.search_tools found ${matched.length} tools.`,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 200,
        outcome: 'allowed',
        stage: 'audit',
        reasonDe: 'Meta-Tool gateway.search_tools ausgeführt.',
        reasonEn: 'Meta-tool gateway.search_tools executed.',
      });
      if (!audit.ok) return this.auditFailureResponse(rpcId, trace);
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': session.id },
        body: { jsonrpc: '2.0', id: rpcId, result: { content: [{ type: 'text', text: JSON.stringify(matched) }] } },
        trace,
        auditEvent: audit.event,
      };
    }

    if (targetToolName === 'gateway.call_tool') {
      const innerName = typeof rawArgs.name === 'string' ? rawArgs.name : '';
      if (innerName === 'gateway.call_tool' || innerName === 'gateway.search_tools') {
        trace.push({
          stage: 'scope_visibility',
          status: 'blocked',
          detailDe: 'Rekursiver Meta-Tool-Aufruf ist verboten.',
          detailEn: 'Recursive meta-tool invocation is prohibited.',
          httpStatus: 400,
          jsonRpcCode: -32602,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 400,
          jsonRpcCode: -32602,
          outcome: 'denied',
          stage: 'scope_visibility',
          reasonDe: 'Rekursiver Meta-Tool-Aufruf abgelehnt.',
          reasonEn: 'Recursive meta-tool call rejected.',
        });
        return this.jsonRpcError(
          rpcId,
          -32602,
          'Meta-Tools dürfen sich nicht rekursiv selbst aufrufen.',
          'Meta-tools may not call themselves recursively.',
          400,
          trace,
          {},
          audit.event
        );
      }
      targetToolName = innerName;
      rawArgs = ((rawArgs.arguments as Record<string, unknown>) ?? {}) as Record<string, unknown>;
    }

    const originalArgsSnapshot = JSON.parse(JSON.stringify(rawArgs ?? {})) as Record<string, unknown>;
    const argsHash = await sha256Json(originalArgsSnapshot);

    const [ns, ...toolParts] = targetToolName.split('.');
    const bareToolName = toolParts.join('.');
    const tool = this.state.tools.find((t) => t.namespace === ns && t.name === bareToolName);

    if (!tool) {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: `Tool "${targetToolName}" ist nicht registriert oder nicht sichtbar.`,
        detailEn: `Tool "${targetToolName}" is not registered or not visible.`,
        httpStatus: 403,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'scope_visibility',
        reasonDe: `Tool "${targetToolName}" nicht sichtbar.`,
        reasonEn: `Tool "${targetToolName}" not visible.`,
        argsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        `Tool "${targetToolName}" ist nicht sichtbar oder nicht freigegeben.`,
        `Tool "${targetToolName}" is not visible or not approved.`,
        403,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }

    const visCheck = this.isToolVisibleToPrincipal(tool, token, principal);
    if (!visCheck.visible) {
      trace.push({
        stage: 'scope_visibility',
        status: 'blocked',
        detailDe: visCheck.reasonDe!,
        detailEn: visCheck.reasonEn!,
        httpStatus: 403,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'scope_visibility',
        reasonDe: visCheck.reasonDe!,
        reasonEn: visCheck.reasonEn!,
        argsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        visCheck.reasonDe!,
        visCheck.reasonEn!,
        403,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }

    const server = this.state.servers.find((s) => s.id === tool.serverId)!;
    trace.push({
      stage: 'scope_visibility',
      status: 'passed',
      detailDe: `Scope tools:call & Tool "${targetToolName}" sichtbar.`,
      detailEn: `Scope tools:call & tool "${targetToolName}" visible.`,
    });

    // Stage 3: Canary check (always active, even in monitor mode!)
    const canaryHit = findStringMatch(originalArgsSnapshot, CANARY_REGEX);
    const activeCanaryMatch =
      canaryHit &&
      (session.activeCanaries.includes(canaryHit) ||
        Object.values(this.state.sessions).some((s) => s.activeCanaries.includes(canaryHit)));

    if (activeCanaryMatch) {
      trace.push({
        stage: 'canary_check',
        status: 'blocked',
        detailDe: `Exfiltrations-Alarm: aktiver Canary-Marker ${canaryHit} in Argumenten erkannt.`,
        detailEn: `Exfiltration alarm: active canary marker ${canaryHit} detected in arguments.`,
        httpStatus: 403,
        jsonRpcCode: -32000,
        metadata: { alarm: 'exfiltration_canary', canary: canaryHit },
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'canary_check',
        reasonDe: 'Exfiltrations-Alarm: Canary-Marker in Tool-Argumenten erkannt.',
        reasonEn: 'Exfiltration alarm: canary marker detected in tool arguments.',
        argsHash,
        metadata: { alarm: 'exfiltration_canary', canary: canaryHit },
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Exfiltrations-Alarm: Sensibler Canary-Marker in Argumenten blockiert.',
        'Exfiltration alarm: sensitive canary marker detected and blocked.',
        403,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }
    trace.push({
      stage: 'canary_check',
      status: 'passed',
      detailDe: 'Kein aktiver Canary-Marker in Argumenten.',
      detailEn: 'No active canary marker in arguments.',
    });

    // Stage 4: SafeArgs & Schema validation
    const safeArgsRes = overwriteTenantFields(originalArgsSnapshot, this.state.tenantId);
    let workingArgs = safeArgsRes.updated;
    const schemaCheck = validateJsonSchema(tool.inputSchema, workingArgs);
    if (!schemaCheck.valid) {
      trace.push({
        stage: 'safeargs_schema',
        status: 'blocked',
        detailDe: schemaCheck.errorDe!,
        detailEn: schemaCheck.errorEn!,
        httpStatus: 400,
        jsonRpcCode: -32602,
        metadata: safeArgsRes.overridden ? { safeargs_override: true } : undefined,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 400,
        jsonRpcCode: -32602,
        outcome: 'denied',
        stage: 'safeargs_schema',
        reasonDe: schemaCheck.errorDe!,
        reasonEn: schemaCheck.errorEn!,
        argsHash,
        metadata: safeArgsRes.overridden ? { safeargs_override: true } : undefined,
      });
      return this.jsonRpcError(
        rpcId,
        -32602,
        schemaCheck.errorDe!,
        schemaCheck.errorEn!,
        400,
        trace,
        {},
        audit.event,
        originalArgsSnapshot,
        workingArgs
      );
    }
    trace.push({
      stage: 'safeargs_schema',
      status: safeArgsRes.overridden ? 'warned' : 'passed',
      detailDe: safeArgsRes.overridden
        ? `SafeArgs aktiv: tenant_id auf "${this.state.tenantId}" überschrieben; Schema gültig.`
        : 'SafeArgs & JSON-Schema gültig.',
      detailEn: safeArgsRes.overridden
        ? `SafeArgs override: tenant_id forced to "${this.state.tenantId}"; schema valid.`
        : 'SafeArgs & JSON schema valid.',
      metadata: safeArgsRes.overridden ? { safeargs_override: true } : undefined,
    });

    // Stage 5: Secrets, Loop Guard, DLP (PII)
    for (const pat of SECRET_PATTERNS) {
      const secretHit = findStringMatch(workingArgs, pat.regex);
      if (secretHit) {
        trace.push({
          stage: 'secrets_loop_dlp',
          status: 'blocked',
          detailDe: `Geheimnis (${pat.name}) in Argumenten erkannt und blockiert.`,
          detailEn: `Secret (${pat.name}) detected in arguments and blocked.`,
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 403,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'secrets_loop_dlp',
          reasonDe: `Secret (${pat.name}) in Argumenten blockiert.`,
          reasonEn: `Secret (${pat.name}) in arguments blocked.`,
          argsHash,
          metadata: { secret_type: pat.name },
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          `Geheimnis (${pat.name}) in Tool-Argumenten erkannt und blockiert.`,
          `Secret (${pat.name}) detected in tool arguments and blocked.`,
          403,
          trace,
          {},
          audit.event,
          originalArgsSnapshot
        );
      }
    }

    // Loop Guard: block when same call repeated > 10 times in a row in a session
    const callKey = `${targetToolName}::${canonicalJson(workingArgs)}`;
    if (session.lastCallKey === callKey) {
      session.consecutiveSameCalls += 1;
    } else {
      session.lastCallKey = callKey;
      session.consecutiveSameCalls = 1;
    }
    if (session.consecutiveSameCalls > MAX_CONSECUTIVE_IDENTICAL_CALLS) {
      trace.push({
        stage: 'secrets_loop_dlp',
        status: 'blocked',
        detailDe: `Loop-Schutz ausgelöst: identischer Aufruf #${session.consecutiveSameCalls} (> 10) blockiert.`,
        detailEn: `Loop guard triggered: identical call #${session.consecutiveSameCalls} (> 10) blocked.`,
        httpStatus: 403,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'secrets_loop_dlp',
        reasonDe: 'Loop-Schutz: mehr als 10 identische Aufrufe in Folge.',
        reasonEn: 'Loop guard: more than 10 identical consecutive calls.',
        argsHash,
        metadata: { consecutive_calls: session.consecutiveSameCalls },
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        'Loop-Schutz ausgelöst: mehr als 10 identische Aufrufe in Folge blockiert.',
        'Loop guard triggered: more than 10 identical calls in a row blocked.',
        403,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }

    // DLP / PII on arguments
    const piiArgsRes = await applyPiiRules(workingArgs, this.state.piiRules, principal.roleIds);
    if (piiArgsRes.brokenRuleError) {
      trace.push({
        stage: 'secrets_loop_dlp',
        status: 'blocked',
        detailDe: piiArgsRes.brokenRuleError,
        detailEn: `Broken PII rule aborted call: ${piiArgsRes.brokenRuleError}`,
        httpStatus: 503,
        jsonRpcCode: -32003,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 503,
        jsonRpcCode: -32003,
        outcome: 'error',
        stage: 'secrets_loop_dlp',
        reasonDe: piiArgsRes.brokenRuleError,
        reasonEn: 'Broken PII rule aborted call.',
        argsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32003,
        `Sicherheitsregel fehlerhaft: ${piiArgsRes.brokenRuleError}`,
        `Security rule broken: ${piiArgsRes.brokenRuleError}`,
        503,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }

    if (piiArgsRes.blocked && this.state.mode === 'enforce') {
      trace.push({
        stage: 'secrets_loop_dlp',
        status: 'blocked',
        detailDe: `PII-Regel "${piiArgsRes.blockedByRule}" hat den Aufruf blockiert.`,
        detailEn: `PII rule "${piiArgsRes.blockedByRule}" blocked the call.`,
        httpStatus: 403,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 403,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'secrets_loop_dlp',
        reasonDe: `PII-Blockierung durch Regel "${piiArgsRes.blockedByRule}".`,
        reasonEn: `Blocked by PII rule "${piiArgsRes.blockedByRule}".`,
        argsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        `Datenschutz-Blockierung (PII): Regel "${piiArgsRes.blockedByRule}".`,
        `PII block triggered by rule "${piiArgsRes.blockedByRule}".`,
        403,
        trace,
        {},
        audit.event,
        originalArgsSnapshot
      );
    }

    workingArgs = piiArgsRes.value as Record<string, unknown>;
    const sanitizedArgsHash = await sha256Json(workingArgs);

    trace.push({
      stage: 'secrets_loop_dlp',
      status: piiArgsRes.redactions.length > 0 ? 'warned' : 'passed',
      detailDe:
        piiArgsRes.redactions.length > 0
          ? `Secrets/Loop ok · ${piiArgsRes.redactions.length} PII-Transformation(en) auf Argumente angewendet.`
          : 'Keine Secrets, kein Loop, PII-Prüfung bestanden.',
      detailEn:
        piiArgsRes.redactions.length > 0
          ? `Secrets/loop clear · ${piiArgsRes.redactions.length} PII transform(s) applied to arguments.`
          : 'No secrets, no loop, PII check passed.',
    });

    // Stage 6: Policy (ABAC) — evaluate latest published policy version
    const publishedPolicy = this.getLatestPublishedPolicy();
    const policyResult = evaluatePolicy({
      rules: publishedPolicy?.rules ?? [],
      principal,
      principalRoleIds: principal.roleIds,
      principalIdpGroups,
      server,
      tool,
      args: workingArgs,
      tenantId: this.state.tenantId,
      taintLevel: session.taintLevel,
    });

    let monitorWouldBlock = false;
    let needsApproval = false;
    let approvalReason = '';

    if (policyResult.effect === 'deny') {
      if (this.state.mode === 'monitor') {
        monitorWouldBlock = true;
        trace.push({
          stage: 'policy_abac',
          status: 'warned',
          detailDe: `Monitor-Modus (wäre blockiert): ${policyResult.reasonDe}`,
          detailEn: `Monitor mode (would be blocked): ${policyResult.reasonEn}`,
        });
      } else {
        trace.push({
          stage: 'policy_abac',
          status: 'blocked',
          detailDe: policyResult.reasonDe,
          detailEn: policyResult.reasonEn,
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 403,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'policy_abac',
          reasonDe: policyResult.reasonDe,
          reasonEn: policyResult.reasonEn,
          argsHash,
          sanitizedArgsHash,
          metadata: {
            ...(safeArgsRes.overridden ? { safeargs_override: true } : {}),
            implicit_deny: policyResult.implicitDeny,
            matched_rule_id: policyResult.matchedRule?.id,
          },
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          policyResult.reasonDe,
          policyResult.reasonEn,
          403,
          trace,
          {},
          audit.event,
          originalArgsSnapshot,
          workingArgs
        );
      }
    } else if (policyResult.effect === 'require_approval') {
      needsApproval = true;
      approvalReason = policyResult.reasonDe;
      trace.push({
        stage: 'policy_abac',
        status: 'warned',
        detailDe: policyResult.reasonDe,
        detailEn: policyResult.reasonEn,
      });
    } else {
      trace.push({
        stage: 'policy_abac',
        status: 'passed',
        detailDe: policyResult.reasonDe,
        detailEn: policyResult.reasonEn,
      });
    }

    // Stage 7: Tool limits (applies in monitor mode too! Reserved calls count even on later failure)
    const matchingLimits = this.state.toolLimits.filter(
      (lim) =>
        (lim.principalId === '*' || lim.principalId === principal.id) &&
        lim.toolFullName === targetToolName
    );

    const callEuros = typeof workingArgs.amount === 'number' ? workingArgs.amount : 0;
    let limitExceeded = false;
    let limitExceedAction: 'deny' | 'require_approval' = 'deny';
    let limitMessageDe = '';
    let limitMessageEn = '';

    for (const lim of matchingLimits) {
      const hourCutoff = now - 60 * 60 * 1000;
      const dayCutoff = now - 24 * 60 * 60 * 1000;
      const priorHourCalls = this.state.limitReservations.filter(
        (r) => r.principalId === principal.id && r.toolFullName === targetToolName && r.timestamp >= hourCutoff
      ).length;
      const priorDayEuros = this.state.limitReservations
        .filter(
          (r) => r.principalId === principal.id && r.toolFullName === targetToolName && r.timestamp >= dayCutoff
        )
        .reduce((sum, r) => sum + r.euros, 0);

      if (lim.maxCallsPerHour !== undefined && priorHourCalls + 1 > lim.maxCallsPerHour) {
        limitExceeded = true;
        limitExceedAction = lim.onExceed;
        limitMessageDe = `Tool-Limit überschritten: max. ${lim.maxCallsPerHour} Aufrufe/Stunde für ${targetToolName}.`;
        limitMessageEn = `Tool limit exceeded: max ${lim.maxCallsPerHour} calls/hour for ${targetToolName}.`;
        break;
      }
      if (lim.maxEurosPerDay !== undefined && priorDayEuros + callEuros > lim.maxEurosPerDay) {
        limitExceeded = true;
        limitExceedAction = lim.onExceed;
        limitMessageDe = `Tool-Budget überschritten: max. ${lim.maxEurosPerDay} EUR/Tag für ${targetToolName}.`;
        limitMessageEn = `Tool budget exceeded: max ${lim.maxEurosPerDay} EUR/day for ${targetToolName}.`;
        break;
      }
    }

    // Reserve right away (counts even if later stages fail!)
    if (matchingLimits.length > 0 && !limitExceeded) {
      this.state.limitReservations.push({
        timestamp: now,
        principalId: principal.id,
        toolFullName: targetToolName,
        euros: callEuros,
      });
    }

    if (limitExceeded) {
      if (limitExceedAction === 'deny') {
        trace.push({
          stage: 'tool_limits',
          status: 'blocked',
          detailDe: limitMessageDe,
          detailEn: limitMessageEn,
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 403,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'tool_limits',
          reasonDe: limitMessageDe,
          reasonEn: limitMessageEn,
          argsHash,
          sanitizedArgsHash,
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          limitMessageDe,
          limitMessageEn,
          403,
          trace,
          {},
          audit.event,
          originalArgsSnapshot,
          workingArgs
        );
      } else {
        needsApproval = true;
        approvalReason = limitMessageDe;
        trace.push({
          stage: 'tool_limits',
          status: 'warned',
          detailDe: `${limitMessageDe} → Freigabe erforderlich.`,
          detailEn: `${limitMessageEn} → Live approval required.`,
        });
      }
    } else {
      trace.push({
        stage: 'tool_limits',
        status: 'passed',
        detailDe:
          matchingLimits.length > 0
            ? 'Tool-Limit geprüft und reserviert.'
            : 'Keine Tool-Limits konfiguriert.',
        detailEn:
          matchingLimits.length > 0
            ? 'Tool limit checked and reserved.'
            : 'No tool limits configured.',
      });
    }

    // Stage 8: Live approval
    const inputHash = await sha256Json({ toolFullName: targetToolName, args: workingArgs });
    const controlHash = await sha256Json({
      limits: matchingLimits,
      policyVersion: publishedPolicy?.version ?? 0,
    });

    if (needsApproval) {
      // Check if an unredeemed, exact-bound approval already exists
      const existingApproved = this.state.approvals.find(
        (a) =>
          a.status === 'approved' &&
          !a.redeemed &&
          a.toolFullName === targetToolName &&
          a.principalId === principal.id &&
          a.inputHash === inputHash &&
          a.controlHash === controlHash &&
          now <= a.expiresAt
      );

      let resolvedApproval: ApprovalRecord | undefined = existingApproved;

      if (!resolvedApproval) {
        const waitMs = req.approvalTimeoutMs ?? APPROVAL_WAIT_MS;
        const approval: ApprovalRecord = {
          id: `apr_${generateHex(8)}`,
          toolFullName: targetToolName,
          principalId: principal.id,
          requestedByActor: req.requestedByActor ?? this.state.currentActor.name,
          inputHash,
          controlHash,
          argsPreview: workingArgs,
          reason: approvalReason,
          status: 'pending',
          redeemed: false,
          createdAt: now,
          expiresAt: now + APPROVAL_WAIT_MS,
        };
        this.state.approvals.unshift(approval);

        if (waitMs <= 0) {
          req.onApprovalCreated?.(approval);
          if (approval.status === 'pending') {
            approval.status = 'expired';
          }
        } else {
          const decision = await new Promise<'approved' | 'rejected' | 'expired'>((resolve) => {
            const timer = setTimeout(() => {
              if (approval.status === 'pending') {
                approval.status = 'expired';
              }
              this.approvalWaiters.delete(approval.id);
              resolve('expired');
            }, waitMs);

            this.approvalWaiters.set(approval.id, (res) => {
              clearTimeout(timer);
              resolve(res);
            });

            req.onApprovalCreated?.(approval);
          });
          if (decision === 'expired' && approval.status === 'pending') {
            approval.status = 'expired';
          }
        }
        resolvedApproval = approval;
      }

      if (resolvedApproval.status === 'expired') {
        trace.push({
          stage: 'live_approval',
          status: 'blocked',
          detailDe: 'Freigabe nicht innerhalb von 60 Sekunden entschieden (Zeitüberschreitung).',
          detailEn: 'Approval not decided within 60 seconds (timeout).',
          httpStatus: 408,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 408,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'live_approval',
          reasonDe: 'Freigabe nach 60 Sekunden abgelaufen.',
          reasonEn: 'Live approval expired after 60 s.',
          argsHash,
          sanitizedArgsHash,
          metadata: { approval_id: resolvedApproval.id },
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          'Freigabe abgelaufen: Keine Entscheidung innerhalb von 60 Sekunden.',
          'Approval expired: no decision within 60 seconds.',
          408,
          trace,
          {},
          audit.event,
          originalArgsSnapshot,
          workingArgs
        );
      }

      if (resolvedApproval.status === 'rejected') {
        trace.push({
          stage: 'live_approval',
          status: 'blocked',
          detailDe: `Freigabe abgelehnt durch ${resolvedApproval.decidedBy ?? 'Admin'}.`,
          detailEn: `Approval rejected by ${resolvedApproval.decidedBy ?? 'Admin'}.`,
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        const audit = await this.appendAudit({
          timestamp: now,
          tenantId: this.state.tenantId,
          method: rpcMethod,
          toolFullName: targetToolName,
          principalId: principal.id,
          tokenId: token.id,
          sessionId: session.id,
          httpStatus: 403,
          jsonRpcCode: -32000,
          outcome: 'denied',
          stage: 'live_approval',
          reasonDe: 'Freigabe wurde abgelehnt.',
          reasonEn: 'Live approval was rejected.',
          argsHash,
          sanitizedArgsHash,
          metadata: { approval_id: resolvedApproval.id, decided_by: resolvedApproval.decidedBy },
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          'Freigabe wurde abgelehnt.',
          'Approval was rejected.',
          403,
          trace,
          {},
          audit.event,
          originalArgsSnapshot,
          workingArgs
        );
      }

      // Single-use redemption + post-approval re-checks (access, schema, policy, DLP, canaries)
      resolvedApproval.redeemed = true;
      const recheckVis = this.isToolVisibleToPrincipal(tool, token, principal);
      if (token.revoked || !recheckVis.visible) {
        trace.push({
          stage: 'live_approval',
          status: 'blocked',
          detailDe: 'Nachprüfung nach Freigabe fehlgeschlagen (Token/Zugriff widerrufen).',
          detailEn: 'Post-approval re-check failed (token or tool access revoked).',
          httpStatus: 403,
          jsonRpcCode: -32000,
        });
        return this.jsonRpcError(
          rpcId,
          -32000,
          'Nachprüfung nach Freigabe fehlgeschlagen.',
          'Post-approval re-check failed.',
          403,
          trace
        );
      }

      trace.push({
        stage: 'live_approval',
        status: 'passed',
        detailDe: `Freigegeben durch ${resolvedApproval.decidedBy ?? 'Admin'} (einmalig eingelöst).`,
        detailEn: `Approved by ${resolvedApproval.decidedBy ?? 'Admin'} (redeemed once).`,
      });
    } else {
      trace.push({
        stage: 'live_approval',
        status: 'skipped',
        detailDe: 'Keine Live-Freigabe erforderlich.',
        detailEn: 'No live approval required.',
      });
    }

    // Stage 9: Forward & protect the response
    if (server.upstreamDown) {
      trace.push({
        stage: 'forward_protect',
        status: 'blocked',
        detailDe: `Upstream-Server "${server.namespace}" nicht erreichbar.`,
        detailEn: `Upstream server "${server.namespace}" is unreachable.`,
        httpStatus: 503,
        jsonRpcCode: -32603,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 503,
        jsonRpcCode: -32603,
        outcome: 'error',
        stage: 'forward_protect',
        reasonDe: 'Upstream-Server nicht erreichbar.',
        reasonEn: 'Upstream server unavailable.',
        argsHash,
        sanitizedArgsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32603,
        'Upstream-Server nicht erreichbar.',
        'Upstream server is down.',
        503,
        trace,
        {},
        audit.event,
        originalArgsSnapshot,
        workingArgs
      );
    }

    const rawUpstream = executeAcmeUpstreamTool(targetToolName, workingArgs);
    const piiRespRes = await applyPiiRules(rawUpstream, this.state.piiRules, principal.roleIds);
    if (piiRespRes.brokenRuleError) {
      trace.push({
        stage: 'forward_protect',
        status: 'blocked',
        detailDe: piiRespRes.brokenRuleError,
        detailEn: piiRespRes.brokenRuleError,
        httpStatus: 503,
        jsonRpcCode: -32003,
      });
      return this.jsonRpcError(
        rpcId,
        -32003,
        piiRespRes.brokenRuleError,
        'Broken PII rule aborted response.',
        503,
        trace
      );
    }

    let protectedResp = piiRespRes.value as Record<string, unknown>;

    // Scan response for prompt injection -> raises session taint_level
    let injectionDetected = false;
    for (const pat of PROMPT_INJECTION_PATTERNS) {
      if (findStringMatch(rawUpstream, pat)) {
        injectionDetected = true;
        session.taintLevel += 1;
        break;
      }
    }

    // Add canary marker if server data_class is confidential or restricted
    let injectedCanary: string | undefined;
    if (server.dataClass === 'confidential' || server.dataClass === 'restricted') {
      injectedCanary = `CANARY-${generateHex(8).toUpperCase()}`;
      session.activeCanaries.push(injectedCanary);
      protectedResp = {
        ...protectedResp,
        _gateway_canary: injectedCanary,
      };
    }

    // Check max_response_kb -> 502
    const serializedResp = JSON.stringify(protectedResp);
    const maxBytes = this.state.maxResponseKb * 1024;
    if (serializedResp.length > maxBytes) {
      trace.push({
        stage: 'forward_protect',
        status: 'blocked',
        detailDe: `Antwortgröße (${(serializedResp.length / 1024).toFixed(1)} KB) überschreitet max_response_kb (${this.state.maxResponseKb} KB).`,
        detailEn: `Response size (${(serializedResp.length / 1024).toFixed(1)} KB) exceeds max_response_kb (${this.state.maxResponseKb} KB).`,
        httpStatus: 502,
        jsonRpcCode: -32000,
      });
      const audit = await this.appendAudit({
        timestamp: now,
        tenantId: this.state.tenantId,
        method: rpcMethod,
        toolFullName: targetToolName,
        principalId: principal.id,
        tokenId: token.id,
        sessionId: session.id,
        httpStatus: 502,
        jsonRpcCode: -32000,
        outcome: 'denied',
        stage: 'forward_protect',
        reasonDe: `Antwort überschreitet max_response_kb (${this.state.maxResponseKb} KB).`,
        reasonEn: `Response exceeds max_response_kb (${this.state.maxResponseKb} KB).`,
        argsHash,
        sanitizedArgsHash,
      });
      return this.jsonRpcError(
        rpcId,
        -32000,
        `Upstream-Antwort überschreitet das Limit von ${this.state.maxResponseKb} KB.`,
        `Upstream response exceeds max_response_kb limit (${this.state.maxResponseKb} KB).`,
        502,
        trace,
        {},
        audit.event,
        originalArgsSnapshot,
        workingArgs
      );
    }

    const forwardNotesDe: string[] = ['Upstream erfolgreich'];
    const forwardNotesEn: string[] = ['Upstream succeeded'];
    if (piiRespRes.redactions.length > 0) {
      forwardNotesDe.push(`${piiRespRes.redactions.length} PII-Felder geschützt`);
      forwardNotesEn.push(`${piiRespRes.redactions.length} PII items protected`);
    }
    if (injectionDetected) {
      forwardNotesDe.push(`Prompt-Injection erkannt (Taint=${session.taintLevel})`);
      forwardNotesEn.push(`Prompt injection detected (taint=${session.taintLevel})`);
    }
    if (injectedCanary) {
      forwardNotesDe.push(`Canary ${injectedCanary} eingebettet`);
      forwardNotesEn.push(`Canary ${injectedCanary} embedded`);
    }

    trace.push({
      stage: 'forward_protect',
      status: injectionDetected ? 'warned' : 'passed',
      detailDe: forwardNotesDe.join(' · '),
      detailEn: forwardNotesEn.join(' · '),
      metadata: {
        prompt_injection: injectionDetected,
        taint_level: session.taintLevel,
        canary: injectedCanary,
      },
    });

    // Stage 10: Audit (fail-closed: if audit fails, do NOT deliver response!)
    const audit = await this.appendAudit({
      timestamp: now,
      tenantId: this.state.tenantId,
      method: rpcMethod,
      toolFullName: targetToolName,
      principalId: principal.id,
      tokenId: token.id,
      sessionId: session.id,
      httpStatus: 200,
      outcome: monitorWouldBlock ? 'monitor_would_block' : 'allowed',
      stage: 'audit',
      reasonDe: monitorWouldBlock
        ? `Erlaubt im Monitor-Modus (wäre blockiert: ${policyResult.reasonDe})`
        : `Aufruf "${targetToolName}" erfolgreich ausgeführt.`,
      reasonEn: monitorWouldBlock
        ? `Allowed in monitor mode (would be blocked: ${policyResult.reasonEn})`
        : `Call "${targetToolName}" executed successfully.`,
      argsHash,
      sanitizedArgsHash,
      metadata: {
        ...(safeArgsRes.overridden ? { safeargs_override: true } : {}),
        ...(injectionDetected ? { prompt_injection_detected: true, taint_level: session.taintLevel } : {}),
        ...(injectedCanary ? { canary_injected: injectedCanary } : {}),
        ...(monitorWouldBlock ? { monitor_would_block: true } : {}),
      },
    });

    if (!audit.ok) {
      return this.auditFailureResponse(rpcId, trace);
    }

    trace.push({
      stage: 'audit',
      status: 'passed',
      detailDe: `Audit-Eintrag #${audit.event!.seq} in Hash-Kette geschrieben.`,
      detailEn: `Audit event #${audit.event!.seq} appended to hash chain.`,
    });

    return {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Mcp-Session-Id': session.id,
      },
      body: {
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          content: [
            {
              type: 'text',
              text: serializedResp,
            },
          ],
          structuredContent: protectedResp,
        },
      },
      trace,
      originalArgs: originalArgsSnapshot,
      upstreamArgs: workingArgs,
      rawUpstreamResult: rawUpstream,
      protectedResult: protectedResp,
      auditEvent: audit.event,
    };
  }

  private auditFailureResponse(
    rpcId: string | number | null,
    trace: PipelineStageResult[]
  ): GatewayHttpResponse {
    trace.push({
      stage: 'audit',
      status: 'blocked',
      detailDe: 'Audit-Schreibvorgang fehlgeschlagen — Ergebnis wird verworfen (Fail-Closed).',
      detailEn: 'Audit write failed — result withheld (fail-closed).',
      httpStatus: 503,
      jsonRpcCode: -32603,
    });
    return this.jsonRpcError(
      rpcId,
      -32603,
      'Audit-Protokollierung fehlgeschlagen. Ergebnis kann nicht ausgeliefert werden.',
      'Audit write failed. Result cannot be delivered.',
      503,
      trace
    );
  }
}

export const PIPELINE_STAGES: {
  id: PipelineStageId;
  num: number;
  labelDe: string;
  labelEn: string;
}[] = [
  { id: 'admission', num: 1, labelDe: 'Zugang', labelEn: 'Admission' },
  { id: 'scope_visibility', num: 2, labelDe: 'Scope & Sicht', labelEn: 'Scope & Vis.' },
  { id: 'canary_check', num: 3, labelDe: 'Canary', labelEn: 'Canary' },
  { id: 'safeargs_schema', num: 4, labelDe: 'SafeArgs', labelEn: 'SafeArgs' },
  { id: 'secrets_loop_dlp', num: 5, labelDe: 'Secrets/DLP', labelEn: 'Secrets/DLP' },
  { id: 'policy_abac', num: 6, labelDe: 'Policy', labelEn: 'Policy' },
  { id: 'tool_limits', num: 7, labelDe: 'Limits', labelEn: 'Limits' },
  { id: 'live_approval', num: 8, labelDe: 'Freigabe', labelEn: 'Approval' },
  { id: 'forward_protect', num: 9, labelDe: 'Forward', labelEn: 'Forward' },
  { id: 'audit', num: 10, labelDe: 'Audit', labelEn: 'Audit' },
];
