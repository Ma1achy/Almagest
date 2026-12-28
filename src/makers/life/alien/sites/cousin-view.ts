import { note } from '../species/animals';
import type { CousinId } from './cousins';
import { build, cameraOf, crown, line } from '../earth/build.ts';
import { WORLDS } from '../earth/worlds.ts';

const NET = 24, SIDE = 2;
const sized = (view: Record<string, number | number[]>) => ({ size: [1600, 1000], ...view });
export const cousinCamera = (id: CousinId, cam = 'eye') => sized(cameraOf(id, cam));

export function cousinView(id: CousinId, cam = 'eye') {
  const w = WORLDS[id]!, { scene, view, cast, height } = build(id, cam);
  cast.forEach((a, i) => {
    if (a.c.sort !== 'beast') return;
    const h = a.c.body.h!, d = 2 * SIDE * h / NET, z = height(a.x, a.y), net: number[] = [];
    for (let j = 0; j <= NET; j++) for (let k = 0; k <= NET; k++) net.push(Math.round(1e3 * (height(a.x + (k - NET / 2) * d, a.y + (j - NET / 2) * d) - z)) / 1e3);
    const words = line(w, a).split(' '); words[2] = '0'; words[3] = '0';
    note(scene, { design: `${id} ${cam} ${i}`, pose: '', cousin: { line: words.join(' '), h, up: crown(a.c), net: [-SIDE * h, -SIDE * h, d, NET + 1, ...net], eye: [0, 1, 2].map(k => (view.eye as number[])[k]! - [a.x, a.y, z][k]!) } }, [1, 0, 0, a.x, 0, 1, 0, a.y, 0, 0, 1, z]);
  });
  return { scene, view: sized(view) };
}
