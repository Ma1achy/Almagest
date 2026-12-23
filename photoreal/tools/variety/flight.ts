// Poses for a flight up to one of the scene's own objects, with the disc's dust between: views for views.mjs.
//   npx vite-node tools/variety/flight.ts '{"class":"remnants","frames":24,"from":60,"to":1.6,"width":320,"height":180}' > VIEWS.json
// class: remnants, wind or planetary. from, to: distance in radii. id: which one (else the one of highest surface brightness near the disc's middle with 0.5 to 2 mag in front).
import { dustField } from '../../src/photometric/physics/dust/field';
import { discMean, sceneDust } from '../../src/photometric/physics/gas/scene-gas';
import { PN_FLOATS } from '../../src/photometric/physics/planetary/population';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { pnGalaxy } from '../../src/photometric/volume/pn-gpu';
import { ShellKind } from '../../src/photometric/volume/remnants';
import { mat3ToQuat } from '../../src/rosse-core/camera';

type V3 = [number, number, number];
const o = { class: 'remnants', frames: 24, from: 60, to: 1.6, turn: 0.5, width: 320, height: 180, fov: 40, av: [0.5, 2], bands: undefined, id: '', obs: { redshiftZ: 0 }, ...JSON.parse(process.argv[2] ?? '{}') } as { class: string; frames: number; from: number; to: number; turn: number; width: number; height: number; fov: number; av: [number, number]; bands?: string[]; id: string; obs: object };
const ctx = generateProceduralSplats(findScenario('milky_way')!.params).structureCtx, pc = 1000 * ctx.gas!.kpcPerUnit, dust = sceneDust(ctx), mean = discMean(ctx, ctx.gas!);
const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Dust between two places, mag in V. */
const column = (a: V3, b: V3) => { const l = pc * Math.hypot(...a.map((x, i) => x - b[i]!)), n = 120; let N = 0; for (let i = 0; i < n; i++) { const p = a.map((x, k) => x + (b[k]! - x) * (i + 0.5) / n) as V3; N += l / n * mean(p) * (0.02 + dustField(dust, null, p, 0.02 * l / pc)); } return N * 3.0857e18 / 1.87e21; };
interface Goal { id: string; at: V3; r: number; light: number }
const pn = o.class === 'planetary' ? pnGalaxy(ctx)! : null;
const goals: Goal[] = pn ? Array.from({ length: pn.count }, (_, i) => { const d = pn.data, k = i * PN_FLOATS; return { id: `n${pn.ids[i]}`, at: [d[k]!, d[k + 1]!, d[k + 2]!], r: d[k + 3]!, light: d[k + 4]! }; })
  : ctx.remnants!.shells.filter(s => o.class === 'wind' ? s.kind === ShellKind.WIND : s.kind === ShellKind.OLD).map(s => ({ id: s.id, at: s.centre, r: s.radiusPc, light: s.ha + s.o3 }));
const way = (g: Goal, turn: number): V3 => { const a = Math.atan2(g.at[1], g.at[0]) + 2.2 + turn; return unit([Math.cos(a), Math.sin(a), g.at[2] > 0 ? 0.12 : -0.12]); };
const start = (g: Goal) => g.at.map((x, i) => x + way(g, o.turn)[i]! * o.from * g.r / pc) as V3;
const wide = pn ? (g: Goal) => g.r > 0.25 : (g: Goal) => g.r > 8 && g.r < 40;
const goal = o.id ? goals.find(g => g.id === o.id)! : goals.filter(wide).sort((a, b) => b.light / b.r ** 2 - a.light / a.r ** 2).find(g => { const a = column(g.at, start(g)); return a > o.av[0] && a < o.av[1]; })!;
const views = Array.from({ length: o.frames }, (_, k) => {
  const f = o.frames > 1 ? k / (o.frames - 1) : 1, far = o.from * (o.to / o.from) ** f, w = way(goal, o.turn * (1 - f)), eye = goal.at.map((x, i) => x + w[i]! * far * goal.r / pc) as V3;
  const right = unit([-w[1], w[0], 0]), up = cross(w, right), down = up.map(x => -x) as V3;
  return { name: `${o.class}-${String(k).padStart(3, '0')}`, scenario: 'milky_way', obs: o.obs, bandIds: o.bands, width: o.width, height: o.height, far, id: goal.id, av: +column(goal.at, eye).toFixed(2),
    camera: { mode: 'fly', flyPos: eye, flyQuat: Array.from(mat3ToQuat(new Float32Array([...right, ...down, ...w]))), fovYDeg: o.fov, nearClip: 1e-8 } };
});
process.stdout.write(JSON.stringify(views));
