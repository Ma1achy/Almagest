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
      await stage(`${what}, made (${sc.regions.length} regions)`, { rows: sc.rows, 'frame row': Float32Array.from(Object.values(hiiFrameRow(sc))), light: Float32Array.from(sc.light.flatMap(l => [l.near, l.reach, l.light])), prims });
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

  /** The frame's rows, a galaxy's block, its gas, the eye's rows and the fill's, and what the camera and the bands write into them. */
  async systems({ load, device, stage }) {
    const fill = await load('photometric/volume/fill-tables.ts'), layout = await load('photometric/volume/layout.ts'), { eyeRows } = await load('photometric/volume/starlight.ts');
    const { systemAnchor } = await load('photometric/volume/origin.ts'), { buildGasMaps, hydrogenPerDust } = await load('photometric/physics/dust/gas-maps.ts'), density = await load('photometric/physics/dust/density.ts');
    const { hiiScene } = await load('photometric/volume/hii-gpu.ts'), { VtHost } = await load('photometric/volume/host.ts');
    const all = await galaxies(load, [101, 202], { localBubble: 1 }), { VT_FRAME_ROWS: F, VT_SYSTEM_ROWS: S } = layout, comps = new Float32Array(2 * fill.VT_FILL_COMP_FLOATS);
    const made = all.map(({ ctx }, i) => {
      const gas = ctx.gas, maps = buildGasMaps(gas, ctx, 64, 64), ism = { alfvenMach: 0.8, drivingB: 0.5, localIsm: 1, localBubble: 1 };
      fill.vtFillComp(comps, i, { rotation: [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6], scale: 1 + i, centre: [0.1, -0.2 * i, 0.3], layer: i, primary: i === 0 });
      const rows = fill.vtSystemRows({ ctx, ism, lutReady: true, gasParams: maps.params, rootLevel: -3, maxLevel: 5, localPerWorld: 0.7, halo: { z: 0.1, height: 0.78, ...i ? { r: 5, zExt: -2 } : {} } });
      const filled = fill.vtFillRows({ ctx, ism, halo: { strength: 0.3, centre: [1, 2, 3], agn: 0.4, cone: [0, 0.6, 0.8, 0.5], bound: 9 }, wisp: { frequency: 0.34, on: true } });
      const points = [[1.7, 0.1, 0.001], [-0.4, 2.2, 0.05], [0.01, 0, 0], [-1.7, 0, 0.02]];
      return { ctx, maps, rows, filled, seen: Float32Array.from(points.flatMap(p => { const d = density.dustPhases(maps, p); return [...d.rho, ...d.variance, d.clumped, d.hii, d.dig, d.young, density.mapColumn(maps, p[0], p[1]), density.bubble(maps, ...p), density.cloudCount(maps)]; })) };
    });
    fill.vtSystemComps(made[0].rows, comps, l => 900 + 149 * l);
    fill.vtSystemComps(made[1].rows, comps.slice(0, fill.VT_FILL_COMP_FLOATS), () => 77);
    const whole = Object.fromEntries(made.flatMap(({ maps, rows, filled, seen }, i) => [[`params ${i}`, maps.params], [`block ${i}`, rows.slice()], [`fill ${i}`, filled], [`gas ${i}`, seen],
      [`gas block ${i}`, fill.vtGasBlock(maps.params, hydrogenPerDust(all[i].ctx.gas, maps.rMin, maps.lnSpan))], [`eye in ${i}`, eyeRows([-1.7, 0.2, 0.004], 0.6)], [`eye out ${i}`, eyeRows([3, 9, 20])]]));
    const { packPrim } = await load('photometric/volume/tree.ts'), { carriedKey } = await load('photometric/volume/carried-gpu.ts'), prim = new Float32Array(3 * layout.VT_PRIM_FLOATS);
    packPrim(prim, 0, { centre: [1, 2, 3], kind: 3, rows: [[4, 5, 6], [7, 8, 9], [10, 11, 12]], params: [13, 14, 15, 16], params2: [17, 18, 19, 20] }); packPrim(prim, 2, { centre: [1, 2, 3], kind: 0x105 });
    const key = Uint32Array.from(carriedKey(1, { starsStay: true, given: 1, lo: [-1, -2, -0.1], hi: [3, 1, 0.2], level: 4 }));
    await stage('made', { ...whole, prim, key, comps, 'fill data': fill.vtFillData(made.map((m, i) => ({ rows: m.filled, comps: comps.slice(24 * i, 24 * (i + 1)) })), made.map(m => m.maps.params)), anchor: systemAnchor(made[0].rows, [1.7, -0.3, 0.004]) });
    // The host's own writes: bands, bounds, the camera's origin, the colours of another filter.
    const host = Object.create(VtHost.prototype), hii = hiiScene(all, 1200), lots = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const buffer = (label, size) => device.createBuffer({ label, size, usage: lots }), tables = buffer('tables', 16 * (F + 2 * S)), rows = new Float32Array(4 * (F + 2 * S));
    made.forEach((m, i) => rows.set(m.rows, 4 * (F + S * i)));
    Object.assign(host, { device, tables, tableRows: new Float32Array(4 * F), gamerBounds: [4, 3, 2, 1], lastIr: '', origin: [0, 0, 0], viewSystems: buffer('view systems', 1024), coloursAll: buffer('colours', 4096), dustIr: buffer('ir', 65536), dustIrAll: buffer('all ir', 65536) });
    const band = i => ({ k: [1.1 + i, 0.9, 0.7], albedo: [0.5, 0.6, 0.7 - i / 10], g: [0.4, 0.5, 0.6], hydrogenLine: i ? [0, 2e-3, 0] : [0, 0, 0], tables: [], nebula: [0, 1, 2].map(b => Float32Array.from({ length: 16 }, (_, k) => i + b + k / 16)) });
    const places = [0, 1].map(i => ({ centre: [0.5 * i, 0.1, -0.2], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1 }));
    host.scene = { content: [0, 1], hii, kpcPerUnit: 4.6, tables: rows, places, frame: places[0], frames: places, tree: { systemBuffer: () => new Float32Array(2 * layout.VT_SYSTEM_FLOATS).fill(0.25) } };
    device.queue.writeBuffer(tables, 0, rows);
    host.writeFrame([band(0), band(1)], 0.8, { fMs: 0.3, boost: 1.4 }, 0.02); await stage('bands');
    host.writeOrigin(host.scene); await stage('origin');
    host.setLuts([band(0), band(1)], 'x'); host.irBlocks = 3; host.irSystems = 2;
    host.selectIr({ copyBufferToBuffer: (a, from, b, to, n) => device.queue.writeBuffer(b, to, a.bytes.slice(from, from + n)) }, 1); await stage('another filter');
    host.scene = null; host.writeFrame([band(0)], 0, { fMs: 0, boost: 0 }); await stage('no galaxy');
  },

  /** Remnants and wind shells, planetary nebulae and their globules: made, given maps, given up. */
  async shells({ load, device, encoder, thing, stage }) {
    const { VtShells, shellScene } = await load('photometric/volume/remnant-gpu.ts'), pn = await load('photometric/volume/pn-gpu.ts'), { VtTiles } = await load('photometric/volume/tiles.ts');
    const all = (await galaxies(load, [101, 202])).map(g => g.ctx), sc = shellScene(all, 300), shells = new VtShells(device, thing());
    const buffer = (label, rows) => device.createBuffer({ label, size: 16 * rows, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    const tables = buffer('shell tables', 300 + sc.rows.length / 4);
    await shells.ready; shells.setScene(sc); device.queue.writeBuffer(tables, 16 * 300, sc.rows);
    await stage(`${sc.shells.length} shells`, { rows: sc.rows, prims: Float32Array.from(sc.prims.flatMap(p => [...p.centre, ...p.params, ...p.lo, ...p.hi])) });
    const wide = [...sc.shells].sort((a, b) => b.s.radiusPc - a.s.radiusPc), looks = (p, far) => all.map((_, i) => ({ eye: i === p.system ? p.s.centre.map((x, k) => x - (k === 0 ? far * p.s.radiusPc / p.pc : 0)) : [0, 0, 40], ahead: [1, 0, 0], half: 0.6 }));
    for (const [what, p, far] of [['beside one', wide[0], 4], ['nearer', wide[0], 2], ['beside another', wide[5], 3], ['far', wide[0], 1e5]]) {
      let built = 0; for (let k = 0; k < 4; k++) built += shells.encode(encoder(), thing(), tables, looks(p, far), 1e-3).built;
      await stage(`${what}: ${sc.shells.filter(x => x.slot).length} maps, ${built} built`, { least: Float32Array.of(shells.encode(encoder(), thing(), tables, looks(p, far), 1e-3).least) });
    }
    const found = all.map(pn.pnGalaxy), v = new pn.VtPn(device, new VtTiles(device)), nebulae = buffer('nebula tables', 700 + pn.PN_TABLE_ROWS);
    v.setScene(found, 700); v.thread = () => ({ postMessage() {} });
    const g = found[0], F = g.data.length / g.count, close = i => { const o = i * F, d = g.data[o + 3] / g.pc; return [[g.data[o] + 3 * d, g.data[o + 1], g.data[o + 2]], [0, 0, 20]]; };
    let globules = 0;
    while (globules < g.count && !pn.globuleRows(g.ids[globules], [3, 0, 0], 1e-3)) globules++;
    for (const [what, eyes, pix] of [['beside a nebula with globules', close(globules), 1e-3], ['beside another', close((globules + 1) % g.count), 1e-3], ['far', [[0, 0, 900], [0, 0, 900]], 1e-2]]) {
      const prims = v.choose(nebulae, eyes); v.maps(nebulae, eyes, pix);
      await stage(`${what}: asked for ${v.pending} maps`, { prims: Float32Array.from((prims ?? []).flat().flatMap(p => [...p.centre, ...p.params, ...p.lo, ...p.hi, 0])) });
      for (const [job, s] of [...v.waiting]) { v.waiting.delete(job); s.map = { n: s.n, m: s.m, rOutPc: 0.31, rmsPc: 0.12 }; v.link(nebulae, s); }
      v.maps(nebulae, eyes, pix);
      await stage(`${what}: maps there`, { globules: pn.globuleRows(g.ids[globules], [3, 0.2, 0.1], 1e-3) ?? new Float32Array(1) });
    }
  },

  /** Single stars of a view, bit for bit: light, spectrum and seed are what a star's system is made from. */
  async stars({ load, device, stage }) {
    const { generateProceduralSplats } = await load('photometric/procedural.ts'), { defaultSessionState } = await load('session/renderer-session.ts');
    const { StellarField } = await load('photometric/scene/stellar-footprint.ts'), { resolvedStarFracOf } = await load('photometric/scene/populations.ts');
    for (const name of ['spiral', 'barred']) {
      const { camera, params } = defaultSessionState(384, 320, name), data = generateProceduralSplats(params), reserved = resolvedStarFracOf(params, data.structureCtx);
      Object.assign(camera, { orbitDistance: 20912.27, panGal: [0.95, 0.42, 0], inclDeg: 22, azDeg: 18, paDeg: 0, sensorShortMm: 6.4, framingCrop: 1 });
      for (const focal of [1.3e4, 1.3e7, 1.3e9]) {
        camera.focalLength_mm = focal;
        const stars = device.createBuffer({ label: `stars, ${name}, ${focal}`, size: 65536 * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }), weights = new Float32Array(65536);
        const n = new StellarField().upload(device, stars, 0, weights, data, camera, reserved);
        await stage(`${name}, ${focal} mm: ${n} stars`, { weights });
      }
    }
  },
  /** The body trace: two suns over a world with ground, systems with rings, starspots and a living planet, a fed hole. */
  async body({ load, device, stage }) {
    const { BodyPass } = await load('photometric/body/pass.ts'), { twoSuns, systemFrames, fedHole } = await load('photometric/body/scene.ts'), { flightFrames, sceneFrame } = await load('photometric/scene/frames.ts');
    const { makeSystem } = await load('universe/systems/make.ts'), { placed, systemFrame } = await load('photometric/body/system.ts'), { defaultCamera } = await load('core/camera.ts'), { place } = await load('../tests/body/poses.ts');
    const { makePage } = await load('photometric/body/land/page.ts'), { useCore } = await load('photometric/body/hole/index.ts'), { readFileSync } = await import('node:fs');
    globalThis.Worker ??= class { postMessage() {} terminate() {} };
    const wasm = readFileSync(new URL('../../src/photometric/body/hole/hole-disc.wasm', import.meta.url)); useCore(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    const K = 10, bands = { channels: [[[.65, 1]], [[.55, .6], [.5, .4]], [[.45, 1]]], z: 0 }, unit = v => v.map(x => x / Math.hypot(...v));
    const { places } = await load('universe/systems/orbit.ts'), { outward } = await load('photometric/body/system.ts'), { world } = await load('photometric/body/land/relief.ts'), worlds = new Map();
    // The first system with such a body, as it is seen from beside that body: only there does a planet live.
    const time = 5n << 40n, beside = want => {
      for (let seed = 1; seed < 200; seed++) {
        const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), frame = systemFrame(s, sceneFrame(K), [1, 2, .1]), where = places(s, time), flip = outward(s);
        for (const b of s.bodies) { if (b.kind !== want.kind) continue; const p = flip(where.get(b.id)), scene = placed(s, frame, time, [p[0] + 4 * b.radius, p[1], p[2]]), ball = scene.spheres.find(x => x.id === b.id); if (ball && want.is(ball)) return [scene, ball]; }
      }
      throw Error(`no system with ${want.name}`);
    };
    const ringed = beside({ name: 'rings', kind: 'planet', is: x => x.ring }), sun = beside({ name: 'a star', kind: 'star', is: x => x.star }), alive = beside({ name: 'a living planet', kind: 'planet', is: x => x.planet && !x.planet.giant }), giant = beside({ name: 'a living giant', kind: 'planet', is: x => x.planet?.giant });
    const by = (scene, ball, radii, look) => Object.assign(defaultCamera(640, 400), { focalLength_mm: undefined }, place(scene, K, ball.position.map((x, i) => x + unit([.8, .5, .3])[i] * radii * ball.radiusM), look ?? unit([-.8, -.5, -.3]), [0, 0, 1], 40));
    const first = twoSuns(), hole = fedHole(), views = [
      ['two suns, far', first, by(first, first.spheres[2], 8)], ['two suns, near the ground', first, by(first, first.spheres[2], 1.02)], ['beside a sun', first, by(first, first.spheres[0], 3)],
      ['rings', ringed[0], by(...ringed, 5)], ['a star with spots', sun[0], by(...sun, 3)], ['a living planet', alive[0], by(...alive, 4)],
      ['a living giant', giant[0], by(...giant, 4)], ['a hole', hole, by(hole, hole.spheres[0], 40)]];
    for (const [what, scene, camera] of views) {
      const pass = new BodyPass(device), frames = flightFrames(K, systemFrames(scene));
      pass.makePage = job => { const k = JSON.stringify([job.land, job.radiusM]); if (!worlds.has(k)) worlds.set(k, world(job.land, job.radiusM)); return makePage(worlds.get(k), job.face, job.level, job.i, job.j); };
      pass.scene = scene; pass.size(640, 400);
      // More than once: shaders and tables come in the background, pages by and by.
      for (let k = 0; k < 6; k++) { pass.write(camera, frames, 1e-3, 1e-3, bands, k ? 1 / 60 : Infinity); await new Promise(r => setTimeout(r, k < 2 ? 1500 : 50)); }
      const f = pass.frame, life = pass.life?.store;
      if (life?.ball) life.write(scene, camera, frames, f, bands, true, { east: [1, 2, 3], north: [4, 5, 6], at: [7, 8], wind: [9, 10, 11, 12] });
      await stage(`${what}: ${pass.drawn.map(l => l.part.id).join(', ') || 'no parts'}, ${pass.land.made?.pages ?? 0} pages`, { balls: f.balls, sources: f.sources, pairs: f.pairs, cover: f.cover });
    }
  },
};
