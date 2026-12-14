export type Stance = "battle" | "defensive" | "berserker";

export interface GearEntry {
  slot: string;
  id: number;
  enchant: number;
}

export interface TrainerConfig {
  race: string;
  useRacial?: boolean;
  talents: string;
  gear: GearEntry[];
  buffs: Record<string, boolean | number | string>;
  debuffs: Record<string, boolean | number | string>;
  consumables: Record<string, boolean | number | string> & {
    ragePotion?: "none" | "great" | "mighty";
  };
  rotation: Record<string, boolean | number | string>;
  encounter: {
    duration: number;
    variation: number;
    executeFraction: number;
    targetLevel: number;
    targetArmor: number;
    mobType: string | null;
    inFront: boolean;
  };
  session: {
    queueWindowMs: number;
    autoPrepull: boolean;
    startingDistance?: number;
    repeatHeroicStrikeCancels?: boolean;
    stopCastingClearsQueue?: boolean;
    replaceQueuedAttack?: boolean;
  };
}

export interface ConfigField {
  path: string;
  label: string;
  group: "buffs" | "debuffs" | "consumables" | "rotation" | "encounter" | "session";
  type: "boolean" | "number" | "choice";
  min?: number;
  max?: number;
  step?: number;
  choices?: { value: string; label: string; category?: string; damage?: string }[];
  help?: string;
}

export type CommandId = string;

export interface CommandInfo {
  id: CommandId;
  name: string;
  kind: "ability" | "stance" | "cooldown" | "item" | "attack";
  spellNames: string[];
  onGcd: boolean;
  rageCost: number | null;
  stances: Stance[] | null;
  cooldown: number;
}

export type DenyReason =
  | "gcd"
  | "cooldown"
  | "rage"
  | "stance"
  | "out_of_range"
  | "in_combat"
  | "traveling"
  | "no_on_use"
  | "swing_queued"
  | "unavailable"
  | "not_modeled"
  | "not_started"
  | "fight_over";

export interface PressResult {
  t: number;
  command: CommandId;
  outcome: "cast" | "queued" | "denied";
  clearedSwing?: CommandId;
  reason?: DenyReason;
  detail?: string;
}

export interface Timer {
  remaining: number;
  total: number;
}

export interface AuraView {
  id: string;
  name: string;
  remaining: number | null;
  stacks: number;
}

export interface CommandState {
  usable: boolean;
  reason?: DenyReason;
  cooldown: Timer;
}

export interface Snapshot {
  phase?: "prepull" | "fight";
  elapsed?: number;
  distance?: number;
  travel?: { from: number; to: number; start: number; duration: number; kind: "charge" | "intercept" | "walk" } | null;
  t: number;
  duration: number;
  started: boolean;
  finished: boolean;
  rage: number;
  stance: Stance;
  gcd: Timer;
  castRemaining?: number;
  swing: { main: Timer; off: Timer | null };
  autoAttacking?: boolean;
  heroicStrikeQueued: boolean;
  cleaveQueued?: boolean;
  overpowerWindow: number;
  inExecute: boolean;
  targetHealthPct: number;
  attackPower: number;
  damage: number;
  dps: number;
  commands: Record<CommandId, CommandState>;
  auras: AuraView[];
  targetAuras: AuraView[];
}

export type HitOutcome = "hit" | "crit" | "glance" | "miss" | "dodge" | "parry" | "block" | "tick";

export type CombatEvent =
  | { t: number; kind: "damage"; source: string; label: string; amount: number; outcome: HitOutcome; hand?: "main" | "off" }
  | { t: number; kind: "cast"; command: CommandId; queued: boolean }
  | { t: number; kind: "aura"; id: string; name: string; change: "gain" | "fade" | "refresh"; on: "self" | "target" }
  | { t: number; kind: "stance"; to: Stance; rageLost: number }
  | { t: number; kind: "phase"; phase: "start" | "execute" | "end" }
  | { t: number; kind: "denied"; command: CommandId; reason: DenyReason; detail?: string };

export interface SourceLine {
  source: string;
  label: string;
  damage: number;
  count: number;
  crits: number;
}

export interface NamedCount {
  name: string;
  count: number;
  damage?: number;
}

export interface TallySummary {
  seconds: number;
  damage: number;
  dps: number;
  sources: SourceLine[];
  procs: NamedCount[];
  uses: NamedCount[];
  utility: NamedCount[];
  rageGained: number;
  rageWasted: number;
  rageSource?: string;
  flurryUptime: number;
  enrageUptime: number;
  battleStanceShare: number;
}

export interface Decision {
  t: number;
  pressed: CommandId;
  advised: CommandId | null;
}

export interface TimeSpan {
  start: number;
  end: number;
}

export interface SessionTimeline {
  pullAt?: number;
  prepPresses?: PressResult[];
  executeAt: number;
  lanes: {
    command: CommandId;
    name: string;
    casts: number[];
    ready: TimeSpan[];
    advised: TimeSpan[];
  }[];
  samples: {
    t: number;
    rage: number;
    damage: number;
    wasted: number;
    swapLoss: number;
  }[];
  dodges: TimeSpan[];
  deniedAtRelease?: PressResult[];
}

export interface MomentPress {
  t: number;
  name: string;
  outcome: PressResult["outcome"];
  reason: DenyReason | null;
}

export interface FindingSpan extends TimeSpan {
  ready: string;
  rage: number;
  pressedInstead: MomentPress[];
  idleSeconds: number;
  idleByAbility?: Record<string, number>;
  readySeconds: number;
  firstReady: number | null;
  readyRage: number | null;
  capLoss: number;
  swapLoss: number;
  refused?: MomentPress;
}

export interface SessionReport {
  warnings?: string[];
  replay?: boolean;
  engineVersion: string;
  config: TrainerConfig;
  seed: number;
  mode: "manual" | "autopilot";
  tally: TallySummary;
  presses: PressResult[];
  deniedByReason: Partial<Record<DenyReason, number>>;
  gcdIdleSeconds: number;
  castableIdleSeconds: number;
  idleByCommand?: Record<CommandId, number>;
  timeline?: SessionTimeline;
  overpowerWindows: { opened: number; used: number };
  stanceChanges: { count: number; rageLost: number };
  decisions: Decision[];
  agreement: number | null;
}

export interface Expectation {
  replay?: boolean;
  coachingSamples?: number;
  coachingOffset?: number;
  pressClock?: string[];
  stats?: Record<string, number>;
  iterations: number;
  seed: number;
  dps: { mean: number; sd: number; p10: number; p50: number; p90: number };
  perFight: TallySummary;
}

export interface Finding {
  rolls?: number[];
  id: string;
  severity: "high" | "medium" | "low" | "info";
  title: string;
  detail: string;
  dpsGap: number | null;
  spans?: FindingSpan[];
  evidence: Record<string, number | string>;
}

export interface CatalogItem {
  id: number;
  name: string;
  slot: string;
  itemLevel: number;
  quality: string;
  stats?: Record<string, number>;
  enchantTypes?: string[];
  weapon?: { min: number; max: number; speed: number } | null;
}

export interface Catalog {
  items: CatalogItem[];
  enchants: { id: number; name: string; slot: string; type?: string; effect?: string; forWarrior?: boolean }[];
  races: string[];
  raceDetails?: { value: string; label: string; effect: string; ability: string | null; passive: boolean }[];
  talentPoints?: number;
  talentTrees?: {
    name: string;
    talents: {
      name: string; order: number; maxRank: number; effect: string;
      fieldName?: string; spellId?: number; row?: number; column?: number;
      requiredPoints?: number; prerequisite?: number;
      summary?: string; model?: "modelled" | "not modelled" | "no effect on damage";
    }[];
  }[];
}

export interface Session {
  start(): void;
  advance(seconds: number): CombatEvent[];
  press(command: CommandId): PressResult;
  snapshot(): Snapshot;
  advise(): CommandId | null;
  finish(): SessionReport;
  dispose(): void;
}

export interface TalentPlan {
  trees: { locked: string | null; stranded: string | null }[][];
  warning: string | null;
  reasons: string[];
}

export interface TrainerEngine {
  talentPlan?(code: string): TalentPlan;
  version(): string;
  defaultConfig(race: string): TrainerConfig;
  describeConfig(): ConfigField[];
  commands(config: TrainerConfig): CommandInfo[];
  createSession(config: TrainerConfig, seed: number, mode: "manual" | "autopilot"): Session;
  expectation(config: TrainerConfig, iterations: number, seed: number): Expectation;
  analyze(report: SessionReport, expectation: Expectation): Finding[];
  catalog(): Catalog;
}

export const WASM_EXPORTS = {
  functions: [
    "engine_version() -> string",
    "default_config(race: string) -> json TrainerConfig",
    "describe_config() -> json ConfigField[]",
    "commands(config_json: string) -> json CommandInfo[]",
    "expectation(config_json: string, iterations: u32, seed: u32) -> json Expectation",
    "analyze(report_json: string, expectation_json: string) -> json Finding[]",
    "catalog() -> json Catalog",
    "talent_plan(code: string) -> json TalentPlan",
  ],
  sessionClass: [
    "new Session(config_json: string, seed: u32, mode: string)",
    "start()",
    "advance(seconds: f64) -> json CombatEvent[]",
    "press(command: string) -> json PressResult",
    "snapshot() -> json Snapshot",
    "advise() -> string | undefined",
    "finish() -> json SessionReport",
    "free()",
  ],
  errors: "every fallible export throws a JS Error whose message says what was wrong with the input",
} as const;
