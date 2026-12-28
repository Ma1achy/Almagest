import { posix } from 'node:path';
import { lexRust } from '../slop/code-tokens.mjs';

export function rustModulePlaces(files) {
  const out = [];
  for (const [file, text] of files) {
    if (!file.endsWith('.rs') || !text.includes('path')) continue;
    const tokens = lexRust(text).filter(token => !token.comment);
    const word = index => tokens[index]?.text;
    for (const [i, token] of tokens.entries()) {
      if (token.text !== 'path' || word(i - 2) !== '#' || word(i - 1) !== '[' || word(i + 1) !== '=' || word(i + 3) !== ']') continue;
      const path = /^(?:r#*)?"(.+\.rs)"#*$/.exec(word(i + 2))?.[1];
      if (!path) continue;
      const stem = posix.basename(path, '.rs').replace(/\.(gen|twin)$/, '');
      let at = i + 4;
      while (word(at) === '#') {
        while (at < tokens.length && word(at) !== ']') at++;
        at++;
      }
      if (word(at) === 'pub') {
        at++;
        if (word(at) === '(') {
          while (at < tokens.length && word(at) !== ')') at++;
          at++;
        }
      }
      if (word(at) !== 'mod' || word(at + 2) !== ';' || stem === 'lib' || stem === 'mod' || stem === word(at + 1)) continue;
      const line = text.slice(0, token.start).split('\n').length;
      const what = path + ' is called ' + word(at + 1);
      out.push({ rule: 'rust-mod-name', file, line, what, key: file + ': ' + what });
    }
  }
  return out;
}
