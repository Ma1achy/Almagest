const reader = './read.mjs';
export const plugs = import.meta.env
  ? (await import('./cards.ts')).plugs
  : await (await import(/* @vite-ignore */ reader)).readPlugs();
