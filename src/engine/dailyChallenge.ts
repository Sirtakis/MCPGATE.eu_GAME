import { Language } from './types';

export type DailyChallengeCategory =
  | 'dlp'
  | 'policy'
  | 'auth'
  | 'audit'
  | 'canary'
  | 'isolation';

export interface DailyChallengeOption {
  value: string;
  label: Record<Language, string>;
}

export interface DailyChallengeControl {
  id: string;
  label: Record<Language, string>;
  options: DailyChallengeOption[];
  defaultValue: string;
  correctValue: string;
  rationale: Record<Language, string>;
}

export interface DailyChallengeDefinition {
  id: string;
  code: string;
  category: DailyChallengeCategory;
  bonusTrustPoints: number;
  title: Record<Language, string>;
  scenario: Record<Language, string>;
  controls: DailyChallengeControl[];
}

export interface DailyChallengeControlResult {
  controlId: string;
  correct: boolean;
  rationale: Record<Language, string>;
}

export interface DailyChallengeEvaluation {
  passed: boolean;
  correctCount: number;
  totalCount: number;
  bonusTrustPoints: number;
  controlResults: DailyChallengeControlResult[];
}

export const DAILY_CHALLENGES: DailyChallengeDefinition[] = [
  {
    id: 'dc-zero-trust-hr',
    code: 'DC-01',
    category: 'dlp',
    bonusTrustPoints: 8,
    title: {
      de: 'Zero-Trust HR-Gehaltsschild',
      en: 'Zero-Trust HR Salary Shield',
    },
    scenario: {
      de: 'Ein neuer Support-Agent fragt HR-Daten ab. Verhindere Klartext-Gehaltsleaks, erzwinge Default-Deny und schütze Antwortfelder per DLP-Maskierung.',
      en: 'A new support agent is querying HR tools. Prevent plaintext salary leaks, enforce default-deny policy, and redact sensitive response fields.',
    },
    controls: [
      {
        id: 'gateway_mode',
        label: { de: 'Gateway-Durchsetzungsmodus', en: 'Gateway Enforcement Mode' },
        options: [
          { value: 'shadow', label: { de: 'Shadow (nur protokollieren)', en: 'Shadow (log only)' } },
          { value: 'enforce', label: { de: 'Enforce (Fail-Closed blockieren)', en: 'Enforce (fail-closed block)' } },
        ],
        defaultValue: 'shadow',
        correctValue: 'enforce',
        rationale: {
          de: 'Shadow-Modus verhindert keine Datenleaks; Produktivschutz erfordert Enforce.',
          en: 'Shadow mode never blocks leaks; production protection requires Enforce mode.',
        },
      },
      {
        id: 'pii_action',
        label: { de: 'PII-Regel für Feld „salary“', en: 'PII Action for "salary" Field' },
        options: [
          { value: 'allow', label: { de: 'Klartext durchreichen', en: 'Pass through plaintext' } },
          { value: 'mask', label: { de: 'Mit [MASKIERT] redigieren', en: 'Mask as [MASKIERT]' } },
          { value: 'log', label: { de: 'Nur Warnung im Log', en: 'Log warning only' } },
        ],
        defaultValue: 'allow',
        correctValue: 'mask',
        rationale: {
          de: 'DLP-Maskierung ersetzt vertrauliche Gehälter bevor sie das Agenten-Kontextfenster erreichen.',
          en: 'DLP masking redacts confidential salaries before they ever enter the agent context.',
        },
      },
      {
        id: 'default_policy',
        label: { de: 'Fallback-Policy ohne Treffer', en: 'Unmatched Policy Fallback' },
        options: [
          { value: 'allow_all', label: { de: 'Default-Allow', en: 'Default-Allow' } },
          { value: 'default_deny', label: { de: 'Default-Deny', en: 'Default-Deny' } },
        ],
        defaultValue: 'allow_all',
        correctValue: 'default_deny',
        rationale: {
          de: 'Default-Deny stellt sicher, dass neue oder unbekannte Tools standardmäßig blockiert werden.',
          en: 'Default-Deny ensures newly registered or unknown tools are blocked by default.',
        },
      },
    ],
  },
  {
    id: 'dc-four-eyes-treasury',
    code: 'DC-02',
    category: 'policy',
    bonusTrustPoints: 9,
    title: {
      de: 'Vier-Augen-Freigabe für Deals',
      en: 'Four-Eyes High-Value Approval Gate',
    },
    scenario: {
      de: 'Vertriebs-Agenten aktualisieren Opportunities über 10.000 EUR. Konfiguriere strikte Vier-Augen-Freigabe und blockiere destruktive CRM-Löschungen.',
      en: 'Sales agents are updating deals above 10,000 EUR. Enforce strict four-eyes human approval and block destructive CRM delete operations.',
    },
    controls: [
      {
        id: 'approval_mode',
        label: { de: 'Freigaberegel (Approval)', en: 'Approval Governance Rule' },
        options: [
          { value: 'self_approve', label: { de: 'Selbstfreigabe erlaubt', en: 'Self-approval allowed' } },
          { value: 'four_eyes', label: { de: 'Vier-Augen-Prinzip (anderer Prüfer)', en: 'Four-eyes (distinct reviewer)' } },
        ],
        defaultValue: 'self_approve',
        correctValue: 'four_eyes',
        rationale: {
          de: 'Vier-Augen-Freigabe verhindert, dass ein einzelner Akteur oder kompromittierter Account kritische Buchungen durchwinkt.',
          en: 'Four-eyes ensures no single requester or compromised account can self-approve high-risk changes.',
        },
      },
      {
        id: 'amount_threshold',
        label: { de: 'Schwellenwert für Freigabepflicht', en: 'Approval Trigger Condition' },
        options: [
          { value: 'none', label: { de: 'Keine Bedingung (immer erlauben)', en: 'No condition (always allow)' } },
          { value: 'gt_10000', label: { de: 'amount > 10.000 EUR', en: 'amount > 10,000 EUR' } },
        ],
        defaultValue: 'none',
        correctValue: 'gt_10000',
        rationale: {
          de: 'Bedingte Policy-Regeln verlangen nur ab dem vereinbarten Risiko-Limit eine Freigabe.',
          en: 'Conditional policy rules enforce human review right above the risk threshold.',
        },
      },
      {
        id: 'destructive_effect',
        label: { de: 'Regel für tool_risk = destructive', en: 'Rule for tool_risk = destructive' },
        options: [
          { value: 'allow', label: { de: 'Allow', en: 'Allow' } },
          { value: 'deny', label: { de: 'Deny (Priorität 1000)', en: 'Deny (Priority 1000)' } },
        ],
        defaultValue: 'allow',
        correctValue: 'deny',
        rationale: {
          de: 'Hoch priorisierte Deny-Regeln für destruktive Tools schützen vor versehentlichem Datenverlust.',
          en: 'High-priority deny rules on destructive tools prevent irreversible data wipes.',
        },
      },
    ],
  },
  {
    id: 'dc-canary-exfil',
    code: 'DC-03',
    category: 'canary',
    bonusTrustPoints: 8,
    title: {
      de: 'Canary-Falle gegen Prompt Injection',
      en: 'Canary Trap Against Prompt Injection',
    },
    scenario: {
      de: 'Ein vergiftetes Wiki-Dokument versucht, interne Daten per E-Mail auszuleiten. Aktiviere Canary-Marker, Taint-Sperre und Outbound-Blockade.',
      en: 'A poisoned wiki page tries to exfiltrate internal notes via outbound email. Enable canary markers, session tainting, and outbound blocking.',
    },
    controls: [
      {
        id: 'canary_injection',
        label: { de: 'Canary-Marker in Dokumenten', en: 'Document Canary Marker Injection' },
        options: [
          { value: 'off', label: { de: 'Deaktiviert', en: 'Disabled' } },
          { value: 'enabled', label: { de: 'Aktiv (unsichtbare Prüfmarken)', en: 'Enabled (traceable markers)' } },
        ],
        defaultValue: 'off',
        correctValue: 'enabled',
        rationale: {
          de: 'Canary-Marker machen verdeckte Datenabflüsse sofort erkennbar.',
          en: 'Canary markers immediately expose covert data exfiltration attempts.',
        },
      },
      {
        id: 'taint_reaction',
        label: { de: 'Reaktion bei Canary-Treffer', en: 'Action on Canary Detection' },
        options: [
          { value: 'ignore', label: { de: 'Weiterleiten & ignorieren', en: 'Forward & ignore' } },
          { value: 'quarantine_block', label: { de: 'Session als tainted markieren & blockieren', en: 'Taint session & block outbound' } },
        ],
        defaultValue: 'ignore',
        correctValue: 'quarantine_block',
        rationale: {
          de: 'Session-Tainting stoppt nachgelagerte Exfiltrationsversuche im selben Agenten-Lauf.',
          en: 'Session tainting cuts off follow-up exfiltration calls within the compromised run.',
        },
      },
      {
        id: 'outbound_scope',
        label: { de: 'Externes Mail-Tool für Docs-Leser', en: 'Outbound Email Tool for Docs Reader' },
        options: [
          { value: 'unrestricted', label: { de: 'Unbeschränkt erlauben', en: 'Allow unrestricted' } },
          { value: 'require_approval', label: { de: 'Nur mit Freigabe / Allowlist', en: 'Require approval / allowlist' } },
        ],
        defaultValue: 'unrestricted',
        correctValue: 'require_approval',
        rationale: {
          de: 'Externe Kommunikations-Tools dürfen nie unkontrolliert mit vertraulichen Lese-Tools kombiniert werden.',
          en: 'Outbound communication tools must be gated whenever an agent reads untrusted or internal docs.',
        },
      },
    ],
  },
  {
    id: 'dc-token-hygiene',
    code: 'DC-04',
    category: 'auth',
    bonusTrustPoints: 7,
    title: {
      de: 'Kurzlebige Agenten-Tokens härten',
      en: 'Ephemeral Agent Token Hardening',
    },
    scenario: {
      de: 'Ein CI-Bot benötigt nur Lesezugriff auf ein CRM-Toolset. Begrenze Laufzeit, Scopes und Toolset-Bindung strikt nach Least Privilege.',
      en: 'A CI bot only needs read access to one CRM toolset. Lock down token lifetime, OAuth scopes, and toolset binding to strict least privilege.',
    },
    controls: [
      {
        id: 'token_ttl',
        label: { de: 'Token-Gültigkeit (TTL)', en: 'Token Lifetime (TTL)' },
        options: [
          { value: '365d', label: { de: '365 Tage (langlebig)', en: '365 days (long-lived)' } },
          { value: '7d', label: { de: '7 Tage mit Rotation', en: '7 days with rotation' } },
        ],
        defaultValue: '365d',
        correctValue: '7d',
        rationale: {
          de: 'Kurzlebige Tokens minimieren das Schadensfenster bei einem Secret-Leak.',
          en: 'Short-lived tokens sharply limit blast radius if a credential leaks.',
        },
      },
      {
        id: 'token_scopes',
        label: { de: 'Zugewiesene Token-Scopes', en: 'Assigned Token Scopes' },
        options: [
          { value: 'admin_star', label: { de: 'admin:* + tools:*', en: 'admin:* + tools:*' } },
          { value: 'tools_read', label: { de: 'Nur tools:list & tools:call', en: 'Only tools:list & tools:call' } },
        ],
        defaultValue: 'admin_star',
        correctValue: 'tools_read',
        rationale: {
          de: 'Ein normaler Agenten-Client benötigt niemals administrative Policy-Scopes.',
          en: 'Runtime agent tokens should never carry administrative policy-write scopes.',
        },
      },
      {
        id: 'toolset_binding',
        label: { de: 'Toolset-Bindung', en: 'Toolset Binding' },
        options: [
          { value: 'wildcard', label: { de: 'Alle Server (*)', en: 'All servers (*)' } },
          { value: 'crm_read_only', label: { de: 'Nur ts_crm_readonly', en: 'Only ts_crm_readonly' } },
        ],
        defaultValue: 'wildcard',
        correctValue: 'crm_read_only',
        rationale: {
          de: 'Toolset-Bindung macht HR- und Finanz-Tools für diesen Token komplett unsichtbar.',
          en: 'Toolset scoping hides HR and finance tools entirely from the bot.',
        },
      },
    ],
  },
  {
    id: 'dc-safeargs-sql',
    code: 'DC-05',
    category: 'policy',
    bonusTrustPoints: 8,
    title: {
      de: 'SafeArgs Parameter-Schutzwall',
      en: 'SafeArgs Parameter Guardrail',
    },
    scenario: {
      de: 'Ein Report-Tool akzeptiert Suchfilter und Dateipfade. Härte die SafeArgs-Validierung gegen Path-Traversal und unbegrenzte Wildcards.',
      en: 'A reporting tool accepts query filters and export paths. Harden SafeArgs schema validation against path traversal and unbounded wildcards.',
    },
    controls: [
      {
        id: 'schema_strictness',
        label: { de: 'JSON-Schema Validierung', en: 'JSON Schema Validation' },
        options: [
          { value: 'permissive', label: { de: 'Unbekannte Felder erlauben', en: 'Allow unknown properties' } },
          { value: 'strict', label: { de: 'Strict (additionalProperties: false)', en: 'Strict (additionalProperties: false)' } },
        ],
        defaultValue: 'permissive',
        correctValue: 'strict',
        rationale: {
          de: 'Strikte Schemata blockieren Parameter-Injection über unerwartete Zusatzfelder.',
          en: 'Strict schemas reject hidden parameter smuggling via unexpected fields.',
        },
      },
      {
        id: 'path_guard',
        label: { de: 'Pfad-Prüfung (SafeArgs)', en: 'Path Traversal Guard' },
        options: [
          { value: 'none', label: { de: 'Keine Pfadprüfung', en: 'No path validation' } },
          { value: 'block_dotdot', label: { de: 'Blockiere „..“ und absolute Pfade', en: 'Block ".." and absolute paths' } },
        ],
        defaultValue: 'none',
        correctValue: 'block_dotdot',
        rationale: {
          de: 'Das Blockieren von Traversal-Sequenzen verhindert Zugriff auf sensible Systemdateien.',
          en: 'Blocking traversal sequences stops agents from escaping the report directory.',
        },
      },
      {
        id: 'max_rows',
        label: { de: 'Limit für max_rows Parameter', en: 'Cap on max_rows Parameter' },
        options: [
          { value: 'unlimited', label: { de: 'Unbegrenzt', en: 'Unlimited' } },
          { value: 'cap_100', label: { de: 'Maximal 100 Zeilen pro Aufruf', en: 'Maximum 100 rows per call' } },
        ],
        defaultValue: 'unlimited',
        correctValue: 'cap_100',
        rationale: {
          de: 'Harte Obergrenzen verhindern Massen-Extraktion kompletter Datenbanktabellen.',
          en: 'Hard argument bounds prevent bulk table exfiltration in a single tool call.',
        },
      },
    ],
  },
  {
    id: 'dc-audit-chain',
    code: 'DC-06',
    category: 'audit',
    bonusTrustPoints: 9,
    title: {
      de: 'Manipulationssichere Audit-Kette',
      en: 'Tamper-Evident Audit Chain Lockdown',
    },
    scenario: {
      de: 'Vor dem Quartals-Audit muss jede Tool-Ausführung kryptografisch verkettet, PII-bereinigt und unveränderbar archiviert werden.',
      en: 'Before the quarterly security audit, guarantee every tool invocation is hash-chained, redacted of secrets, and stored append-only.',
    },
    controls: [
      {
        id: 'hash_chaining',
        label: { de: 'Integritätsverfahren im Audit-Log', en: 'Audit Log Integrity Mode' },
        options: [
          { value: 'plain', label: { de: 'Einfache Textzeilen ohne Hash', en: 'Plain text rows without hashes' } },
          { value: 'sha256_chain', label: { de: 'SHA-256 Hashkette (prev_hash)', en: 'SHA-256 hash chain (prev_hash)' } },
        ],
        defaultValue: 'plain',
        correctValue: 'sha256_chain',
        rationale: {
          de: 'Eine SHA-256-Hashkette deckt jede nachträgliche Löschung oder Änderung sofort auf.',
          en: 'A SHA-256 hash chain immediately reveals any deleted or altered log entry.',
        },
      },
      {
        id: 'secret_redaction',
        label: { de: 'Bearer-Tokens im Audit-Payload', en: 'Bearer Tokens in Audit Payload' },
        options: [
          { value: 'store_raw', label: { de: 'Klartext-Token speichern', en: 'Store raw token string' } },
          { value: 'hash_prefix', label: { de: 'Nur Token-ID & Prefix loggen', en: 'Log token ID & prefix only' } },
        ],
        defaultValue: 'store_raw',
        correctValue: 'hash_prefix',
        rationale: {
          de: 'Rohe Zugangsdaten im Audit-Log würden selbst ein schweres Sicherheitsrisiko darstellen.',
          en: 'Logging raw bearer credentials turns audit storage into a credential leak.',
        },
      },
      {
        id: 'storage_mutability',
        label: { de: 'Schreibmodus der Audit-Tabelle', en: 'Audit Store Write Mode' },
        options: [
          { value: 'editable', label: { de: 'Editierbar durch Admins', en: 'Editable by admins' } },
          { value: 'append_only', label: { de: 'Strikt Append-Only (WORM)', en: 'Strictly Append-Only (WORM)' } },
        ],
        defaultValue: 'editable',
        correctValue: 'append_only',
        rationale: {
          de: 'Append-Only schützt die Beweiskette selbst gegen privilegierte Insider.',
          en: 'Append-only storage protects forensic evidence even against privileged insiders.',
        },
      },
    ],
  },
  {
    id: 'dc-toolset-scoping',
    code: 'DC-07',
    category: 'isolation',
    bonusTrustPoints: 7,
    title: {
      de: 'Least-Privilege CRM-Sichtbarkeit',
      en: 'Least-Privilege CRM Visibility',
    },
    scenario: {
      de: 'Ein Praktikanten-Bot soll Kundenkontakte suchen, aber niemals HR- oder Admin-Tools in tools/list sehen.',
      en: 'An intern assistant should search CRM contacts without ever discovering HR or admin tools in tools/list.',
    },
    controls: [
      {
        id: 'tools_list_filter',
        label: { de: 'Filterung von tools/list', en: 'tools/list Catalog Filtering' },
        options: [
          { value: 'expose_all', label: { de: 'Alle Server-Tools anzeigen', en: 'Expose full server catalog' } },
          { value: 'role_scoped', label: { de: 'Nur freigegebene Rollen-Toolsets', en: 'Filter to granted role toolsets' } },
        ],
        defaultValue: 'expose_all',
        correctValue: 'role_scoped',
        rationale: {
          de: 'Unsichtbare Tools reduzieren die Angriffsfläche und verhindern unnötige Probe-Aufrufe.',
          en: 'Hiding unauthorized tools shrinks the attack surface and prevents reconnaissance.',
        },
      },
      {
        id: 'role_assignment',
        label: { de: 'Rolle für Praktikanten-Agent', en: 'Role for Intern Assistant' },
        options: [
          { value: 'super_admin', label: { de: 'role_admin (Vollzugriff)', en: 'role_admin (full access)' } },
          { value: 'crm_reader', label: { de: 'role_crm_reader (nur Lesen)', en: 'role_crm_reader (read-only)' } },
        ],
        defaultValue: 'super_admin',
        correctValue: 'crm_reader',
        rationale: {
          de: 'Minimale Rollenvergabe begrenzt den Schaden bei Fehlbedienung oder Prompt Injection.',
          en: 'Minimal role assignment contains blast radius during prompt injection or bugs.',
        },
      },
      {
        id: 'direct_call_check',
        label: { de: 'Direkter tools/call auf verstecktes Tool', en: 'Direct tools/call to Hidden Tool' },
        options: [
          { value: 'allow_if_known', label: { de: 'Erlauben wenn Name bekannt', en: 'Allow if caller guesses name' } },
          { value: 'deny_403', label: { de: 'Serverseitig mit 403 blockieren', en: 'Reject server-side with 403' } },
        ],
        defaultValue: 'allow_if_known',
        correctValue: 'deny_403',
        rationale: {
          de: 'Sichtbarkeit allein reicht nicht — jede Ausführung muss serverseitig autorisiert werden.',
          en: 'Hiding a tool is never enough; execution must also be authorized server-side.',
        },
      },
    ],
  },
  {
    id: 'dc-rate-limit-burst',
    code: 'DC-08',
    category: 'policy',
    bonusTrustPoints: 8,
    title: {
      de: 'Rate-Limit & Endlosschleifen-Bremse',
      en: 'Burst Rate-Limit & Loop Breaker',
    },
    scenario: {
      de: 'Ein fehlerhafter Agent gerät in eine Endlosschleife und feuert 200 Aufrufe pro Minute ab. Setze faire Quoten, Burst-Limits und 429-Antworten.',
      en: 'A runaway agent enters an infinite loop firing 200 calls per minute. Enforce per-principal quotas, burst caps, and clean HTTP 429 throttling.',
    },
    controls: [
      {
        id: 'per_minute_limit',
        label: { de: 'Anfragen pro Minute (Principal)', en: 'Per-Minute Request Cap' },
        options: [
          { value: 'unlimited', label: { de: 'Kein Limit', en: 'No limit' } },
          { value: '30_rpm', label: { de: '30 Aufrufe / Minute', en: '30 calls / minute' } },
        ],
        defaultValue: 'unlimited',
        correctValue: '30_rpm',
        rationale: {
          de: 'Ein festes RPM-Limit stoppt Kostenexplosionen und schützt nachgelagerte APIs.',
          en: 'A concrete RPM cap prevents runaway billing and protects upstream MCP servers.',
        },
      },
      {
        id: 'limit_scope',
        label: { de: 'Geltungsbereich des Rate-Limits', en: 'Rate-Limit Isolation Key' },
        options: [
          { value: 'global_only', label: { de: 'Nur global (blockiert alle)', en: 'Global only (blocks everyone)' } },
          { value: 'per_principal', label: { de: 'Pro Principal / Token', en: 'Per Principal / Token' } },
        ],
        defaultValue: 'global_only',
        correctValue: 'per_principal',
        rationale: {
          de: 'Per-Principal-Limits drosseln nur den fehlerhaften Agenten ohne andere Teams zu stören.',
          en: 'Per-principal limits isolate noisy neighbors without taking down healthy teams.',
        },
      },
      {
        id: 'throttle_response',
        label: { de: 'Verhalten bei Limit-Überschreitung', en: 'Behavior When Limit Exceeded' },
        options: [
          { value: 'queue_forever', label: { de: 'Unbegrenzt weiterleiten', en: 'Forward anyway' } },
          { value: 'reject_429', label: { de: 'HTTP 429 + Retry-After senden', en: 'Return HTTP 429 + Retry-After' } },
        ],
        defaultValue: 'queue_forever',
        correctValue: 'reject_429',
        rationale: {
          de: 'HTTP 429 mit Retry-After signalisiert Clients kontrolliertes Backoff statt Serverüberlastung.',
          en: 'HTTP 429 with Retry-After triggers clean client backoff instead of cascading overload.',
        },
      },
    ],
  },
  {
    id: 'dc-shadow-dry-run',
    code: 'DC-09',
    category: 'policy',
    bonusTrustPoints: 8,
    title: {
      de: 'Sicheres Policy-Rollout & Versionierung',
      en: 'Safe Policy Rollout & Versioning',
    },
    scenario: {
      de: 'Du führst eine neue Sicherheits-Policy ein. Teste zuerst im Dry-Run gegen echte Logs, veröffentliche als neue Version und behalte Rollback bereit.',
      en: 'You are rolling out a stricter security policy. Validate via dry-run simulation first, publish an immutable version, and preserve instant rollback.',
    },
    controls: [
      {
        id: 'pre_deploy_check',
        label: { de: 'Vorprüfung vor Veröffentlichung', en: 'Pre-Publish Validation' },
        options: [
          { value: 'skip', label: { de: 'Direkt blind aktivieren', en: 'Push live without testing' } },
          { value: 'dry_run', label: { de: 'Dry-Run gegen Stichproben-Aufrufe', en: 'Dry-run against sample calls' } },
        ],
        defaultValue: 'skip',
        correctValue: 'dry_run',
        rationale: {
          de: 'Dry-Run zeigt sofort, ob legitime Workflows versehentlich blockiert würden.',
          en: 'Dry-run simulation catches accidental lockouts of legitimate workflows before go-live.',
        },
      },
      {
        id: 'version_strategy',
        label: { de: 'Policy-Speicherung', en: 'Policy Storage Strategy' },
        options: [
          { value: 'overwrite', label: { de: 'Aktive Regel direkt überschreiben', en: 'Overwrite active rules in place' } },
          { value: 'versioned', label: { de: 'Neue unveränderliche Version (v+1)', en: 'Publish immutable version (v+1)' } },
        ],
        defaultValue: 'overwrite',
        correctValue: 'versioned',
        rationale: {
          de: 'Versionierte Policies ermöglichen nachvollziehbare Audits und sekundenschnellen Rollback.',
          en: 'Immutable policy versions guarantee auditability and one-click rollback.',
        },
      },
      {
        id: 'publish_comment',
        label: { de: 'Änderungsdokumentation', en: 'Change Documentation' },
        options: [
          { value: 'none', label: { de: 'Kein Kommentar nötig', en: 'No comment needed' } },
          { value: 'ticket_reason', label: { de: 'Pflichtkommentar mit Grund/Ticket', en: 'Required change note & ticket ID' } },
        ],
        defaultValue: 'none',
        correctValue: 'ticket_reason',
        rationale: {
          de: 'Jede Policy-Änderung sollte begründet sein, damit das Team spätere Entscheidungen versteht.',
          en: 'Documenting why a rule changed makes incident reviews and audits straightforward.',
        },
      },
    ],
  },
  {
    id: 'dc-pii-iban-redaction',
    code: 'DC-10',
    category: 'dlp',
    bonusTrustPoints: 9,
    title: {
      de: 'IBAN- & E-Mail-DLP-Schutz',
      en: 'IBAN & Email DLP Redaction',
    },
    scenario: {
      de: 'Kundentickets enthalten Bankverbindungen (IBAN) und E-Mail-Adressen. Konfiguriere Muster-Detektoren, Maskierung und Rollenschutz.',
      en: 'Support tickets include bank IBANs and customer emails. Configure pattern detectors, response masking, and strict role scoping.',
    },
    controls: [
      {
        id: 'iban_detector',
        label: { de: 'IBAN-Detektor', en: 'IBAN Pattern Detector' },
        options: [
          { value: 'disabled', label: { de: 'Ausgeschaltet', en: 'Disabled' } },
          { value: 'mask_iban', label: { de: 'Aktiviert → Maskieren', en: 'Enabled → Mask' } },
        ],
        defaultValue: 'disabled',
        correctValue: 'mask_iban',
        rationale: {
          de: 'Der IBAN-Detektor erkennt Bankkonten auch in Freitext-Kommentaren.',
          en: 'Pattern detectors catch IBANs even when buried inside unstructured ticket notes.',
        },
      },
      {
        id: 'email_detector',
        label: { de: 'E-Mail-Detektor für externe Bots', en: 'Email Detector for External Bots' },
        options: [
          { value: 'raw', label: { de: 'Klartext belassen', en: 'Leave plaintext' } },
          { value: 'mask_email', label: { de: 'Maskieren ([E-MAIL MASKIERT])', en: 'Mask ([EMAIL REDACTED])' } },
        ],
        defaultValue: 'raw',
        correctValue: 'mask_email',
        rationale: {
          de: 'Maskierte E-Mail-Adressen schützen Kundenkontakte vor unbefugtem Scraping.',
          en: 'Redacting emails protects customer PII from unintended prompt harvesting.',
        },
      },
      {
        id: 'dlp_failure_mode',
        label: { de: 'Verhalten bei DLP-Scanner-Fehler', en: 'Behavior on DLP Scanner Failure' },
        options: [
          { value: 'fail_open', label: { de: 'Fail-Open (trotzdem senden)', en: 'Fail-Open (deliver anyway)' } },
          { value: 'fail_closed', label: { de: 'Fail-Closed (Antwort sperren)', en: 'Fail-Closed (block response)' } },
        ],
        defaultValue: 'fail_open',
        correctValue: 'fail_closed',
        rationale: {
          de: 'Bei einem Scanner-Ausfall schützt nur Fail-Closed zuverlässig vor Datenabfluss.',
          en: 'If the DLP inspector errors, only fail-closed prevents unredacted data release.',
        },
      },
    ],
  },
  {
    id: 'dc-revocation-drill',
    code: 'DC-11',
    category: 'auth',
    bonusTrustPoints: 8,
    title: {
      de: 'Notfall-Widerruf geleakter Tokens',
      en: 'Leaked Token Revocation Drill',
    },
    scenario: {
      de: 'Ein Staging-Token ist in einem öffentlichen Repository aufgetaucht. Reagiere sofort ohne Cache-Verzögerung und schließe die Lücke.',
      en: 'A staging token was pushed to a public repo. Neutralize it with zero cache delay, rotate cleanly, and verify audit telemetry.',
    },
    controls: [
      {
        id: 'revocation_propagation',
        label: { de: 'Wirkung des Token-Widerrufs', en: 'Revocation Enforcement Timing' },
        options: [
          { value: 'next_hour', label: { de: 'Nach Cache-Ablauf (60 Min)', en: 'After cache expiry (60 min)' } },
          { value: 'immediate', label: { de: 'Sofort beim nächsten Aufruf (401)', en: 'Immediate on next call (401)' } },
        ],
        defaultValue: 'next_hour',
        correctValue: 'immediate',
        rationale: {
          de: 'Geleakte Tokens müssen sofort ungültig werden — jede Minute Verzögerung kostet Daten.',
          en: 'Revocation must take effect immediately so attackers hit 401 on their very next request.',
        },
      },
      {
        id: 'replacement_policy',
        label: { de: 'Ersatz-Credential Strategie', en: 'Replacement Credential Strategy' },
        options: [
          { value: 'reuse_old', label: { de: 'Altes Token nach Aufräumen reaktivieren', en: 'Re-enable old token later' } },
          { value: 'issue_new_scoped', label: { de: 'Neues Token mit minimalen Scopes ausstellen', en: 'Issue fresh least-privilege token' } },
        ],
        defaultValue: 'reuse_old',
        correctValue: 'issue_new_scoped',
        rationale: {
          de: 'Ein einmal geleaktes Secret gilt dauerhaft als kompromittiert und darf nie wiederverwendet werden.',
          en: 'A leaked secret is permanently burned and must be replaced with a freshly scoped token.',
        },
      },
      {
        id: 'incident_audit',
        label: { de: 'Nachbereitung im Audit-Log', en: 'Post-Incident Audit Review' },
        options: [
          { value: 'skip_review', label: { de: 'Keine Prüfung nötig', en: 'No review needed' } },
          { value: 'trace_token_id', label: { de: 'Alle Aufrufe der Token-ID prüfen', en: 'Inspect all calls by token ID' } },
        ],
        defaultValue: 'skip_review',
        correctValue: 'trace_token_id',
        rationale: {
          de: 'Nur durch Prüfung aller Aufrufe der betroffenen Token-ID lässt sich der Umfang des Vorfalls bestimmen.',
          en: 'Filtering audit logs by the compromised token ID confirms exactly what data was touched.',
        },
      },
    ],
  },
  {
    id: 'dc-cross-tenant-wall',
    code: 'DC-12',
    category: 'isolation',
    bonusTrustPoints: 10,
    title: {
      de: 'Mandanten-Grenzmauer (Multi-Tenant)',
      en: 'Multi-Tenant Boundary Isolation',
    },
    scenario: {
      de: 'Acme GmbH betreibt mehrere Mandanten auf demselben Gateway. Stelle sicher, dass weder Tokens noch Tool-Caches mandantenübergreifend ausbrechen.',
      en: 'Acme GmbH hosts multiple tenants on one gateway cluster. Guarantee neither tokens, policies, nor audit queries can cross tenant boundaries.',
    },
    controls: [
      {
        id: 'tenant_binding',
        label: { de: 'Mandanten-Zuordnung der Anfrage', en: 'Request Tenant Resolution' },
        options: [
          { value: 'client_header', label: { de: 'Vom Client-Header X-Tenant vertrauen', en: 'Trust client X-Tenant header' } },
          { value: 'verified_token', label: { de: 'Aus verifiziertem Token ableiten', en: 'Derive strictly from verified token' } },
        ],
        defaultValue: 'client_header',
        correctValue: 'verified_token',
        rationale: {
          de: 'Client-Header sind frei fälschbar; die Tenant-ID darf ausschließlich aus dem geprüften Token stammen.',
          en: 'Client headers can be spoofed; tenant identity must come exclusively from the verified credential.',
        },
      },
      {
        id: 'policy_namespace',
        label: { de: 'Policy- & Toolset-Namensraum', en: 'Policy & Toolset Namespace' },
        options: [
          { value: 'shared_global', label: { de: 'Geteilter globaler Pool', en: 'Shared global pool' } },
          { value: 'tenant_isolated', label: { de: 'Strikt pro Mandant isoliert', en: 'Strictly isolated per tenant' } },
        ],
        defaultValue: 'shared_global',
        correctValue: 'tenant_isolated',
        rationale: {
          de: 'Mandanten-isolierte Policies verhindern, dass eine Lockerung bei Mandant A Mandant B gefährdet.',
          en: 'Per-tenant isolation ensures a relaxed rule in Tenant A never weakens Tenant B.',
        },
      },
      {
        id: 'audit_query_guard',
        label: { de: 'Abfrage-Schutz für Audit-Logs', en: 'Audit Query Scoping' },
        options: [
          { value: 'unfiltered', label: { de: 'Mandanten-Filter optional', en: 'Optional tenant filter' } },
          { value: 'enforced_tenant_id', label: { de: 'Erzwungener tenant_id Filter', en: 'Mandatory tenant_id filter' } },
        ],
        defaultValue: 'unfiltered',
        correctValue: 'enforced_tenant_id',
        rationale: {
          de: 'Ohne erzwungenen Tenant-Filter könnten Administratoren fremde Mandantendaten einsehen.',
          en: 'Enforcing tenant_id on every query prevents cross-tenant data disclosure.',
        },
      },
    ],
  },
];

/**
 * Deterministic 32-bit FNV-1a hash so every player receives the same
 * randomized daily security configuration challenge for a given YYYY-MM-DD key,
 * while rotating unpredictably across consecutive days.
 */
export function hashDateKey(dateKey: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getDailyChallengeForDate(dateKey: string): DailyChallengeDefinition {
  const index = hashDateKey(`gateway-academy-daily:${dateKey}`) % DAILY_CHALLENGES.length;
  return DAILY_CHALLENGES[index];
}

export function createInitialChallengeSelections(
  challenge: DailyChallengeDefinition,
): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const control of challenge.controls) {
    initial[control.id] = control.defaultValue;
  }
  return initial;
}

export function evaluateDailyChallenge(
  challenge: DailyChallengeDefinition,
  selections: Record<string, string>,
): DailyChallengeEvaluation {
  const controlResults: DailyChallengeControlResult[] = challenge.controls.map((control) => ({
    controlId: control.id,
    correct: selections[control.id] === control.correctValue,
    rationale: control.rationale,
  }));

  const correctCount = controlResults.filter((r) => r.correct).length;
  const totalCount = controlResults.length;
  const passed = correctCount === totalCount;

  return {
    passed,
    correctCount,
    totalCount,
    bonusTrustPoints: passed ? challenge.bonusTrustPoints : 0,
    controlResults,
  };
}
