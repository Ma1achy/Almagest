// What bytes.mjs runs. Each case drives the engine's own writers through every way they write: made whole, patched, given up again. A private name in
// here that a change renames must be renamed here too: the case then fails, it is never passed over.
const galaxies = async (load, seeds, more = {}) => {
  const { generateProceduralSplats } = await load('photometric/procedural.ts'), { findScenario } = await load('photometric/presets.ts');
  return seeds.map(seed => ({ ctx: generateProceduralSplats({ ...findScenario('milky_way').params, ...more, seed }).structureCtx, kept: 1 }));
};

export const cases = {
  async regions({ load, device, encoder, thing, stage }) {
    const { VtHii, hiiScene, hiiFrameRow, HII_TABLE_ROWS, VT_HII_MAX } = await load('photometric/volume/hii-gpu.ts'), { VtSum } = await load('photometric/volume/hii-sum.ts');
    const { VtTiles } = await load('photometric/volume/tiles.ts');
    for (const [what, seeds, more] of [['more regions than seats', [101, 202], {}], ['crafted gas, eddies at rest', [101], { craftedGas: true, liveEddies: false }]]) {
      const many = seeds.length > 1, sc = hiiScene(await galaxies(load, seeds, more), 500), hii = new VtHii(device, thing()), sum = new VtSum(device, thing(), new VtTiles(device));
      if (many && sc.regions.length <= VT_HII_MAX) throw Error(`only ${sc.regions.length} regions: the seats are never dealt`);
      await hii.ready; hii.setScene(sc);
      const tables = device.createBuffer({ label: `tables, ${what}`, size: 16 * (500 + HII_TABLE_ROWS), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
      device.queue.writeBuffer(tables, 16 * 500, sc.rows);
      const prims = Float32Array.from(sc.prims.flat().flatMap(p => [p.kind, ...p.centre, ...p.lo, ...p.hi, ...(p.rows ?? []).flat(), ...(p.params ?? []), ...(p.params2 ?? [])]));
      await stage(`${what}, made (${sc.regions.length} regions)`, { rows: sc.rows, 'frame row': Float32Array.from(hiiFrameRow(sc)), light: Float32Array.from(sc.light.flatMap(l => [l.near, l.reach, l.light])), prims });
      const bright = [...sc.regions].sort((a, b) => b.c.q - a.c.q), by = (r, pc) => sc.light.map((_, s) => s === r.system ? r.c.centre.map((x, i) => x + (i === 2 ? pc / r.pc : 0)) : [0, 0, 3]);
      // Beside the brightest, beside another, far from all: maps are made, change their size and are given up.
      for (const [where, eyes, pix] of [['near', by(bright[0], 60), 1e-3], ['nearer', by(bright[0], 25), 1e-3], ['beside another', by(bright[Math.min(40, bright.length - 1)], 60), 1e-3], ['far', sc.light.map(() => [0, 0, 400]), 1e-2]]) {
        for (let k = 0; k < 4; k++) hii.encode(encoder(), thing(), tables, eyes, pix);
        const found = hii.sumRegions();
        await stage(`${what}, ${where}: ${sc.regions.filter(r => r.slot).length} maps, ${hii.built} built`);
        sum.set = found.slice(0, 5); sum.coming = found.slice(3, 9); sum.next = new Map();
        sum.mark(tables, found);
        await stage(`${what}, ${where}: sums marked`, { found: Float32Array.from(hii.sumRegions().flatMap(r => [r.row, ...r.centre, r.pc, r.system, r.front, r.lit, r.own, ...r.giantAt, r.giant, r.giantScale, r.light, r.map])) });
      }
    }
  },
};
