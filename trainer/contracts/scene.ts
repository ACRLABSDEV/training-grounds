import type { CombatEvent, GearEntry, Snapshot } from "./engine";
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

export interface SceneFrame {
  dt: number;
  time: number;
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
}

export type AnimationSetup = SceneSetup & { warrior: WarriorModule };
export interface AnimationModule extends ClipPlayer {
  contacts: readonly SceneEvent[];
}

export type TargetSetup = SceneSetup & { warrior: WarriorModule; animation: AnimationModule };
export type Anchor = "numbers" | "nameplate" | "impact_l" | "impact_r" | "impact_c" | "debuff";
export interface TargetModule extends ClipPlayer {
  root: Group;
  anchors: Record<Anchor, Object3D>;
  clips: AnimationClip[];
  standIn: boolean;
}

export type CameraSetup = TargetSetup & { target: TargetModule; environment: EnvironmentModule };
export interface CameraModule extends SceneModule {
  camera: PerspectiveCamera;
  home(on: boolean): void;
  zoom(out: boolean): void;
  view(view: SceneView): void;
}

export type EffectsSetup = CameraSetup & { camera: PerspectiveCamera };
export interface EffectsModule extends SceneModule {
  reset(): void;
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

export interface SceneHooks {
  ready: Promise<void>;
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
  frame(dt: number, snapshot: Snapshot | null): void;
  stepPreview(seconds: number): void;
  home(on: boolean): void;
  zoom(out: boolean): void;
  equip(loadout: Loadout): void;
  run(tick: (now: number) => void): void;
  hooks: Omit<SceneHooks, "ready">;
}
