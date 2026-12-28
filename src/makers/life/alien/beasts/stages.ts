import { BoundedMap } from '../../../../core/memory/cache';
import { CASES } from './cases.ts';
import { outside, pixOf, poseOf, put, camera, type Shot } from './scenes.ts';
import { Scene, len, sub, unit } from '../living-ground/kit.ts';
import { beastsOf } from '../species/animals';
import type { Standing } from '../../fauna/plans/words';

const made = new BoundedMap<string, Standing[]>(3);
export function stagedBeast({ stage, words, n }: { stage: string; words: Readonly<Record<string, string>>; n: number }): Standing {
  const key = `${stage} ${JSON.stringify(words)}`;
  const l = made.getOrMake(key, () => {
    const [name, shot] = stage.split(' ') as [string, Shot], c = CASES[name]!(words), a = c.cast[c.main]!, base = shot === 'place' ? c.place(c) : camera(a, c.t, shot, c.site, shot === 'face' ? c.face : c.body), sc = new Scene(), f = unit(sub(base.look, base.eye));
    for (const q of c.cast) { const d = sub(poseOf(q, c.t).p, base.eye); if (!outside(d, f, len(d), q.b.size, base.fov)) put(sc, q, c.t, base.eye, pixOf(base.fov, 1920)); }
    return beastsOf(sc).map(({ b, ask }) => ({ ...b, ask }));
  });
  return l[n]!;
}
