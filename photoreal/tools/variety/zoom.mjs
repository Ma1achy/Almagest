// Total light of objects over the law's at every distance, and how steady they are from one frame to the next.
//   node tools/variety/zoom.mjs '{"class":"remnants","only":[25],"n":512,"alone":true}'
// For each radius in march pixels: light drawn over the law's per line; then the camera moves by a tenth of a pixel sideways and by half
// a percent closer, and the change of the picture (whole, and largest pixel over the brightest) is printed beside what those moves must cause:
// the same moves of the finished picture itself.
import { openLab } from './open.mjs';
const { page, close } = await openLab(process.argv[2]);
const rows = await page.evaluate(async () => {
  const { lab } = await import('/lab.js'), sc = await (await fetch('/scene')).json(), L = await lab(sc), PC = sc.pcPerUnit, d = L.device, rows = [];
  for (const o of sc.objects) {
    await L.load(o); const ax = L.axes(o.view, o.roll), R = o.facts.radiusPc / PC, D = sc.far * o.reachPc / PC;
    const law = o.facts.shells ? o.facts.shells.reduce((s, x) => [s[0] + x.o3 * (1 + 1 / 2.98), s[1] + x.ha, s[2] + x.n2, s[3] + x.s2], [0, 0, 0, 0]) : [o.facts.o3 * (1 + 1 / 2.98), o.facts.ha, o.facts.n2 * (1 + 1 / 2.96), 0];
    for (const px of [1.5, 3, 4.5, 6, 10, 20, 40, 80, 160]) {
      const n = Math.min(900, Math.ceil(2.2 * px * o.reachPc / o.facts.radiusPc + 24)), focal = px * D / R, rays = 4;
      const shot = async (side, near, focal1 = focal) => {
        const to = L.target(n, n), far = D * (1 - near);
        for (let r = 0; r < rays; r++) d.queue.submit([L.shoot({ eye: o.centre.map((c, i) => c - far * o.view[i] + side * D / focal * ax.right[i]), ...ax, focal: focal1, w: n, h: n, far: 2.5 * D, frame: r, jitter: [(r * 0.7548777 + 0.5) % 1 - 0.5, (r * 0.5698403 + 0.5) % 1 - 0.5], to }).finish()]);
        const a = new Float32Array(await L.read(to, 32 * n * n)); to.destroy(); const s = [0, 0, 0, 0], p = new Float64Array(n * n);
        for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) { const v = a[8 * i + c] * sc.units[c]; s[c] += v / rays; p[i] += v / rays; } return { s, p };
      };
      const a = await shot(0, 0), b = await shot(0.1, 0), z = await shot(0, 0.005), area = (D / focal) ** 2, all = a.p.reduce((s, x) => s + x, 0), top = a.p.reduce((s, x) => Math.max(s, x), 0);
      const diff = (p, q) => { let s = 0, m = 0; for (let i = 0; i < p.length; i++) { const e = Math.abs(p[i] - q[i]); s += e; m = Math.max(m, e); } return [+(s / all).toFixed(4), +(m / top).toFixed(4)]; };
      // A tenth of a pixel sideways, done to the picture: what must change at least.
      const moved = Float64Array.from(a.p, (x, i) => 0.9 * x + 0.1 * (i % n < n - 1 ? a.p[i + 1] : 0));
      rows.push({ id: o.id, px, light: a.s.map((x, c) => law[c] ? +(x * area / law[c]).toFixed(3) : 0).join(' '), aside: diff(a.p, b.p).join(' / '), must: diff(a.p, moved).join(' / '), closer: diff(a.p, z.p).join(' / ') });
    }
  }
  return rows;
});
console.table(rows); await close();
