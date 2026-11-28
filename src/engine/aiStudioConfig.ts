import { Language } from './types';

export type ChatModelId =
  | 'gemini-4-carbon'
  | 'gemini-4-neon'
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite';

export type ChatPersonaId = 'mara' | 'ben' | 'kit' | 'quick';

export type VideoAspectRatio = '16:9' | '9:16';
export type VideoDuration = '5s' | '8s' | '10s';
export type VideoResolution = '720p' | '1080p';
export type LiveVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export const LIVE_VOICE_MODEL = 'gemini-3.8-live';
export const VIDEO_GENERATION_MODEL = 'gemini-omni-1.2-flash';

export const ALLOWED_CHAT_MODELS: readonly ChatModelId[] = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export const ALLOWED_LIVE_VOICES: readonly LiveVoiceName[] = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
] as const;

export const ALLOWED_VIDEO_ASPECT_RATIOS: readonly VideoAspectRatio[] = ['16:9', '9:16'] as const;
export const ALLOWED_VIDEO_DURATIONS: readonly VideoDuration[] = ['5s', '8s', '10s'] as const;
export const ALLOWED_VIDEO_RESOLUTIONS: readonly VideoResolution[] = ['720p', '1080p'] as const;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface ChatPersonaConfig {
  id: ChatPersonaId;
  model: ChatModelId;
  name: Record<Language, string>;
  role: Record<Language, string>;
  capabilityTag: Record<Language, string>;
  description: Record<Language, string>;
  systemInstruction: string;
  starters: Record<Language, string[]>;
}

export const CHAT_PERSONAS: readonly ChatPersonaConfig[] = [
  {
    id: 'kit',
    model: 'gemini-4-hydrogen',
    name: { de: 'Kit · Gateway-Guide', en: 'Kit · Gateway Guide' },
    role: { de: 'Allgemeine MCP-Fragen', en: 'General MCP Q&A' },
    capabilityTag: { de: 'Allgemein · Hydrogen', en: 'General · Hydrogen' },
    description: {
      de: 'Erklärt MCP-Grundlagen, Gateway-Pipeline-Stufen und Acme-GmbH-Missionen klar und praxisnah.',
      en: 'Explains MCP fundamentals, gateway pipeline stages, and Acme GmbH missions clearly.',
    },
    systemInstruction:
      'You are Kit, the friendly AI Guide at Acme GmbH inside Gateway Academy. Help the user understand the MCP Security & Audit Gateway (Admission, Scope, Policies, PII Masking, Injection Defense, Four-Eyes Approvals, Upstream Routing, Audit SHA-256 Chain). Match the user language (German or English). Keep responses crisp, accurate, and practical.',
    starters: {
      de: [
        'Wie schützt die Default-Deny-Policy vor Tool-Missbrauch?',
        'Was passiert, wenn mein Mcp-Session-Id Header fehlt?',
        'Erkläre mir das Vier-Augen-Prinzip bei Freigaben.',
      ],
      en: [
        'How does Default Deny protect against unauthorized tool calls?',
        'What happens if my Mcp-Session-Id header is missing?',
        'Explain how four-eyes approvals work in the gateway.',
      ],
    },
  },
  {
    id: 'mara',
    model: 'gemini-4-carbon',
    name: { de: 'Mara · Sicherheitsarchitektin', en: 'Mara · Security Architect' },
    role: { de: 'Tiefes Sicherheits-Reasoning', en: 'Deep Security Reasoning' },
    capabilityTag: { de: 'Deep Reasoning · Carbon', en: 'Deep Reasoning · Carbon' },
    description: {
      de: 'Für tiefgehende Policy-Audits, Bedrohungsmodelle, Prompt-Injection-Analysen und Compliance-Beweisketten.',
      en: 'For deep policy audits, threat modeling, prompt injection forensics, and compliance chains.',
    },
    systemInstruction:
      'You are Mara Lindner, Head of IT & Principal Security Architect at Acme GmbH in Gateway Academy. Provide rigorous, structured deep-reasoning security analysis on MCP Gateway threat models, least-privilege policy design, canary exfiltration detection, session tainting, and tamper-evident SHA-256 audit chains. Match the user language (German or English). Be calm, thorough, and concise.',
    starters: {
      de: [
        'Analysiere ein Bedrohungsszenario: indirekte Prompt Injection über CRM-Notizen.',
        'Wie entwerfe ich eine Least-Privilege-Policy für einen Vertriebs-Agenten?',
        'Wie erkenne ich manipulierte Einträge in der SHA-256-Audit-Hashkette?',
      ],
      en: [
        'Threat-model an indirect prompt injection hidden inside CRM notes.',
        'How should I design a least-privilege policy for a sales AI agent?',
        'How do I verify tamper-evidence across a SHA-256 audit hash chain?',
      ],
    },
  },
  {
    id: 'ben',
    model: 'gemini-4-neon',
    name: { de: 'Ben · MCP-Client-Entwickler', en: 'Ben · MCP Client Dev' },
    role: { de: 'Komplexe Coding- & Protokoll-Hilfe', en: 'Complex Coding & Protocol Help' },
    capabilityTag: { de: 'Komplex · Neon', en: 'Complex · Neon' },
    description: {
      de: 'Hilft bei JSON-RPC-Payloads, Session-Lifecycle, Backoff-Retries, 403/429-Handling und sauberem Client-Code.',
      en: 'Helps with JSON-RPC payloads, session lifecycle, retry/backoff logic, and clean MCP client code.',
    },
    systemInstruction:
      'You are Ben Vogt, Senior Agent Developer at Acme GmbH in Gateway Academy. Help developers build clean, resilient MCP JSON-RPC 2.0 clients against the MCP Security Gateway: initialize handshake without Mcp-Session-Id, reusing Mcp-Session-Id on tools/list and tools/call, handling HTTP 401/403/429/400 gracefully, and never logging mcpg_test_ tokens. Match the user language (German or English). Provide concise, production-quality TypeScript or JSON examples.',
    starters: {
      de: [
        'Zeig mir einen sauberen TypeScript-Client für initialize + tools/call.',
        'Wie behandle ich HTTP 429 Rate Limits mit Exponential Backoff?',
        'Warum schlägt mein JSON-RPC Request mit 400 fehl?',
      ],
      en: [
        'Show me a clean TypeScript client for initialize + tools/call.',
        'How should my agent handle HTTP 429 rate limits with backoff?',
        'Why does my JSON-RPC request fail with HTTP 400?',
      ],
    },
  },
  {
    id: 'quick',
    model: 'gemini-3.1-flash-lite',
    name: { de: 'Schnell-Index · Flash Lite', en: 'Quick Reference · Flash Lite' },
    role: { de: 'Sofortige Fehlercode- & Syntax-Checks', en: 'Instant Error Code & Syntax Checks' },
    capabilityTag: { de: 'Ultraschnell · Flash Lite', en: 'Fast · Flash Lite' },
    description: {
      de: 'Ultraschnelle Kurzantworten zu HTTP-Statuscodes, JSON-RPC-Fehlern, Scopes und Token-Formaten.',
      en: 'Ultra-fast short answers for HTTP status codes, JSON-RPC errors, scopes, and token formats.',
    },
    systemInstruction:
      'You are the Gateway Academy Quick Reference assistant. Give ultra-concise, direct answers (2-5 lines max) about MCP Security Gateway status codes, scopes (tools:list, tools:call), token format (mcpg_test_ + 64 hex), rate limit (60 calls/min), and PII masking rules. Match the user language (German or English).',
    starters: {
      de: [
        'Welche Scopes braucht tools/call?',
        'Wie lautet das genaue Token-Format im Gateway?',
        'Unterschied zwischen HTTP 401 und 403 im Gateway?',
      ],
      en: [
        'Which scope does tools/call require?',
        'What is the exact gateway token format?',
        'Difference between HTTP 401 and 403 in the gateway?',
      ],
    },
  },
];

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export function getPersonaById(id: string | undefined): ChatPersonaConfig {
  return CHAT_PERSONAS.find((p) => p.id === id) ?? CHAT_PERSONAS[0];
}

export function isValidChatModel(model: string): model is ChatModelId {
  return (ALLOWED_CHAT_MODELS as readonly string[]).includes(model);
}

export function isValidVideoAspectRatio(ratio: string): ratio is VideoAspectRatio {
  return (ALLOWED_VIDEO_ASPECT_RATIOS as readonly string[]).includes(ratio);
}

export function isValidVideoDuration(duration: string): duration is VideoDuration {
  return (ALLOWED_VIDEO_DURATIONS as readonly string[]).includes(duration);
}

export function isValidVideoResolution(res: string): res is VideoResolution {
  return (ALLOWED_VIDEO_RESOLUTIONS as readonly string[]).includes(res);
}

export function isValidLiveVoice(voice: string): voice is LiveVoiceName {
  return (ALLOWED_LIVE_VOICES as readonly string[]).includes(voice);
}

export function sanitizeChatHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatTurn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec.role === 'model' ? 'model' : rec.role === 'user' ? 'user' : null;
    const text = typeof rec.text === 'string' ? rec.text.trim() : '';
    if (role && text.length > 0) {
      cleaned.push({ role, text: text.slice(0, 8000) });
    }
  }
  return cleaned.slice(-30);
}

export function validateVideoPrompt(prompt: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof prompt !== 'string' || prompt.trim().length < 3) {
    return { ok: false, error: 'Please enter a descriptive prompt (at least 3 characters).' };
  }
  return { ok: true, text: prompt.trim().slice(0, 1500) };
}

export function validateImageUpload(
  mimeType: unknown,
  base64Data: unknown
): { ok: true; mimeType: string; data: string } | { ok: false; error: string } {
  if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.' };
  }
  if (typeof base64Data !== 'string' || base64Data.trim().length < 16) {
    return { ok: false, error: 'Please upload a valid image file.' };
  }
  // Cap base64 size (~15MB raw ~ 20MB base64)
  if (base64Data.length > 20 * 1024 * 1024) {
    return { ok: false, error: 'Image is too large. Please use an image under 15 MB.' };
  }
  return { ok: true, mimeType, data: base64Data.trim() };
}
