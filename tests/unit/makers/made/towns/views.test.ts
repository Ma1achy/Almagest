/** Writes src/makers/made/views.json from the makers' own scenes: MADE_VIEWS=1 npx vitest run tests/unit/makers/made/towns/views.test.ts. Lengths in m on the scene's axes. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { PICTURES } from '../../../../../src/makers/made/scenes';
import { aboutScene, sunsOf, worldsOf } from '../../../../../src/makers/made/core';

const FILE = new URL('../../../../../src/makers/made/views.json', import.meta.url);
it.runIf(process.env.MADE_VIEWS)('writes', () => {
  const had: Record<string, unknown> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  for (const [name, line] of PICTURES) {
    if (had[name] || process.env.MADE_VIEWS !== '1' && !process.env.MADE_VIEWS!.split('|').includes(name)) continue;
    try {
      const a = aboutScene(line);
      had[name] = { eye: a.eye, look: a.look, up: a.up, lensMm: a.lensMm, suns: sunsOf(line).map(s => ({ at: s.at, radiusM: s.radiusM, kelvin: s.kelvin, share: s.share, mirrors: !!s.mirrors })), worlds: worldsOf(line).map(w => ({ middle: w.middle, radiusM: w.radiusM, kind: w.kind, air: w.air, cloud: w.cloud, sea: w.sea })), lamps: a.lamps, haze: a.murk ? a.murk.sea ? 'sea' : 'air' : null };
      console.log('LOG', name, JSON.stringify((had[name] as any).worlds.map((w: any) => [w.kind, ...w.middle.map((x: number) => +x.toPrecision(4)), w.radiusM])), a.lamps, (had[name] as any).haze, (had[name] as any).suns.length);
    } catch (e) { console.log('LOG', name, 'FAILED', String(e).slice(0, 200)); }
    writeFileSync(FILE, JSON.stringify(had));
  }
}, 7_200_000);
