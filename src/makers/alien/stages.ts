/** The animals of the first makers' pictures (makers/alien/old/alien-beasts/cases.ts), without their places: a worker finds one of them again by its number. */
import { CASES } from './old/alien-beasts/cases.ts';
import { outside, pixOf, poseOf, put, camera, type Shot } from './old/alien-beasts/scenes.ts';
import { Scene, len, sub, unit } from './old/living-ground/kit.ts';
import { beastsOf } from './animals';
import type { Standing } from '../fauna/plans/words';

const made = new Map<string, Standing[]>(), MOST = 3;
/** As `stage` in cases.ts puts them, in its order. */
export function stagedBeast({ stage, words, n }: { stage: string; words: Readonly<Record<string, string>>; n: number }): Standing {
  const key = `${stage} ${JSON.stringify(words)}`; let l = made.get(key);
  if (!l) {
    const [name, shot] = stage.split(' ') as [string, Shot], c = CASES[name]!(words), a = c.cast[c.main]!, base = shot === 'place' ? c.place(c) : camera(a, c.t, shot, c.site, shot === 'face' ? c.face : c.body), sc = new Scene(), f = unit(sub(base.look, base.eye));
    for (const q of c.cast) { const d = sub(poseOf(q, c.t).p, base.eye); if (!outside(d, f, len(d), q.b.size, base.fov)) put(sc, q, c.t, base.eye, pixOf(base.fov, 1920)); }
    l = beastsOf(sc).map(({ b, ask }) => ({ ...b, ask })); if (made.size >= MOST) made.delete(made.keys().next().value!); made.set(key, l);
  }
  return l[n]!;
}
