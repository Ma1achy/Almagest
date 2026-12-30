import { unevenAt, unevenYoung } from '../../physics/gas/flow/uneven';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

export function unevenPoints(ctx: GalaxyStructureContext): void {
  const t = ctx.uneven!, place = (c: { x: number; y: number; z: number }) => { const u = unevenAt(t, c.x, c.y); return { ...u, x: c.x + u.shift[0], y: c.y + u.shift[1], z: c.z + u.height }; };
  if (ctx.young) unevenYoung(t, ctx.young);
  const all = ctx.hii?.clusters ?? [], q = all.reduce((s, c) => s + c.q, 0), kept = all.map(c => {
    const u = place({ x: c.centre[0], y: c.centre[1], z: c.centre[2] });
    return u;
  }), sumQ = all.reduce((s, c, i) => s + c.q * kept[i]!.births, 0);
  const mass = all.reduce((s, c) => s + c.massMsun, 0), sumM = all.reduce((s, c, i) => s + c.massMsun * kept[i]!.births, 0), gathers = new Set<object>();
  all.forEach((c, i) => {
    const u = kept[i]!, k = u.births * (sumQ ? q / sumQ : 1), m = u.births * (sumM ? mass / sumM : 1), d = [u.x - c.centre[0], u.y - c.centre[1], u.z - c.centre[2]] as const;
    c.centre = [u.x, u.y, u.z]; c.cloudAt = [c.cloudAt[0] + d[0], c.cloudAt[1] + d[1], c.cloudAt[2] + d[2]];
    c.q *= k; c.massMsun *= m;
    for (const other of c.others) { other.centre = [other.centre[0] + d[0], other.centre[1] + d[1], other.centre[2] + d[2]]; other.massMsun *= m; }
    if (c.gather && !gathers.has(c.gather)) { gathers.add(c.gather); c.gather.at = [c.gather.at[0] + d[0], c.gather.at[1] + d[1], c.gather.at[2] + d[2]]; }
  });
  for (const s of ctx.remnants?.shells ?? []) { const u = place({ x: s.centre[0], y: s.centre[1], z: s.centre[2] }); s.centre = [u.x, u.y, u.z]; }
  for (const a of ctx.anchors) if (a.kind) Object.assign(a, (({ x, y, z }) => ({ x, y, z }))(place(a)));
}
