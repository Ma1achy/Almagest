import { createHash } from 'node:crypto';
import { tokensOf } from '../tools/code-tokens.mjs';

export function codeHash(language: 'wgsl' | 'rs', ...texts: readonly string[]): string {
  const hash = createHash('sha256');
  for (const text of texts) hash.update(tokensOf(`code.${language}`, text).join('\n'));
  return hash.digest('hex').slice(0, 16);
}
