p="tests/unit/closure-shells.test.ts"; s=open(p).read(); i=s.index("describe('depth shells inside a galaxy'"); h=s[:i]
h+='''
// How long every shell's copy is shown against what its own distance allows, and the marching thrown away. Pure motion along the leg, 3.15 pc a frame times v.
it('lives', () => {
  const opt = JSON.parse(process.env.OPT ?? '{}');
  for (const v of (process.env.V ?? '1').split(',').map(Number)) {
    const { s, enc } = world({ fullShells: 6, ...opt }), obs = new Float32Array(80), n = s.shells.length, step = 0.000667 * v, N = Math.max(3000, Math.round(3000 / Math.min(v, 1))), from = Math.min(N / 3, 4000);
    const z = () => new Array<number>(n).fill(0), swaps = z(), alone = z(), spent = z(), kept = z(), lost = z(), use = z(), oldest = z(), part = z(), limits = z(); let live = 0, whole = 0;
    const prev = s.shells.map(x => ({ cam: x.front.camera, back: x.back.camera, at: x.spent }));
    for (let i = 0; i < N; i++) {
      s.frame(enc, at(i * step), obs, 'k', {} as GPUBindGroup);
      s.shells.forEach((x, j) => { const p = prev[j]!, on = i >= from, sum = x.sum.at(-1) ?? 1;
        const swapped = x.front.camera !== p.cam && !!x.front.camera, dropped = !swapped && !!p.back && x.back.camera !== p.back;
        if (on) { if (swapped) { swaps[j]!++; use[j]! += x.use; } if (dropped) lost[j]! += p.at / sum; part[j]! += x.back.camera ? Math.max(0, x.spent - (x.back.camera === p.back ? p.at : 0)) / sum : 0;
          if (x.front.camera && j >= s.stats.first) { const a = cameraFrame(x.front.camera).eye, b = cameraFrame(at(i * step)).eye; oldest[j] = Math.max(oldest[j]!, Math.hypot(...a.map((q, k) => q - b[k]!)) / x.radius); } }
        prev[j] = { cam: x.front.camera, back: x.back.camera, at: x.back.camera ? x.spent : 0 }; });
      if (i >= from) { live += s.shells[Math.min(s.stats.first, n - 1)]!.radius * 4727.27; if (s.stats.first === n) whole++; }
    }
    const M = N - from, lim = travelLimit(s.options, step);
    const P = [75, 66, 75, 130, 250, 100]; console.log(`COST ${P.reduce((q, p, j) => q + p * part[j]! / M, 0).toFixed(2)} ms, over ${Math.max(...oldest.map(q => q / lim)).toFixed(2)} speed ${v} (${(step * 4727.27).toFixed(2)} pc a frame), limit ${lim.toFixed(3)}, live part to ${(live / M).toFixed(0)} pc, frames marched whole ${whole}`);
    s.shells.forEach((x, j) => console.log(`  ${(x.radius * 4727.27).toFixed(0).padStart(6)} pc: own limit ${(2 * lim * x.radius / step).toFixed(1).padStart(7)} frames, real life ${(swaps[j]! ? M / swaps[j]! : Infinity).toFixed(1).padStart(7)}, planned ${(use[j]! / Math.max(swaps[j]!, 1)).toFixed(1).padStart(7)}, farthest use ${oldest[j]!.toFixed(3)} of r, whole fills a frame ${(part[j]! / M).toFixed(4)}, thrown away ${(100 * lost[j]! / Math.max(part[j]!, 1e-9)).toFixed(1)} %`));
  }
}, 600000);
'''
open("tests/unit/_life.test.ts","w").write(h)
