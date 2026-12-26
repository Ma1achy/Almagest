// Draw unpicked regions with and without crafted pieces, on every core.
//   node run.mjs sheet.ts OUT [count=12] [size=1000] [first=0] [zoom=1] [seed]
// Writes OUT/<nn><a|b>.f32 (rgb, linear) and .json (stars, facts); a = natural, b = with crafted pieces.
// tone.py turns them into pictures and sheets.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { random } from '../../../src/makers/galaxy/physics/gas/clouds';
import { hasCrafted } from '../../../src/makers/galaxy/physics/nebular/crafted';
import { Painter } from './march';
import { region, scene, unpicked, type V3 } from './region';

const [out, countArg, sizeArg, firstArg, zoomArg, seedArg, job] = process.argv.slice(2);
const count = Number(countArg ?? 12), size = Number(sizeArg ?? 1000), first = Number(firstArg ?? 0), zoom = Number(zoomArg ?? 1), seed = seedArg && seedArg !== '-' ? Number(seedArg) : undefined;
const SPP = Number(process.env.SPP ?? 3);
/** Frame the first crafted trunk (else the first piece) instead of the region, in both pictures. */
const FOCUS = !!process.env.FOCUS;
/** ROWS=a/b: only that share of the rows, so that a large picture can be cut into jobs; tone.py joins them. CROP=x,y,w: a square window, as shares of the frame. */
const rows = (process.env.ROWS ?? '0/1').split('/').map(Number) as [number, number], crop = process.env.CROP?.split(',').map(Number) as [number, number, number] | undefined;
const only = process.env.ONLY?.split(',').map(Number);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return a.map(x => x / l) as V3; };

/** IDS=a,b: those clusters' regions (the one that holds the cluster, else the brightest of its complex), to follow a region through a change. */
function named(sc: ReturnType<typeof scene>, n: number) {
  const ids = process.env.IDS?.split(',');
  if (!ids) return unpicked(sc, Math.max(24, n));
  return ids.map(id => sc.clusters.find(c => c.id === id || c.others.some(o => o.id === id))
    ?? sc.clusters.filter(c => c.id.startsWith(id.split('.').slice(0, 2).join('.') + '.')).sort((a, b) => b.q - a.q)[0]!).filter(Boolean);
}
if (job === undefined) {
  fs.mkdirSync(out!, { recursive: true });
  const cores = Number(process.env.CORES ?? 4);
  await Promise.all(Array.from({ length: cores }, (_, k) => new Promise<void>((ok, bad) => {
    spawn(process.execPath, ['--max-old-space-size=3000', process.argv[1]!, out!, String(count), String(size), String(first), String(zoom), seedArg ?? '-', `${k}/${cores}`], { stdio: 'inherit' })
      .on('exit', c => c ? bad(new Error(`worker ${k}: ${c}`)) : ok());
  })));
} else {
  const [k, of] = job.split('/').map(Number) as [number, number], sc = scene(seed), all = named(sc, count + first), out5 = new Float64Array(5);
  const list = Array.from({ length: count }, (_, i) => i + first).filter(i => !only || only.includes(i));
  for (let q = 0; q < list.length; q++) for (const crafted of [false, true]) {
    const i = list[q]!;
    const strips = rows[1] > 1;
    if ((!strips && q % of !== k) || (process.env.KIND && process.env.KIND !== (crafted ? 'b' : 'a'))) continue;
    const start = Date.now(), c = all[i]!, g = region(sc, c, crafted || FOCUS, Number(process.env.MAP ?? 128), process.env.MAP_CACHE ?? path.join(out!, 'maps'));
    const aim = FOCUS ? g.craft!.pieces.find(q2 => q2.kind !== 'globule' && q2.kind !== 'lane' && q2.kind !== 'comet') ?? g.craft!.pieces[0] : undefined;
    if (process.env.MAPS_ONLY) continue;
    const kind = ['drop', 'jet', 'bubble'].indexOf(process.env.BODY ?? ''), body = kind < 0 ? undefined : g.young?.bodies.find(b => b.kind === kind);
    if (kind >= 0 && !body) { console.log(i, 'has none'); continue; }
    if (!crafted) { g.craft = null; g.craftMap = null; g.young = null; }
    const p = new Painter(sc, g);
    // Six chance directions; the least dusty one is what a telescope would have been pointed at.
    const reach = Math.max(p.own, Math.hypot(...g.cloud.giantAt) + g.cloud.wide);
    let dir: V3 = [0, 0, 1], least = Infinity;
    for (let j = 0; j < 6; j++) {
      const z = 2 * random(sc.seed, c.key, 7000 + 2 * j) - 1, a = 2 * Math.PI * random(sc.seed, c.key, 7001 + 2 * j), r = Math.sqrt(1 - z * z), d: V3 = [r * Math.cos(a), r * Math.sin(a), z];
      let col = 0;
      for (let s = 0; s < 60; s++) { const x = reach * (s + 0.5) / 60; if (x > g.map.meanR) col += g.cloud.density(d.map(v => -v) as V3, x, 0.03 * x); }
      if (col < least) { least = col; dir = d; }
    }
    const right = unit(cross(dir, Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), up = cross(right, dir), whole = (body ? body.size * [7, 1.6, 2][kind]! : aim ? 1.15 * aim.reach : 1.65 * g.map.meanR) / zoom, half = whole * (crop?.[2] ?? 1), mid = body?.at ?? aim?.centre ?? [0, 0, 0], pix = 2 * half / size;
    const img = new Float32Array(3 * size * size);
    const cx = mid.reduce((t, w, m) => t + w * right[m]!, 0) + (crop ? (2 * crop[0] - 1) * whole + half : 0), cy = mid.reduce((t, w, m) => t + w * up[m]!, 0) - (crop ? (2 * crop[1] - 1) * whole + half : 0);
    const y0 = strips ? Math.floor(size * (rows[0] * of + k) / (rows[1] * of)) : 0, y1 = strips ? Math.floor(size * (rows[0] * of + k + 1) / (rows[1] * of)) : size;
    const parts = process.env.PARTS ? new Float32Array(21 * size * size) : null;
    let steps = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < size; x++) {
      if (parts) p.parts = new Float64Array(21);
      const a = (x + 0.5) * pix - half + cx, b = half - (y + 0.5) * pix + cy, o = [0, 1, 2].map(m => a * right[m]! + b * up[m]!) as V3, noise = 0.5 + Number(process.env.JITTER ?? 0) * (((52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1)) % 1 + 1) % 1 - 0.5);
      // Each pixel's samples start at their own depth, as the renderer's do: shared depths print contour lines on grazed walls.
      const own = random(sc.seed, x + size * y, 9001);
      const l = Math.sqrt(Math.max(reach * reach - a * a - b * b, 0));
      for (let k2 = 0; k2 < SPP; k2++) {
        p.ray([0, 1, 2].map(m => o[m]! + pix * ((0.7549 * k2 % 1 - 0.5) * right[m]! + (0.5698 * k2 % 1 - 0.5) * up[m]!)) as V3, dir, -l, l, pix, SPP > 1 ? (own + k2 / SPP) % 1 : noise, out5);
        for (let m = 0; m < 3; m++) img[3 * (x + size * y) + m]! += out5[m]! / SPP;
        steps += out5[4]! / SPP;
      }
      if (parts) for (let m = 0; m < 21; m++) parts[m + 21 * (x + size * y)] = p.parts![m]! / SPP;
    }
    p.parts = null;
    const lum = sc.stars * c.massMsun, stars = g.stars.map(s => {
      const a = s.at.reduce((t, w, m) => t + w * right[m]!, 0), b = s.at.reduce((t, w, m) => t + w * up[m]!, 0), t = s.at.reduce((q2, w, m) => q2 + w * dir[m]!, 0);
      p.ray([0, 1, 2].map(m => a * right[m]! + b * up[m]!) as V3, dir, -reach, t, pix, 0.5, out5);
      return { x: (a - cx + half) / pix, y: (half - b + cy) / pix, rgb: [0, 1, 2].map(m => lum * s.light * sc.colour[12 + m]! / (pix * pix) * Math.exp(-sc.grain[m]!.k * out5[3]!)) };
    });
    for (let q2 = 0; q2 < img.length; q2 += 3) img.set(sc.toRgb([img[q2]!, img[q2 + 1]!, img[q2 + 2]!]), q2);
    for (const s of stars) s.rgb = sc.toRgb(s.rgb);
    const name = path.join(out!, `${String(i).padStart(2, '0')}${crafted ? 'b' : 'a'}`);
    if (parts) fs.writeFileSync(strips ? `${name}.p${String(rows[0] * of + k).padStart(2, '0')}` : `${name}.parts`, Buffer.from(parts.buffer, 84 * size * y0, 84 * size * (y1 - y0)));
    fs.writeFileSync(strips ? `${name}.r${String(rows[0] * of + k).padStart(2, '0')}` : `${name}.f32`, Buffer.from(img.buffer, strips ? 12 * size * y0 : 0, 12 * size * (y1 - y0)));
    fs.writeFileSync(`${name}.json`, JSON.stringify({ id: c.id, size, half, dir, centre: c.centre, pc: sc.pc, live: hasCrafted(sc.seed, c.key, c.ageMyr), meanR: g.map.meanR, ageMyr: c.ageMyr, q49: c.q / 1e49, massMsun: c.massMsun, nII: g.map.nII, steps: steps / size / size, stars,
      share: g.craft?.share ?? 0, balance: g.craftMap?.balance ?? 1, pieces: g.craft?.pieces.map(p2 => `${p2.kind}:${p2.segments.length}`) ?? [], seconds: (Date.now() - start) / 1000 }));
    console.log(name, `${c.id} R ${g.map.meanR.toFixed(1)} pc, ${c.ageMyr.toFixed(1)} Myr, Q49 ${(c.q / 1e49).toFixed(1)}, ${(steps / size / size).toFixed(0)} steps, share ${(g.craft?.share ?? 0).toFixed(3)}, balance ${(g.craftMap?.balance ?? 1).toFixed(3)}, ${((Date.now() - start) / 1000).toFixed(0)} s`);
  }
}
