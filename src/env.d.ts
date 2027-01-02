/// <reference types="vite/client" />
declare module '*.wgsl?raw' {
  const src: string;
  export default src;
}

declare const __ALMAGEST_VERSION__: string;

declare const __ALMAGEST_BUILD_SOURCE__:
  | { readonly mode: 'development' }
  | { readonly mode: 'build'; readonly commit: string | null; readonly dirty: boolean | null };

declare const __ALMAGEST_HOME_LAWS__: string;

declare const __ALMAGEST_LAWS__: Readonly<Record<string, string>>;

interface Window {
  almagest?: {
    run: (line: string) => Promise<string>;
    readonly ready: boolean;
    ask: (words: string[], signal?: AbortSignal, waits?: import('./ui/agent/settled').Waits) => Promise<unknown>;
    console: { readonly entries: Pick<import('./ui/commands/console').Console['entries'][number],'kind'|'text'>[] };
  };
}
