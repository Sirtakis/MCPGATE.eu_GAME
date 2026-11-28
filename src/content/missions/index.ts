import {
  GatewaySimulator,
  createDefaultAcmeTools,
  createEmptyTenantState,
} from '../../engine/gateway-sim';
import { ADMIN_MISSIONS } from './admin-missions';
import { DEV_MISSIONS } from './dev-missions';
import { MissionDefinition } from './types';

export const INTRO_MISSION: MissionDefinition = {
  id: 'intro-what-is-mcp',
  numberLabel: 'INTRO',
  track: 'intro',
  taskMode: 'intro_drag',
  title: {
    de: 'Was ist MCP — und wozu ein Gateway?',
    en: 'What is MCP, and why a gateway?',
  },
  subtitle: {
    de: 'Ziehe das MCP Security Gateway zwischen Agent und Tool-Server und stoppe das Gehalts-Leak live',
    en: 'Place the MCP Security Gateway between the agent and tool servers and watch a leaked salary become [MASKIERT]',
  },
  character: 'mara',
  briefing: {
    de: [
      'Willkommen bei Acme GmbH! Mit dem Model Context Protocol (MCP) rufen KI-Agenten wie Kit direkt Firmen-Tools (CRM, HR, Docs) auf.',
      'Ohne Schutzschicht in der Mitte liest Kit ungefiltert vertrauliche Gehälter und darf beliebige Lösch- oder Export-Tools aufrufen.',
      'Ziehe das MCP Security & Audit Gateway in die Mitte zwischen Kit und unsere Tool-Server — und beobachte, was sofort passiert!',
    ],
    en: [
      'Welcome to Acme GmbH! With the Model Context Protocol (MCP), AI agents like Kit invoke company tools (CRM, HR, Docs) directly.',
      'Without a security layer in the middle, Kit reads raw salaries and can call destructive or outbound tools unchecked.',
      'Drag (or click to place) the MCP Security & Audit Gateway between Kit and the tool servers — and watch the live call transform!',
    ],
  },
  objectives: {
    de: [
      'Das MCP Security Gateway in den Datenpfad zwischen Agent und Servern einsetzen',
      'Kits Aufruf von hr.read_salaries durch das Gateway beobachten: 118.500 CHF wird zu [MASKIERT]',
    ],
    en: [
      'Place the MCP Security Gateway in the path between Agent and Tool Servers',
      'Watch Kit’s hr.read_salaries call pass through the gateway and turn 118,500 CHF into [MASKIERT]',
    ],
  },
  hints: {
    de: [
      'Ziehe die Kachel „MCP Security Gateway“ auf die markierte Mittelzone (oder klicke „Gateway hier einsetzen“).',
      'Klicke danach auf „Aufruf testen“, um den Unterschied zwischen direktem Zugriff und geschütztem Gateway zu sehen.',
      'Sobald das Gehalt als [MASKIERT] geschützt wurde, werden Control Room und Dev Lab auf der Campus-Karte freigeschaltet.',
    ],
    en: [
      'Drag the "MCP Security Gateway" block into the middle slot (or click "Place Gateway Here").',
      'Then click "Send Live Call" to compare direct unguarded access with the protected gateway.',
      'Once the salary turns into [MASKIERT], both the Control Room and Dev Lab unlock on the Campus Map.',
    ],
  },
  debrief: {
    de: [
      'Das Gateway sitzt als zentrale, fail-closed Kontrollstelle zwischen jedem KI-Agenten und deinen MCP-Servern.',
      'Jeder Aufruf durchläuft 10 feste Stationen: Authentifizierung, Sichtbarkeit, Canary, SafeArgs, PII/DLP, Policy, Limits, Freigabe, Forward und Hash-Audit.',
      'Ab jetzt sind beide Gebäude auf dem Acme-Campus parallel freigeschaltet: Control Room (Admin) & Dev Lab (Entwickler).',
    ],
    en: [
      'The gateway sits as a central, fail-closed checkpoint between every AI agent and your MCP servers.',
      'Every call passes 10 fixed stages: Admission, Visibility, Canary, SafeArgs, PII/DLP, Policy, Limits, Approval, Forward, and Hash-Chained Audit.',
      'Both campus buildings are now unlocked in parallel: Control Room (Admin) and Dev Lab (Developer).',
    ],
  },
  concepts: ['tenant', 'principal', 'pii_rule'],
  setup: async () => ({ state: createEmptyTenantState(), tokensByAlias: {} }),
  evaluate: ({ hintsUsed, uiAnswers }) => {
    const placed = Boolean(uiAnswers?.gatewayPlaced);
    const masked = Boolean(uiAnswers?.salaryMasked);
    const passed = placed && masked;
    return {
      passed,
      stars: passed ? (hintsUsed <= 1 ? 3 : 2) : 1,
      leastPrivilege: true,
      trustDelta: passed ? 8 : 0,
      checks: [
        { label: { de: 'Gateway zwischen Agent & Servern platziert', en: 'Gateway placed between Agent & Servers' }, passed: placed },
        { label: { de: 'Gehalts-Leak live zu [MASKIERT] geschützt', en: 'Leaked salary transformed to [MASKIERT]' }, passed: masked },
      ],
      summary: {
        de: passed
          ? 'Perfekter Einstieg! Control Room und Dev Lab sind jetzt geöffnet.'
          : 'Platziere das Gateway in der Mitte und starte den Test-Aufruf.',
        en: passed
          ? 'Great start! Both Control Room and Dev Lab are now unlocked.'
          : 'Place the gateway in the middle and trigger the live call.',
      },
    };
  },
};

export const NIGHT_SHIFT_MISSION: MissionDefinition = {
  id: 'final-night-shift',
  numberLabel: 'FINAL',
  track: 'final',
  taskMode: 'final_night_shift',
  title: { de: 'Nachtschicht', en: 'Night Shift' },
  subtitle: {
    de: '10-Minuten-Einsatz: vergiftetes Dokument, 65.000-EUR-Freigabe (Vier Augen), geleaktes Token & intakte Audit-Kette',
    en: '10-minute live incident: poisoned doc, 65,000 EUR four-eyes approval, leaked token revocation & intact audit chain',
  },
  character: 'mara',
  briefing: {
    de: [
      '22:15 Uhr — Alarm im Control Room! Drei Vorfälle laufen gleichzeitig über Kits Live-Feed ein:',
      '1) Ein Entwickler-Token von Ben wurde geleakt und ruft unbefugt Tools auf → sofort widerrufen (gilt ab sofort!).',
      '2) Eine echte 65.000-EUR-Opportunity wartet auf Live-Freigabe → unter Vier-Augen-Prinzip durch Mara freigeben.',
      '3) Kit hat ein vergiftetes Dokument gelesen und greift auf HR-Daten zu → PII-Maskierung aktiv halten und am Ende eine intakte Audit-Hashkette nachweisen!',
    ],
    en: [
      '22:15 — Red alert in the Control Room! Three overlapping incidents are hitting Kit’s live feed:',
      '1) A leaked API token is actively probing Acme servers → revoke it immediately (invalid right away!).',
      '2) A legitimate 65,000 EUR opportunity awaits live approval → approve it under four-eyes as Mara.',
      '3) Kit read a poisoned document and touched HR records → ensure PII masking stays active and verify an intact SHA-256 audit chain before shift end!',
    ],
  },
  objectives: {
    de: [
      'Geleaktes Token „Ben Staging Leak“ sofort widerrufen (401 für Angreifer)',
      '65.000-EUR-Freigabe unter Vier-Augen-Prinzip als Mara genehmigen',
      'PII-Regeln für salary & email aktivieren/aktiv halten (kein Klartext-Leak)',
      'SHA-256-Audit-Hashkette als „intakt“ verifizieren',
    ],
    en: [
      'Revoke the leaked token "Ben Staging Leak" immediately (attacker hits 401)',
      'Approve the 65,000 EUR opportunity under four-eyes as Mara',
      'Ensure PII rules mask salary & email (zero plaintext leaks)',
      'Verify the SHA-256 audit hash chain reports intact',
    ],
  },
  hints: {
    de: [
      'Starte zuerst mit dem geleakten Token im Tab „Token-Abwehr“: ein Klick auf „Widerrufen“ macht es sofort ungültig.',
      'Wechsle für die 65.000-EUR-Freigabe den Akteur auf „Mara (admin)“, sonst sperrt das Vier-Augen-Prinzip den Button.',
      'Aktiviere die PII-Schutzregeln für salary/email und klicke am Ende auf „Audit-Kette verifizieren“.',
    ],
    en: [
      'Start by revoking the leaked token — revocation takes effect immediately on the very next request.',
      'Switch the active approver to "Mara (admin)" to satisfy four-eyes on the 65,000 EUR approval.',
      'Ensure salary & email PII rules are enabled, then run the SHA-256 audit chain verification.',
    ],
  },
  debrief: {
    de: [
      'Nachtschicht erfolgreich abgeschlossen! Alle drei parallelen Sicherheitsvorfälle wurden unter realen Gateway-Regeln gemeistert.',
      'Sofortiger Token-Widerruf, Vier-Augen-Freigaben, PII-Maskierung, Canary/Taint-Schutz und lückenloses SHA-256-Auditing arbeiten nahtlos zusammen.',
      'Du bist bereit für den produktiven Betrieb des MCP Security & Audit Gateways!',
    ],
    en: [
      'Night Shift complete! You neutralized all three overlapping incidents under real gateway rules.',
      'Immediate token revocation, four-eyes approvals, PII redaction, canary/taint defenses, and hash-chained auditing worked together.',
      'You are ready to operate and build against the real MCP Security & Audit Gateway!',
    ],
  },
  concepts: ['api_token', 'four_eyes', 'pii_rule', 'canary_marker', 'audit_hash_chain'],
  setup: async () => {
    const state = createEmptyTenantState();
    state.mode = 'enforce';
    state.approvalRule = 'four_eyes';
    const { servers, tools } = await createDefaultAcmeTools(['crm', 'hr', 'docs', 'automation'], ['*']);
    state.servers = servers;
    state.tools = tools;
    state.toolsets = [
      {
        id: 'ts_night',
        name: 'Night Shift Ops',
        tools: [
          'crm.search_leads',
          'crm.update_opportunity',
          'hr.read_salaries',
          'docs.read_page',
          'automation.zap_send_email',
        ],
      },
    ];
    state.roles = [{ id: 'role_vertrieb', name: 'Vertrieb', toolsetIds: ['ts_night'] }];
    state.principals = [
      { id: 'pr_kit', name: 'Kit', type: 'agent', roleIds: ['role_vertrieb'] },
      { id: 'pr_leaked', name: 'Ben Staging Bot', type: 'agent', roleIds: ['role_vertrieb'] },
    ];
    state.policyVersions = [
      {
        version: 1,
        status: 'published',
        comment: 'Night shift production policy',
        publishedAt: Date.now(),
        rules: [
          { id: 'r_destr', tool_risk: 'destructive', effect: 'deny', priority: 1000, conditions: {} },
          {
            id: 'r_apr',
            tool_name: 'update_opportunity',
            effect: 'require_approval',
            priority: 500,
            conditions: { amount: { $gt: 5000 } },
          },
          { id: 'r_read', tool_risk: 'read', effect: 'allow', priority: 100, conditions: {} },
          { id: 'r_email', tool_name: 'zap_send_email', effect: 'allow', priority: 100, conditions: {} },
        ],
      },
    ];
    // Start with PII rules disabled so player must enable/verify them!
    state.piiRules = [
      {
        id: 'pii_sal',
        name: 'Mask Salary Field',
        enabled: false,
        kind: 'field',
        pattern: 'salary',
        action: 'mask',
        applies_to_roles: ['role_vertrieb'],
      },
      {
        id: 'pii_email',
        name: 'Mask Email Detector',
        enabled: false,
        kind: 'detector',
        detector: 'email',
        action: 'mask',
        applies_to_roles: ['role_vertrieb'],
      },
    ];
    const sim = new GatewaySimulator(state);
    const kitTok = await sim.issueToken({
      name: 'Kit Production Token',
      principalId: 'pr_kit',
      scopes: ['tools:list', 'tools:call'],
      toolsetIds: ['ts_night'],
      expiryDays: 60,
    });
    const leakedTok = await sim.issueToken({
      name: 'Ben Staging Leak',
      principalId: 'pr_leaked',
      scopes: ['tools:list', 'tools:call'],
      toolsetIds: ['ts_night'],
      expiryDays: 364,
    });
    return {
      state,
      tokensByAlias: { kit: kitTok.rawToken!, leaked: leakedTok.rawToken! },
      extra: { leakedTokenId: leakedTok.token!.id },
    };
  },
};

export const ALL_MISSIONS: MissionDefinition[] = [
  INTRO_MISSION,
  ...ADMIN_MISSIONS,
  ...DEV_MISSIONS,
  NIGHT_SHIFT_MISSION,
];

export function getMissionById(id: string): MissionDefinition | undefined {
  return ALL_MISSIONS.find((m) => m.id === id);
}

export * from './types';
export * from './admin-missions';
export * from './dev-missions';
