import type { ActorView, AreaView, CastView, CombatEvent, GearEntry, PressResult, Snapshot, Vec3 } from "./engine";
import type {
  AnimationClip,
  Bone,
  Group,
  Object3D,
  PerspectiveCamera,
  Scene,
  Skeleton,
  WebGLRenderer,
} from "../app/src/scene/three";

export type SceneEvent = CombatEvent & { contactTime: number };

export type SceneActor = Pick<ActorView, "id" | "position" | "velocity" | "facing" | "grounded" | "turn"> &
  Partial<Pick<ActorView, "name" | "health" | "maxHealth" | "auras">>;

export interface SceneWorld {
  actors: readonly SceneActor[];
  player: SceneActor;
  target: SceneActor;
  areas: readonly AreaView[];
  casts: readonly CastView[];
}

export interface ScenePick {
  target: boolean;
  actorId?: ActorView["id"];
  ground?: Vec3;
}

export type MotionSample = Pick<Snapshot, "travel" | "airborne" | "phase" | "finished"> & {
  time: number;
  player: SceneActor;
};

export interface SceneFrame {
  dt: number;
  time: number;
  world?: SceneWorld;
  motion?: readonly MotionSample[];
  selected?: boolean;
  endingStart?: number;
  endingDuration?: number;
  snapshot: Snapshot | null;
  events: readonly SceneEvent[];
  frozen: boolean;
  hudVisible: boolean;
}

export type AssetKey =
  | "skeleton"
  | "warriorBody"
  | "warriorArmor"
  | "warriorClips"
  | "warriorLocomotion"
  | "warrior"
  | "weapons"
  | "target"
  | "dummy_boss"
  | "yard"
  | "horizon";

export interface AssetEntry {
  path: string;
  weaponBones?: { main: string; off: string };
  slots?: Record<string, { mesh: string; hides?: string[] }>;
  regions?: Record<string, string | string[]>;
  models?: Record<string, string>;
  [metadata: string]: unknown;
}

export type Point = [x: number, y: number, z: number];
export type Socket = "hand_r" | "hand_l" | "back" | "hip_l" | "hip_r" | "head_top";
export interface RigDefinition {
  height: number;
  bones: { name: string; parent: string | null; head: Point; tail: Point; roll: number }[];
  sockets: Record<Socket, { bone: string; position: Point; forward: Point; up: Point }>;
}

export interface SceneAssets {
  manifest: Partial<Record<AssetKey, AssetEntry>>;
  model(
    key: Exclude<AssetKey, "skeleton">,
  ): Promise<{ scene: Group; animations: AnimationClip[] } | undefined>;
  rig(): Promise<RigDefinition | undefined>;
  standins(): { warrior: Group; dummy: Group; yard: Group };
}

export interface SceneSetup {
  scene: Scene;
  renderer: WebGLRenderer | null;
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  assets: SceneAssets;
}

interface SceneModule {
  update(frame: SceneFrame): void;
}

export type EnvironmentSetup = SceneSetup;
export interface EnvironmentModule extends SceneModule {
  yard: Group;
  horizon?: Group;
  standIn: boolean;
}

export interface Loadout {
  gear: readonly GearEntry[];
  twoHand: boolean;
  shield: boolean;
}

export type WarriorSetup = SceneSetup & { loadout: Loadout };
export interface WarriorModule extends SceneModule {
  root: Group;
  skeleton?: Skeleton;
  bones: ReadonlyMap<string, Bone>;
  sockets: Partial<Record<Socket, Object3D>>;
  clips: AnimationClip[];
  rig?: RigDefinition;
  standIn: boolean;
  equip(loadout: Loadout): void;
}

export type Actor = "warrior" | "target";
interface ClipPlayer extends SceneModule {
  pose(clip: string, seconds: number): void;
  play(clip: string): void;
  reset?(): void;
}

export type AnimationSetup = SceneSetup & { warrior: WarriorModule };
export interface Footfall {
  side: "l" | "r";
  time: number;
  gait: string;
  strength: number;
}

export interface AnimationModule extends ClipPlayer {
  contacts: readonly SceneEvent[];
  footfalls?: readonly Footfall[];
  pressed?(press: PressResult): void;
}

export type TargetSetup = SceneSetup & { warrior: WarriorModule; animation: AnimationModule; controlled?: boolean };
export type Anchor = "numbers" | "nameplate" | "impact_l" | "impact_r" | "impact_c" | "debuff";
export interface TargetModule extends ClipPlayer {
  root: Group;
  anchors: Record<Anchor, Object3D>;
  clips: AnimationClip[];
  standIn: boolean;
}

export interface LookInput {
  dx: number;
  dy: number;
  left: boolean;
  right: boolean;
}

export interface CameraState {
  heading: number;
  pitch: number;
  distance: number;
  requested: number;
  obstruction: number | null;
  focus: Point;
  position: Point;
}

export type CameraSetup = TargetSetup & {
  target: TargetModule;
  environment: EnvironmentModule;
};
export interface CameraModule extends SceneModule {
  camera: PerspectiveCamera;
  sample?(snapshot: Omit<Snapshot, "commands">): void;
  cameraState?(): CameraState;
  playerDepth?(distance: number): number;
  look?(input: LookInput): number | undefined;
  resetCamera?(): void;
  home(on: boolean): void;
  zoom(out: boolean): void;
  view(view: SceneView): void;
}

export type EffectsSetup = CameraSetup & { camera: PerspectiveCamera };
export interface EffectsModule extends SceneModule {
  reset(): void;
  pressed?(press: PressResult): void;
}

export type RenderSetup = EffectsSetup;
export interface RenderModule extends SceneModule {
  resize(width: number, height: number): void;
}

export type NamedView =
  | "play"
  | "warrior_front"
  | "warrior_back"
  | "warrior_side"
  | "warrior_close"
  | "target_front"
  | "target_close"
  | "yard_wide"
  | "ground";

export interface ViewParameters {
  distance: number;
  yaw: number;
  pitch: number;
  height?: number;
  fov: number;
  lookAt?: Point;
}
export type SceneView = NamedView | ViewParameters;

export interface SceneStats {
  frameTimesMs: number[];
  frameMs: number;
  maxFrameMs: number;
  drawCalls: number;
  triangles: number;
  textures: number;
  estimatedTextureBytes: number;
}

export interface ActorState extends SceneActor {
  rotationY: number;
  screen: Point;
  visible: boolean;
}

export interface SceneDiagnostics {
  time: number;
  dt: number;
  motion?: readonly MotionSample[];
  frozen: boolean;
  camera: CameraState & { direction: Point; fov: number; aspect: number };
  actors: ActorState[];
  player: ActorState;
  target: ActorState;
  sockets: Partial<Record<Socket, Point>>;
  anchors: Record<Anchor, Point>;
  bones: Record<string, Point>;
  tips: Partial<Record<Socket, Point>>;
  poses: Partial<Record<Actor, { clip: string; seconds: number }>>;
  rigHeight?: number;
  clips: string[];
  standIn: boolean;
  contacts: SceneEvent[];
  recentContacts: SceneEvent[];
  footfalls: Footfall[];
}

export interface SceneHooks {
  ready: Promise<void>;
  scene(): SceneDiagnostics;
  contact(hand: "main" | "off"): { time: number; point: Point; screen: Point } | null;
  view(view: SceneView): void;
  hud(visible: boolean): void;
  freeze(on: boolean): void;
  pose(who: Actor, clip: string, seconds: number): void;
  play(who: Actor, clip: string): void;
  fire(event: CombatEvent): void;
  stats(): SceneStats;
}

export interface Stage {
  standIn: boolean;
  noGL: boolean;
  frozen: boolean;
  readonly previewing?: boolean;
  readonly ending?: { endingStart: number; endingDuration: number; remaining: number };
  show(event: CombatEvent): void;
  sample?(snapshot: Omit<Snapshot, "commands">): void;
  pressed?(press: PressResult): void;
  pick?(clientX: number, clientY: number): ScenePick | undefined;
  select?(id: "target" | null): void;
  frame(dt: number, snapshot: Snapshot | null): void;
  step(seconds: number, snapshot: Snapshot | null): void;
  stepPreview(seconds: number): void;
  home(on: boolean, initial?: Snapshot): void;
  zoom(out: boolean): void;
  look(input: LookInput): number | undefined;
  resetCamera(): void;
  equip(loadout: Loadout): void;
  run(tick: (now: number) => void): void;
  hooks: Omit<SceneHooks, "ready">;
}
