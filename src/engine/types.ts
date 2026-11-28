export type Language = 'de' | 'en';
export type ThemeMode = 'dark' | 'light';

export type TenantMode = 'monitor' | 'enforce';
export type ApprovalRule = 'four_eyes' | 'any_admin';
export type OrgRole = 'owner' | 'admin' | 'auditor' | 'viewer';
export type PrincipalType = 'agent' | 'human' | 'service';
export type TokenScope = 'tools:list' | 'tools:call';
export type ServerStatus = 'active' | 'inactive' | 'error';
export type DataClass = 'public' | 'internal' | 'confidential' | 'restricted';
export type ToolRisk = 'read' | 'write' | 'egress' | 'destructive';
export type PolicyEffect = 'allow' | 'deny' | 'require_approval';

export type PiiRuleKind = 'detector' | 'regex' | 'field' | 'keyword_context';
export type PiiDetectorType = 'email' | 'phone' | 'iban' | 'ahv';
export type PiiAction = 'mask' | 'hash' | 'drop' | 'block';

export interface ToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  openWorldHint?: boolean;
}

export interface JsonSchemaProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';
  description?: string;
  minimum?: number;
  maximum?: number;
  enum?: (string | number)[];
}

export interface ToolInputSchema {
  type: 'object';
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface ToolDefinition {
  name: string; // bare name, no namespace
  serverId: string;
  namespace: string;
  description: string;
  inputSchema: ToolInputSchema;
  annotations?: ToolAnnotations;
  approved: boolean;
  locked: boolean;
  drifted: boolean;
  missing: boolean;
  definitionHash: string;
  previousDefinition?: {
    description: string;
    inputSchema: ToolInputSchema;
    annotations?: ToolAnnotations;
    definitionHash: string;
  };
}

export interface CredentialProfile {
  id: string;
  name: string;
  headerName: string;
  encryptedFingerprint: string; // never stores/displays plaintext
  createdAt: number;
}

export interface McpServer {
  id: string;
  namespace: string;
  name: string;
  url: string;
  category: string;
  status: ServerStatus;
  dataClass: DataClass;
  credentialProfileId?: string;
  connectionTested: boolean;
  upstreamDown?: boolean;
}

export interface BusinessRole {
  id: string;
  name: string;
  idpGroup?: string;
  toolsetIds: string[];
}

export interface Toolset {
  id: string;
  name: string;
  tools: string[]; // "<namespace>.<tool>"
}

export interface Principal {
  id: string;
  name: string;
  type: PrincipalType;
  roleIds: string[];
  expiresAt?: number | null;
}

export interface ApiToken {
  id: string;
  name: string;
  principalId: string;
  tokenHash: string; // SHA-256 hex of mcpg_test_<64hex>
  prefixPreview: string; // e.g. mcpg_test_a1b2...
  scopes: TokenScope[];
  toolsetIds: string[];
  createdAt: number;
  expiresAt: number;
  revoked: boolean;
}

export interface PolicyRule {
  id: string;
  description?: string;
  subject_role_id?: string;
  idp_group?: string;
  server_category?: string;
  server_id?: string;
  tool_name?: string; // bare tool name, no namespace, no wildcards
  tool_risk?: ToolRisk;
  effect: PolicyEffect | string;
  priority: number;
  conditions: Record<string, unknown>;
}

export interface PolicyVersion {
  version: number;
  status: 'draft' | 'published';
  rules: PolicyRule[];
  comment?: string;
  publishedAt?: number;
  publishedBy?: string;
}

export interface PiiRule {
  id: string;
  name: string;
  enabled: boolean;
  kind: PiiRuleKind;
  detector?: PiiDetectorType;
  pattern?: string; // for regex, field, keyword_context
  action: PiiAction;
  applies_to_roles: string[]; // empty = all principals
}

export interface ToolLimit {
  id: string;
  principalId: string; // specific principal id or '*'
  toolFullName: string; // "<namespace>.<tool>"
  maxCallsPerHour?: number;
  maxEurosPerDay?: number;
  onExceed: 'deny' | 'require_approval';
}

export interface ToolLimitReservation {
  timestamp: number;
  principalId: string;
  toolFullName: string;
  euros: number;
}

export interface ApprovalRecord {
  id: string;
  toolFullName: string;
  principalId: string;
  requestedByActor: string;
  inputHash: string;
  controlHash: string;
  argsPreview: Record<string, unknown>;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  redeemed: boolean;
  createdAt: number;
  expiresAt: number;
  decidedBy?: string;
  decidedAt?: number;
}

export interface SessionRecord {
  id: string;
  tokenId: string;
  principalId: string;
  protocolVersion: string;
  createdAt: number;
  expiresAt: number;
  taintLevel: number;
  lastCallKey?: string;
  consecutiveSameCalls: number;
  activeCanaries: string[];
}

export interface AuditEvent {
  seq: number;
  timestamp: number;
  tenantId: string;
  method: string;
  toolFullName?: string;
  principalId?: string;
  tokenId?: string;
  sessionId?: string;
  httpStatus: number;
  jsonRpcCode?: number;
  outcome: 'allowed' | 'denied' | 'monitor_would_block' | 'error' | 'approval_required';
  stage: PipelineStageId;
  reasonDe: string;
  reasonEn: string;
  argsHash?: string;
  sanitizedArgsHash?: string;
  metadata?: Record<string, unknown>;
  previousHash: string;
  eventHash: string;
}

export type PipelineStageId =
  | 'admission'
  | 'scope_visibility'
  | 'canary_check'
  | 'safeargs_schema'
  | 'secrets_loop_dlp'
  | 'policy_abac'
  | 'tool_limits'
  | 'live_approval'
  | 'forward_protect'
  | 'audit';

export type PipelineStageStatus = 'pending' | 'passed' | 'blocked' | 'warned' | 'skipped' | 'waiting';

export interface PipelineStageResult {
  stage: PipelineStageId;
  status: PipelineStageStatus;
  detailDe: string;
  detailEn: string;
  httpStatus?: number;
  jsonRpcCode?: number;
  metadata?: Record<string, unknown>;
}

export interface WorkflowStep {
  id: string;
  type: 'tool' | 'approval' | 'ai' | 'note';
  title: string;
  toolName?: string;
  args?: Record<string, unknown>;
  prompt?: string;
  note?: string;
  approverRole?: string;
}

export interface WorkflowDef {
  id: string;
  name: string;
  principalId: string;
  reviewed: boolean;
  reviewedBy?: string;
  steps: WorkflowStep[];
}

export interface TenantState {
  tenantId: string;
  tenantName: string;
  mode: TenantMode;
  approvalRule: ApprovalRule;
  maxResponseKb: number;
  currentActor: {
    name: string;
    role: OrgRole;
  };
  servers: McpServer[];
  credentials: CredentialProfile[];
  tools: ToolDefinition[];
  roles: BusinessRole[];
  toolsets: Toolset[];
  principals: Principal[];
  tokens: ApiToken[];
  policyVersions: PolicyVersion[];
  piiRules: PiiRule[];
  toolLimits: ToolLimit[];
  limitReservations: ToolLimitReservation[];
  approvals: ApprovalRecord[];
  sessions: Record<string, SessionRecord>;
  rateLimits: Record<string, number[]>; // tokenId -> timestamps
  auditLog: AuditEvent[];
  workflows: WorkflowDef[];
  securityRulesBroken?: boolean;
  simulateAuditFailure?: boolean;
  simulateMaxPayloadKb?: number;
}

export interface GatewayHttpRequest {
  method: string; // POST, OPTIONS, GET, etc.
  path?: string;
  headers: Record<string, string>;
  rawBody?: string;
  body?: unknown;
  requestedByActor?: string;
  now?: number; // injectable timestamp for deterministic testing
  approvalTimeoutMs?: number; // override wait duration in interactive UI/tests
  onApprovalCreated?: (approval: ApprovalRecord) => void;
}

export interface GatewayHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  errorDe?: string;
  errorEn?: string;
  trace: PipelineStageResult[];
  originalArgs?: Record<string, unknown>;
  upstreamArgs?: Record<string, unknown>;
  rawUpstreamResult?: unknown;
  protectedResult?: unknown;
  auditEvent?: AuditEvent;
}

export interface PolicyEvaluationResult {
  effect: PolicyEffect;
  matchedRule?: PolicyRule;
  implicitDeny: boolean;
  taintedEscalation: boolean;
  reasonDe: string;
  reasonEn: string;
}

export interface AuditChainVerification {
  intact: boolean;
  checkedCount: number;
  headHash: string;
  firstBrokenSeq?: number;
}
