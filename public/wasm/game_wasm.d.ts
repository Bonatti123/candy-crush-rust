/* tslint:disable */
/* eslint-disable */

export class Game {
    free(): void;
    [Symbol.dispose](): void;
    get_board(): Uint32Array;
    get_cell(row: number, col: number): number;
    get_score(): number;
    constructor();
    process_matches(): boolean;
    set_board(flat: Uint32Array): void;
    set_cell(row: number, col: number, val: number): void;
    set_score(s: number): void;
    swap(r1: number, c1: number, r2: number, c2: number): boolean;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_game_free: (a: number, b: number) => void;
    readonly game_get_board: (a: number) => [number, number];
    readonly game_get_cell: (a: number, b: number, c: number) => number;
    readonly game_get_score: (a: number) => number;
    readonly game_new: () => number;
    readonly game_process_matches: (a: number) => number;
    readonly game_set_board: (a: number, b: number, c: number) => void;
    readonly game_set_cell: (a: number, b: number, c: number, d: number) => void;
    readonly game_set_score: (a: number, b: number) => void;
    readonly game_swap: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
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
