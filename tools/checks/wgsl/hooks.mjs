export const HOOK_SAYS = {
  'hook-twice': 'Two volumes on one number: the shader draws the first in the place of the second. Give this one a hookId no other volume has.',
};

const HOOK = /(?:\bhookId\s*[:=]\s*|\b[A-Z_]*HOOK(?:_ID)?\s*=\s*)(\d+)\b/g;

export function hookPlaces(files) {
  const out = [], first = new Map();
  for (const [file, text] of files) {
    if (!file.startsWith('src/') || !file.endsWith('.ts')) continue;
    for (const [i, row] of text.split('\n').entries()) for (const [, number] of row.matchAll(HOOK)) {
      const holder = first.get(number);
      if (holder === undefined) { first.set(number, file); continue; }
      const what = `hookId ${number} is taken by ${holder.split('/').slice(-2).join('/')}`;
      out.push({ rule: 'hook-twice', file, line: i + 1, key: `${file.split('/').slice(-2).join('/')}: ${what}`, what });
    }
  }
  return out;
}
