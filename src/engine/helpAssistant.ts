import { Language } from './types';

export type HelpScreenId = 'title' | 'map' | 'mission' | 'sandbox' | 'scene3d' | 'arena';

export interface HelpMissionContext {
  id: string;
  numberLabel: string;
  title: string;
  subtitle?: string;
  objectives?: string[];
}

export interface HelpContextPayload {
  screen: HelpScreenId;
  mission?: HelpMissionContext;
  trustScore?: number;
  completedMissions?: number;
  totalMissions?: number;
}

const VALID_SCREENS = new Set<HelpScreenId>([
  'title',
  'map',
  'mission',
  'sandbox',
  'scene3d',
  'arena',
]);

export function sanitizeHelpContext(raw: unknown): HelpContextPayload {
  if (!raw || typeof raw !== 'object') {
    return { screen: 'map' };
  }
  const obj = raw as Record<string, unknown>;
  const rawScreen = typeof obj.screen === 'string' ? (obj.screen as HelpScreenId) : 'map';
  const screen: HelpScreenId = VALID_SCREENS.has(rawScreen) ? rawScreen : 'map';

  let mission: HelpMissionContext | undefined;
  if (obj.mission && typeof obj.mission === 'object') {
    const m = obj.mission as Record<string, unknown>;
    const id = typeof m.id === 'string' ? m.id.trim().slice(0, 64) : '';
    const numberLabel = typeof m.numberLabel === 'string' ? m.numberLabel.trim().slice(0, 24) : '';
    const title = typeof m.title === 'string' ? m.title.trim().slice(0, 120) : '';
    const subtitle =
      typeof m.subtitle === 'string' ? m.subtitle.trim().slice(0, 240) : undefined;
    const objectives = Array.isArray(m.objectives)
      ? m.objectives
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 6)
          .map((item) => item.trim().slice(0, 200))
      : undefined;

    if (id && title) {
      mission = {
        id,
        numberLabel: numberLabel || 'MISSION',
        title,
        subtitle,
        objectives,
      };
    }
  }

  const trustScore =
    typeof obj.trustScore === 'number' && Number.isFinite(obj.trustScore)
      ? Math.max(0, Math.min(100, Math.round(obj.trustScore)))
      : undefined;
  const completedMissions =
    typeof obj.completedMissions === 'number' && Number.isFinite(obj.completedMissions)
      ? Math.max(0, Math.min(100, Math.round(obj.completedMissions)))
      : undefined;
  const totalMissions =
    typeof obj.totalMissions === 'number' && Number.isFinite(obj.totalMissions)
      ? Math.max(1, Math.min(100, Math.round(obj.totalMissions)))
      : undefined;

  return {
    screen,
    mission,
    trustScore,
    completedMissions,
    totalMissions,
  };
}

export function getHelpContextLabel(ctx: HelpContextPayload, lang: Language): string {
  if (ctx.screen === 'mission' && ctx.mission) {
    return `${ctx.mission.numberLabel} · ${ctx.mission.title}`;
  }
  switch (ctx.screen) {
    case 'title':
      return lang === 'de' ? 'Startseite' : 'Welcome Screen';
    case 'map':
      return lang === 'de' ? 'Campus-Karte' : 'Campus Map';
    case 'sandbox':
      return lang === 'de' ? 'Freie Sandbox' : 'Gateway Sandbox';
    case 'scene3d':
      return lang === 'de' ? '3D Gateway-Vault' : '3D Gateway Vault';
    case 'arena':
      return lang === 'de' ? 'Multiplayer-Arena' : 'Multiplayer Arena';
    default:
      return 'Gateway Academy';
  }
}

export function getContextualQuickPrompts(ctx: HelpContextPayload, lang: Language): string[] {
  if (ctx.screen === 'mission' && ctx.mission) {
    return lang === 'de'
      ? [
          `Gib mir einen gezielten Hinweis für ${ctx.mission.numberLabel} ohne die Lösung direkt zu verraten.`,
          `Welches MCP-Gateway-Sicherheitsprinzip trainiert ${ctx.mission.numberLabel}?`,
          'Warum könnte ein Aufruf mit 401, 403 oder 429 blockiert werden?',
        ]
      : [
          `Give me a helpful hint for ${ctx.mission.numberLabel} without spoiling the full solution.`,
          `What MCP Gateway security concept does ${ctx.mission.numberLabel} teach?`,
          'Why might a gateway request fail with HTTP 401, 403, or 429?',
        ];
  }

  if (ctx.screen === 'arena') {
    return lang === 'de'
      ? [
          'Wie funktioniert der Unterschied zwischen Free-Gast und Gmail-Konto in der Arena?',
          'Welche Strategie hilft bei schnellen Sicherheits-Vorfall-Runden?',
          'Wie wird meine Cloud-ELO-Wertung berechnet?',
        ]
      : [
          'How do Free guest mode and Gmail accounts differ in the Arena?',
          'What strategy helps me score higher in fast incident rounds?',
          'How is my Cloud ELO rating calculated?',
        ];
  }

  if (ctx.screen === 'scene3d') {
    return lang === 'de'
      ? [
          'Erkläre mir die 8 Sicherheits-Stufen im 3D Gateway-Vault.',
          'Was passiert zwischen PII-Maskierung und Policy-Engine?',
          'Wofür steht die SHA-256 Audit-Hashkette am Ausgang?',
        ]
      : [
          'Walk me through the 8 security pipeline stages in the 3D Vault.',
          'What happens between PII masking and the policy engine?',
          'Why is the SHA-256 audit hash chain important at egress?',
        ];
  }

  if (ctx.screen === 'sandbox') {
    return lang === 'de'
      ? [
          'Wie teste ich eine Default-Deny Policy in der Sandbox?',
          'Welche PII-Regel maskiert Gehälter und IBANs sicher?',
          'Wie provoziere ich einen Canary-Alarm zum Testen?',
        ]
      : [
          'How do I test a Default-Deny policy in the Sandbox?',
          'Which PII rule cleanly masks salaries and IBANs?',
          'How can I test a canary exfiltration alert?',
        ];
  }

  return lang === 'de'
    ? [
        'Wie schalte ich Control Room und Dev Lab auf der Campus-Karte frei?',
        'Wie funktionieren Tages-Challenge, Trust Score und meine Tages-Serie?',
        'Was macht ein MCP Security & Audit Gateway genau?',
      ]
    : [
        'How do I unlock the Control Room and Dev Lab on the Campus Map?',
        'How do the Daily Challenge, Trust Score, and Daily Streak work?',
        'What does an MCP Security & Audit Gateway actually do?',
      ];
}

export function buildHelpSystemInstruction(
  ctx: HelpContextPayload,
  lang: Language,
): string {
  const parts: string[] = [
    'You are the floating AI Help assistant inside Gateway Academy (Acme GmbH MCP Security & Audit Gateway interactive training platform).',
    'Give clear, practical, beginner-friendly yet technically accurate help in concise markdown-free plain text (short paragraphs or brief bullet points, typically 2–6 sentences unless the user asks for code).',
    'Topics you know deeply: MCP JSON-RPC 2.0 protocol (initialize, Mcp-Session-Id, tools/list, tools/call), Default-Deny ABAC policies, Least-Privilege roles/toolsets, PII/DLP masking, Canary & Taint prompt-injection defense, Four-Eyes human approvals, Rate limits (429), SHA-256 hash-chained audit logs, the Daily Security Challenge, Mission Streaks, Player Dashboard & Firestore Leaderboard, 3D Gateway Vault, and Multiplayer Arena.',
  ];

  const screenSummary = getHelpContextLabel(ctx, 'en');
  parts.push(`Current user screen: ${screenSummary}.`);

  if (ctx.mission) {
    parts.push(
      `Active mission: ${ctx.mission.numberLabel} - ${ctx.mission.title}${
        ctx.mission.subtitle ? ` (${ctx.mission.subtitle})` : ''
      }.`,
    );
    if (ctx.mission.objectives && ctx.mission.objectives.length > 0) {
      parts.push(`Mission objectives: ${ctx.mission.objectives.join(' | ')}.`);
    }
    parts.push(
      'When helping with an active mission, guide the player step by step and explain why each security control matters rather than only giving away raw answers.',
    );
  }

  if (typeof ctx.completedMissions === 'number' && typeof ctx.totalMissions === 'number') {
    parts.push(
      `Player progress: ${ctx.completedMissions}/${ctx.totalMissions} missions completed${
        typeof ctx.trustScore === 'number' ? `, Acme Trust Score ${ctx.trustScore}/100` : ''
      }.`,
    );
  }

  parts.push(
    lang === 'de'
      ? 'Respond in German unless the user explicitly writes in English.'
      : 'Respond in English unless the user explicitly writes in German.',
  );

  return parts.join(' ');
}

export interface ParsedSseEvent {
  chunk?: string;
  done?: boolean;
  model?: string;
  error?: string;
}

/**
 * Incrementally parses Server-Sent Events (`data: {...}\n\n`) from a streaming fetch buffer.
 */
export function parseSseBuffer(buffer: string): {
  events: ParsedSseEvent[];
  remainder: string;
} {
  const events: ParsedSseEvent[] = [];
  const frames = buffer.split('\n\n');
  const remainder = frames.pop() ?? '';

  for (const frame of frames) {
    const lines = frame.split('\n');
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n').trim();
    if (!payload) continue;
    try {
      const parsed = JSON.parse(payload) as ParsedSseEvent;
      if (parsed && typeof parsed === 'object') {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed/partial non-JSON lines
    }
  }

  return { events, remainder };
}
