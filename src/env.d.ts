/// <reference types="vite/client" />
declare module '*.wgsl?raw' {
  const src: string;
  export default src;
}

declare const __ALMAGEST_VERSION__: string;

declare const __ALMAGEST_BUILD_SOURCE__:
  | { readonly mode: 'development' }
  | { readonly mode: 'build'; readonly commit: string | null; readonly dirty: boolean | null };
