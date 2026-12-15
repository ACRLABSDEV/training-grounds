/* tslint:disable */
/* eslint-disable */

export class Session {
    free(): void;
    [Symbol.dispose](): void;
    advance(seconds: number): string;
    advise(): string | undefined;
    finish(): string;
    motion(input_json: string): void;
    motion_frame(): string;
    constructor(config_json: string, seed: number, mode: string);
    press_at(command: string, x: number, z: number): string;
    press(command: string): string;
    snapshot(): string;
    start(): void;
}

export function analyze(report_json: string, expectation_json: string): string;

export function catalog(): string;

export function commands(config_json: string): string;

export function default_config(race: string): string;

export function describe_config(): string;

export function engine_abi(): number;

export function engine_version(): string;

export function expectation(config_json: string, iterations: number, seed: number): string;

export function talent_plan(code: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_session_free: (a: number, b: number) => void;
    readonly analyze: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly catalog: () => [number, number, number, number];
    readonly commands: (a: number, b: number) => [number, number, number, number];
    readonly default_config: (a: number, b: number) => [number, number, number, number];
    readonly describe_config: () => [number, number, number, number];
    readonly engine_abi: () => number;
    readonly engine_version: () => [number, number];
    readonly expectation: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly session_advance: (a: number, b: number) => [number, number, number, number];
    readonly session_advise: (a: number) => [number, number];
    readonly session_finish: (a: number) => [number, number, number, number];
    readonly session_motion: (a: number, b: number, c: number) => [number, number];
    readonly session_motion_frame: (a: number) => [number, number, number, number];
    readonly session_new: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly session_press: (a: number, b: number, c: number) => [number, number, number, number];
    readonly session_press_at: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly session_snapshot: (a: number) => [number, number, number, number];
    readonly session_start: (a: number) => void;
    readonly talent_plan: (a: number, b: number) => [number, number, number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
