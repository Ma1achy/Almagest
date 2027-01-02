import { plugs } from '../session/plug/for-tools.mjs';
import { asText, buildVerbSystem, nearest, usage, wordsOf } from './verb-parse.dev.mjs';

export { asText, nearest, usage, wordsOf };
export const { onBare, notOnBare, verbs, devices, common, parse } = buildVerbSystem(plugs);
