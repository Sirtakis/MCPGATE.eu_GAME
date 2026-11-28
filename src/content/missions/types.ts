import { BadgeId } from '../../engine/storage';
import { GatewayHttpResponse, Language, TenantState } from '../../engine/types';
import { CharacterId } from '../i18n';

export type MissionTrack = 'intro' | 'admin' | 'dev' | 'final';

export type AdminPanelId =
  | 'servers'
  | 'principals'
  | 'policies'
  | 'pii'
  | 'approvals'
  | 'workflows'
  | 'monitor'
  | 'reports'
  | 'settings';

export type MissionTaskMode =
  | 'intro_drag'
  | 'admin_config'
  | 'admin_policy_puzzle'
  | 'admin_approval_flow'
  | 'admin_canary_investigate'
  | 'admin_drift_review'
  | 'admin_audit_forensics'
  | 'dev_request_console'
  | 'dev_error_atlas'
  | 'dev_code_worker'
  | 'dev_plug_in'
  | 'dev_workflow_builder'
  | 'final_night_shift';

export interface ScriptedCall {
  id: string;
  label: Record<Language, string>;
  method: 'tools/list' | 'tools/call';
  toolName?: string;
  args?: Record<string, unknown>;
  tokenAlias?: string; // default 'kit'
  requestedByActor?: string;
  expectStatus: number;
  expectOutcomeNote: Record<Language, string>;
}

export interface MissionSetupResult {
  state: TenantState;
  tokensByAlias: Record<string, string>; // alias -> rawToken
  extra?: Record<string, unknown>;
}

export interface MissionCheckItem {
  label: Record<Language, string>;
  passed: boolean;
}

export interface MissionEvaluation {
  passed: boolean;
  stars: 1 | 2 | 3;
  leastPrivilege: boolean;
  trustDelta: number;
  checks: MissionCheckItem[];
  summary: Record<Language, string>;
}

export interface PolicyPuzzleCase {
  id: string;
  toolFullName: string;
  args: Record<string, unknown>;
  note: Record<Language, string>;
  expectedEffect: 'allow' | 'deny' | 'require_approval';
}

export interface MissionDefinition {
  id: string;
  numberLabel: string;
  track: MissionTrack;
  taskMode: MissionTaskMode;
  defaultPanel?: AdminPanelId;
  title: Record<Language, string>;
  subtitle: Record<Language, string>;
  character: CharacterId;
  briefing: Record<Language, string[]>;
  objectives: Record<Language, string[]>;
  hints: Record<Language, [string, string, string]>; // nudge, concept, near-solution
  debrief: Record<Language, [string, string, string]>; // what happened, why, real setting/field/fn
  concepts: string[]; // glossary ids
  awardBadge?: BadgeId;
  setup: () => Promise<MissionSetupResult>;
  scriptedCalls?: ScriptedCall[];
  policyPuzzleCases?: PolicyPuzzleCase[];
  evaluate?: (ctx: {
    state: TenantState;
    tokensByAlias: Record<string, string>;
    callResults: { call: ScriptedCall; response: GatewayHttpResponse }[];
    hintsUsed: number;
    uiAnswers?: Record<string, unknown>;
  }) => Promise<MissionEvaluation> | MissionEvaluation;
  // Dev Lab specific fields
  starterCode?: string;
  referenceCode?: string;
  workerTestHarness?: string;
}
