export declare const SCREEN_PREFIX: 'screen_';
export declare const LOADING_SUFFIX: '__loading';
export declare const SEED_ARG: 'mflow_seed';
export interface MflowAttrs { id: string; 'data-testid': string }
export declare function screenTag(name: string): string;
export declare function mflowScreen(name: string, opts?: { loading?: boolean }): MflowAttrs;
export declare function mflowAction(id: string): MflowAttrs;
export declare function tagScreen<T extends Element | null>(el: T, name: string, opts?: { loading?: boolean }): T;
export declare function tagAction<T extends Element | null>(el: T, id: string): T;
export declare function arg(key: string): string | null;
export declare function seeds(): string[];
export declare function seed(run: (name: string) => void | Promise<void>): Promise<string[]>;

export declare const API_ARG: 'api';
/** API address: the mock server while mflow captures (app.mock), normally `fallback`. */
export declare function apiBase(fallback: string): string;
