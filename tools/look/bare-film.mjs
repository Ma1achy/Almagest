import { readFileSync } from 'node:fs';
import { filmPath } from './batch.mjs';
import { parse } from '../../src/ui/verbs.mjs';

export async function bareFilm(run, flags, [file]) {
  const path = filmPath(JSON.parse(readFileSync(file, 'utf8'))), stem = (flags.out ?? 'film').replace(/\.png$/, ''), frames = [];
  for (const entry of path) {
    for (const command of entry) await run({ ...command, flags: { ...command.flags, bare: true } });
    const out = stem + '-' + String(frames.length + 1).padStart(4, '0') + '.png';
    await run(parse(['look', '--bare', '--out', out]));
    frames.push(out);
  }
  const strip = flags.strip ? flags.out ?? 'strip.png' : undefined;
  if (strip) await (await import('./compare.mjs')).strip(frames, strip);
  return { engine: 'bare', frames, strip, out: strip ?? frames.at(-1), note: 'Picture by picture: no claim of speed' };
}
