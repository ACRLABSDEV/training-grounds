export type Stance = "battle" | "defensive" | "berserker";

export interface MotionInput {
  forward: number;
  strafe: number;
  turn: number;
  facing?: number;
  jump?: boolean;
  walk?: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface GroundPoint {
  x: number;
  z: number;
}

export interface ActorView {
  id: "player" | "target";
  name: string;
  position: Vec3;
  facing: number;
  velocity: Vec3;
  grounded: boolean;
  turn: number;
  health: number;
  maxHealth: number;
  auras: AuraView[];
}

export interface CastView {
  id: string;
  actorId: string;
  name: string;
  start: number;
  duration: number;
  interruptible: boolean;
}

export interface AreaView {
  id: string;
  name: string;
  position: Vec3;
  radius: number;
  start: number;
  duration: number;
}

export type EncounterTrigger = { kind: "time"; at: number } | { kind: "health"; remaining: number };

export interface EncounterEvent {
  id: string;
  trigger: EncounterTrigger;
  kind: "marker";
}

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
    events?: EncounterEvent[];
  };
  session: {
    queueWindowMs: number;
    autoPrepull: boolean;
    prepullRage?: boolean;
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
  minRange?: number;
  maxRange?: number;
}

export type DenyReason =
  | "gcd"
  | "cooldown"
  | "rage"
  | "stance"
  | "out_of_range"
  | "wrong_facing"
  | "moving"
  | "shield_required"
  | "two_handed"
  | "talent"
  | "needs_kill"
  | "needs_defense"
  | "health"
  | "in_combat"
  | "traveling"
  | "no_on_use"
  | "swing_queued"
  | "unavailable"
  | "not_modeled"
  | "not_started"
  | "fight_over";

export interface PressRoute {
  sequence: number;
  step: number;
  key?: string;
  slot?: number;
  stance: Stance;
  macro?: string;
  source: "key" | "slot" | "target";
}

export interface PressResult {
  t: number;
  command: CommandId;
  outcome: "cast" | "queued" | "denied";
  route?: PressRoute;
  historyId?: number;
  clearedSwing?: CommandId;
  reason?: DenyReason;
  detail?: string;
  clientOnly?: boolean;
  ground?: GroundPoint;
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
  setting?: string;
}

export interface CommandState {
  queueable?: boolean;
  usable: boolean;
  reason?: DenyReason;
  underlyingReason?: DenyReason;
  cooldown: Timer;
}

export interface Snapshot {
  warnings?: string[];
  playerHealth?: { current: number; max: number; base: number };
  equipment?: {
    offHandId: number | null;
    offHandName: string | null;
    shield: boolean;
    twoHanded: boolean;
  };
  actors?: ActorView[];
  casts?: CastView[];
  areas?: AreaView[];
  inMelee?: boolean;
  facingTarget?: boolean;
  inFront?: boolean;
  moving?: boolean;
  airborne?: boolean;
  speed?: number;
  turning?: number;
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

export type CombatEvent = { elapsed?: number } & (
  | { t: number; kind: "marker"; id: string; reactionAt: number }
  | { t: number; kind: "health"; actorId: "player"; source: string; amount: number; current: number; max: number }
  | { t: number; kind: "damage"; source: string; label: string; amount: number; outcome: HitOutcome; hand?: "main" | "off" }
  | { t: number; kind: "cast"; command: CommandId; queued: boolean }
  | { t: number; kind: "castStarted"; cast: CastView }
  | { t: number; kind: "castEnded"; cast: CastView; interruptedBy?: string | null }
  | { t: number; kind: "areaStarted"; area: AreaView }
  | { t: number; kind: "areaEnded"; area: AreaView }
  | { t: number; kind: "aura"; id: string; name: string; change: "gain" | "fade" | "refresh"; on: "self" | "target" }
  | { t: number; kind: "stance"; to: Stance; rageLost: number }
  | { t: number; kind: "phase"; phase: "start" | "execute" | "end" }
  | { t: number; kind: "denied"; command: CommandId; reason: DenyReason; detail?: string; repeat?: boolean }
);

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

export interface MotionSample {
  t: number;
  input: MotionInput;
  beforePress?: number;
}

export interface CombatHistoryEntry {
  id: number;
  parentId?: number;
  triggerId?: number;
  t: number;
  prep?: true;
  kind: "press" | "cast" | "damage" | "proc" | "release";
  command?: CommandId;
  source?: string;
  label?: string;
  hand?: "main" | "off";
  outcome?: string;
  amount?: number;
  rageBefore?: number;
  rageAfter?: number;
  reason?: string;
}

export interface SessionTimeline {
  history?: CombatHistoryEntry[];
  movement?: MotionSample[];
  blockedSwings?: TimeSpan[];
  outOfRange?: TimeSpan[];
  wrongFacing?: TimeSpan[];
  inFront?: TimeSpan[];
  pullAt?: number;
  prepPresses?: PressResult[];
  prepCasts?: { t: number; command: CommandId; queued: boolean }[];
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
  ask?: string;
  askedAt?: number;
  answer?: string;
  answeredAt?: number | null;
  cost?: string;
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
  config?: TrainerConfig;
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
  motion?(input: MotionInput): void;
  advance(seconds: number, intermediate?: boolean): CombatEvent[];
  press(command: CommandId): PressResult;
  pressAt?(command: CommandId, point: GroundPoint): PressResult;
  snapshot(): Snapshot;
  motionFrame?(): Omit<Snapshot, "commands">;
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
  readonly synthetic?: true;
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

export const ENGINE_ABI = 5;

export const WASM_EXPORTS = {
  functions: [
    "engine_abi() -> u32",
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
    "motion(input_json: string)",
    "advance(seconds: f64) -> json CombatEvent[]",
    "press(command: string) -> json PressResult",
    "press_at(command: string, x: f64, z: f64) -> json PressResult",
    "snapshot() -> json Snapshot",
    "motion_frame() -> json Omit<Snapshot, 'commands'>",
    "advise() -> string | undefined",
    "finish() -> json SessionReport",
    "free()",
  ],
  errors: "every fallible export throws a JS Error whose message says what was wrong with the input",
} as const;
