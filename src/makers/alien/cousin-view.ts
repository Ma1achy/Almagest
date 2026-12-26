/** A place on a world near to Earth, as its maker built it for one of its three pictures (makers/alien/old/earth-cousins/build.ts), with its grazers noted where he set them. Birds are left out: they wait for the birds' own turn. */
import { note } from './animals';
import type { CousinId } from './cousins';
import { build, crown, line } from './old/earth-cousins/build.ts';
import { WORLDS } from './old/earth-cousins/worlds.ts';

/** Squares of the little net of heights under an animal, and how far it reaches to each side, in heights of its back. */
const NET = 24, SIDE = 2;
export function cousinView(id: CousinId, cam = 'eye') {
  const w = WORLDS[id]!, { scene, view, cast, height } = build(id, cam);
  cast.forEach((a, i) => {
    if (a.c.sort !== 'beast') return;
    const h = a.c.body.h!, d = 2 * SIDE * h / NET, z = height(a.x, a.y), net: number[] = [];
    for (let j = 0; j <= NET; j++) for (let k = 0; k <= NET; k++) net.push(Math.round(1e3 * (height(a.x + (k - NET / 2) * d, a.y + (j - NET / 2) * d) - z)) / 1e3);
    // He stands at nought on ground that counts from under him, turned as he is.
    const words = line(w, a).split(' '); words[2] = '0'; words[3] = '0';
    note(scene, { design: `${id} ${cam} ${i}`, pose: '', cousin: { line: words.join(' '), h, up: crown(a.c), net: [-SIDE * h, -SIDE * h, d, NET + 1, ...net], eye: [0, 1, 2].map(k => (view.eye as number[])[k]! - [a.x, a.y, z][k]!) } }, [1, 0, 0, a.x, 0, 1, 0, a.y, 0, 0, 1, z]);
  });
  return { scene, view: { size: [1600, 1000], ...view } };
}
