import type { Colour } from '../../../built/towns/architecture/way';
import { frameOf, heightOf, type Wing } from '../../../built/towns/architecture/buildings/house/index';
import type { Kind } from '../../../built/towns/architecture/buildings/kinds';
import { linear, onto } from './svg';

const GREY = [0.3, 0.3, 0.3];
const SIDES: readonly ((w: Wing, along: number) => { at: [number, number]; out: [number, number] })[] = [
  (_, u) => ({ at: [u, 0], out: [0, -1] }), (w, u) => ({ at: [w.w, u], out: [1, 0] }), (w, u) => ({ at: [w.w - u, w.d], out: [0, 1] }), (w, u) => ({ at: [0, w.d - u], out: [-1, 0] }),
];
function seenFromFront(wing: Wing) {
  const f = frameOf(wing), xOf = ([a, b]: readonly [number, number]) => f.o[0] + a * f.x[0] + b * f.y[0];
  const corners = ([[0, 0], [wing.w, 0], [wing.w, wing.d], [0, wing.d]] as const).map(xOf);
  const openings = wing.open.flatMap(o => { const side = SIDES[o.side]?.(wing, o.u); return side && side.out[0] * f.x[1] + side.out[1] * f.y[1] < -0.5 ? [{ x: xOf(side.at), low: wing.base + o.v, w: o.w, h: o.h }] : []; });
  return { left: Math.min(...corners), right: Math.max(...corners), gable: Math.abs(f.x[1]) > 0.5, openings, low: wing.base, eaves: wing.base + heightOf(wing), rise: wing.roof.form === 'flat' || wing.roof.form === 'none' ? 0 : wing.roof.tan * wing.d / 2, over: wing.roof.eaves ?? 0 };
}

export function buildingSketch(built: Kind, colour: Colour): string {
  const wall = linear(colour.wall[0] ?? GREY), wood = linear(colour.wood[0] ?? GREY), roof = linear(colour.accent[0] ?? GREY);
  const wings = built.wings.map(seenFromFront), rounds = built.drums.map(d => ({ left: d.c[0] - d.r, right: d.c[0] + d.r, low: d.z0, top: d.z0 + d.h }));
  const bare = wings.length + rounds.length ? [] : [{ left: 0, right: built.w, low: 0, top: built.h }];
  const all = [...wings.map(w => ({ ...w, top: w.eaves + w.rise })), ...rounds, ...bare];
  const to = onto([Math.min(...all.map(p => p.left)), 0, Math.max(...all.map(p => p.right)), Math.max(...all.map(p => p.top))]);
  const box = (left: number, low: number, w: number, h: number, fill: string) => `<rect x="${to.x(left)}" y="${to.y(low + h)}" width="${to.long(w)}" height="${to.long(h)}" fill="${fill}" stroke="${wood}"/>`;
  const drawn = wings.map(w => {
    const ridge = w.gable ? [(w.left + w.right) / 2] : [w.right, w.left];
    const slope = [`${to.x(w.left - w.over)},${to.y(w.eaves)}`, `${to.x(w.right + w.over)},${to.y(w.eaves)}`, ...ridge.map(x => `${to.x(x)},${to.y(w.eaves + w.rise)}`)];
    return box(w.left, w.low, w.right - w.left, w.eaves - w.low, wall) + `<polygon points="${slope.join(' ')}" fill="${roof}" stroke="${wood}"/>` + w.openings.map(o => box(o.x - o.w / 2, o.low, o.w, o.h, wood)).join('');
  });
  return [...[...rounds, ...bare].map(p => box(p.left, p.low, p.right - p.left, p.top - p.low, wall)), ...drawn].join('');
}
