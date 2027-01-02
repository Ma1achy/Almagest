import { asText, buildVerbSystem, nearest, usage, wordsOf } from './verb-parse.dev.mjs';

const { plugs } = import.meta.env
  ? await import('../session/plug/cards.ts')
  : await import('../generated/verb-cards.gen.mjs');

export { asText, nearest, usage, wordsOf };
export const { onBare, notOnBare, verbs, devices, common, parse } = buildVerbSystem(plugs);
