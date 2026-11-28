import { BadgeId } from '../engine/storage';
import { Language } from '../engine/types';

export type CharacterId = 'mara' | 'ben' | 'kit' | 'auditor';

export interface CharacterProfile {
  id: CharacterId;
  name: Record<Language, string>;
  role: Record<Language, string>;
  avatarUrl: string;
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  mara: {
    id: 'mara',
    name: { de: 'Mara Lindner', en: 'Mara Lindner' },
    role: { de: 'IT-Leitung · Acme GmbH', en: 'Head of IT · Acme GmbH' },
    avatarUrl: '/src/assets/images/portrait_mara_it_head_1795884335822.jpg',
  },
  ben: {
    id: 'ben',
    name: { de: 'Ben Vogt', en: 'Ben Vogt' },
    role: { de: 'Agent-Entwickler · Acme GmbH', en: 'Agent Developer · Acme GmbH' },
    avatarUrl: '/src/assets/images/portrait_ben_developer_1795884336296.jpg',
  },
  kit: {
    id: 'kit',
    name: { de: 'Kit', en: 'Kit' },
    role: { de: 'Acme Vertriebs-Agent (KI)', en: 'Acme Sales Agent (AI)' },
    avatarUrl: '/src/assets/images/portrait_kit_sales_agent_1795884337613.jpg',
  },
  auditor: {
    id: 'auditor',
    name: { de: 'Die Prüferin', en: 'The Auditor' },
    role: { de: 'Externe Compliance-Prüfung', en: 'External Compliance Audit' },
    avatarUrl: '/src/assets/images/portrait_the_auditor_1795884337762.jpg',
  },
};

export const TITLE_BACKDROP_URL =
  '/src/assets/images/title_control_room_backdrop_1795884335267.jpg';

export interface BadgeDef {
  id: BadgeId;
  title: Record<Language, string>;
  description: Record<Language, string>;
}

export const BADGES: BadgeDef[] = [
  {
    id: 'default_deny',
    title: { de: 'Default Deny', en: 'Default Deny' },
    description: {
      de: 'Policy-Regelwerk mit expliziten Freigaben und implizitem Deny veröffentlicht.',
      en: 'Published a policy set with explicit allows and implicit deny.',
    },
  },
  {
    id: 'four_eyes',
    title: { de: 'Vier Augen', en: 'Four Eyes' },
    description: {
      de: 'Live-Freigabe nach dem Vier-Augen-Prinzip durch eine zweite berechtigte Person entschieden.',
      en: 'Resolved a live approval under the four-eyes rule using a second admin.',
    },
  },
  {
    id: 'canary_keeper',
    title: { de: 'Canary Keeper', en: 'Canary Keeper' },
    description: {
      de: 'Exfiltrations-Alarm durch Canary-Marker und Session-Tainting korrekt aufgeklärt.',
      en: 'Investigated an exfiltration canary alarm and tainted egress escalation.',
    },
  },
  {
    id: 'chain_of_custody',
    title: { de: 'Beweiskette', en: 'Chain of Custody' },
    description: {
      de: 'Manipulation in der SHA-256-Audit-Hashkette nachgewiesen.',
      en: 'Detected tampering inside the SHA-256 audit hash chain.',
    },
  },
  {
    id: 'clean_client',
    title: { de: 'Sauberer Client', en: 'Clean Client' },
    description: {
      de: 'Einen fehlertoleranten MCP-Client mit Session-Wiederverwendung und ohne Token-Leaks geschrieben.',
      en: 'Built a resilient MCP client with session reuse and zero token leaks.',
    },
  },
  {
    id: 'least_privilege',
    title: { de: 'Least Privilege', en: 'Least Privilege' },
    description: {
      de: 'Mehrere Missionen mit minimalen Rechten und 3 Sternen abgeschlossen.',
      en: 'Completed missions with minimal permissions and 3-star least privilege.',
    },
  },
];

export const UI_TEXT = {
  appTitle: { de: 'Gateway Academy', en: 'Gateway Academy' },
  subtitle: {
    de: 'Lernspiel für das MCP Security & Audit Gateway · Acme GmbH',
    en: 'Training Game for the MCP Security & Audit Gateway · Acme GmbH',
  },
  startGame: { de: 'Schicht beginnen', en: 'Start Shift' },
  continueShift: { de: 'Schicht fortsetzen', en: 'Continue Shift' },
  campusMap: { de: 'Campus-Karte', en: 'Campus Map' },
  controlRoom: { de: 'Control Room', en: 'Control Room' },
  controlRoomSub: { de: 'Admin-Pfad · Konfiguration & Betrieb', en: 'Admin Track · Configuration & Operations' },
  devLab: { de: 'Dev Lab', en: 'Dev Lab' },
  devLabSub: { de: 'Entwickler-Pfad · JSON-RPC & Client-Code', en: 'Developer Track · JSON-RPC & Client Code' },
  nightShift: { de: 'Nachtschicht', en: 'Night Shift' },
  nightShiftSub: {
    de: 'Finale Schicht · Admin & Dev kombiniert (10 Min)',
    en: 'Final Shift · Combined Admin & Dev (10 min)',
  },
  sandbox: { de: 'Sandbox', en: 'Sandbox' },
  sandboxSub: {
    de: 'Freies Spiel mit allen Acme-Servern & vollem Gateway',
    en: 'Free play with all Acme servers & full simulated gateway',
  },
  fieldGuide: { de: 'Feldführer', en: 'Field Guide' },
  playerDashboard: { de: 'Dashboard', en: 'Dashboard' },
  vault3d: { de: '3D-Vault', en: '3D Vault' },
  mentorChat: { de: 'KI-Mentor', en: 'AI Mentor' },
  voiceBriefing: { de: 'Live-Voice', en: 'Live Voice' },
  videoStudio: { de: 'Video-Studio', en: 'Video Studio' },
  trustScore: { de: 'Trust Score', en: 'Trust Score' },
  stars: { de: 'Sterne', en: 'Stars' },
  badges: { de: 'Abzeichen', en: 'Badges' },
  briefing: { de: 'Briefing', en: 'Briefing' },
  hints: { de: 'Hinweise', en: 'Hints' },
  runSimulation: { de: 'Kit-Aufrufe ausführen', en: "Run Kit's Calls" },
  verifyMission: { de: 'Ergebnis prüfen', en: 'Verify Mission' },
  debrief: { de: 'Auswertung', en: 'Debrief' },
  learnMore: { de: 'Mehr im Feldführer', en: 'Learn more in Field Guide' },
  nextMission: { de: 'Zur Campus-Karte', en: 'Back to Campus Map' },
  retryMission: { de: 'Erneut spielen', en: 'Replay Mission' },
  pipelineTitle: { de: 'Gateway-Pipeline (10 Stationen · Fail-Closed)', en: 'Gateway Pipeline (10 Stations · Fail-Closed)' },
  exportSave: { de: 'Fortschritt exportieren', en: 'Export Progress' },
  importSave: { de: 'Fortschritt importieren', en: 'Import Progress' },
  resetSave: { de: 'Zurücksetzen', en: 'Reset Progress' },
  lockedIntro: {
    de: 'Schließe zuerst das Intro ab, um beide Gebäude freizuschalten.',
    en: 'Complete the Intro first to unlock both campus buildings.',
  },
  desktopNote: {
    de: 'Hinweis: Das Dev Lab ist am besten auf einem Laptop oder Desktop-Bildschirm bedienbar.',
    en: 'Note: The Dev Lab is best experienced on a laptop or desktop screen.',
  },
} as const;

export function t(pair: { de: string; en: string }, lang: Language): string {
  return pair[lang];
}
