/** Makes a scene of the brick tree: gas maps, tables, prims, tree, pool and the stars' light on the dust. */
import { VT_FILL_COMP_FLOATS, vtFillComp, vtFillData, vtFillRows, vtGasBlock, vtSolarLayer, vtSystemComps, vtSystemRows } from './fill-tables';
import { VtFill } from './fill';
import { VtGasMaps } from './gas';
import { vtRootLevel } from './lattice';
import { VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_EYE_ROWS, VT_SYSTEM_ROWS, VtPartRows, VtSysRows, VtPrimKind } from './layout';
import { VtPool } from './pool';
import { cavityPrim, cloudPrims, type VtPrimSource } from './prims';
import { VtResidency, discContent, type V3, type VtContent } from './residency';
import { VtTree } from './tree';
import { GasParams } from '../physics/dust/gas-rows';
import { localCavity } from '../subsystems/local-ism';
import { SUN_POSITION } from '../milky-way';
import { carriedContent, carriedKey, CarriedBricks, hangBricks } from './carried-gpu';
import { placedFrame } from './origin';
import { sceneFrame } from '../scene/frames';
import { clusterPrims, placeCluster } from './cluster';
import { Starlight, type StarlightRegion, mappedStars, starlightBudget } from './starlight';
import { breath, inSlices } from '../slices';
import { hiiSceneSteps, HII_TABLE_ROWS } from './hii-gpu';
import { pnGalaxy } from './pn-gpu';
import { shellScene } from './remnant-gpu';
import { reviveGas } from './revive';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import { type VtScene, type VtSceneInput, MAX_SYSTEMS, VT_CONTENT_CAP, VT_BUDGET } from './scene';

/** Where the numbers of a galaxy's gas parameters stand; warm: rms height of warm HI in the first radial row. */
const AT = { rMin: GasParams.float('geom', 'rMin'), lnSpan: GasParams.float('geom', 'lnSpan'), lifted: GasParams.float('misc', 'lifted'), warm: GasParams.float('profile') + 2,
  count: GasParams.float('clouds', 'count'), near: GasParams.float('clouds', 'near') } as const;

/** Union of the components' disc content in the system (world) frame, plus the halo ellipsoid. */
function sceneContent(parts: { content: VtContent; R: number[]; s: number; c: V3 }[], halo: { c: V3; r: number; z: number } | null, cap: number): VtContent {
  const toCanon = (p: (typeof parts)[number], lo: V3, e: number): { lo: V3; e: number } => {
    const h = e / 2, mid = [lo[0] + h, lo[1] + h, lo[2] + h];
    const q = [0, 1, 2].map(r => (p.R[3 * r]! * (mid[0]! - p.c[0]) + p.R[3 * r + 1]! * (mid[1]! - p.c[1]) + p.R[3 * r + 2]! * (mid[2]! - p.c[2])) / p.s);
    const ext = [0, 1, 2].map(r => (Math.abs(p.R[3 * r]!) + Math.abs(p.R[3 * r + 1]!) + Math.abs(p.R[3 * r + 2]!)) * h / p.s);
    const m = Math.max(...ext);
    return { lo: [q[0]! - m, q[1]! - m, q[2]! - m], e: 2 * m };
  };
  const inHalo = (lo: V3, e: number) => {
    if (!halo) return false;
    const d = [0, 1, 2].map(k => Math.max(lo[k]! - halo.c[k]!, 0, halo.c[k]! - lo[k]! - e));
    return (d[0]! * d[0]! + d[1]! * d[1]!) / (halo.r * halo.r) + d[2]! * d[2]! / (halo.z * halo.z) < 1;
  };
  return {
    holds: (lo, e) => inHalo(lo, e) || parts.some(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e); }),
    level: (lo, e) => Math.min(cap, Math.max(-64, ...parts.map(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e) ? p.content.level(b.lo, b.e) : -64; }))),
    full: () => parts.length > 1,
  };
}

/** Gas in the disc, Msun: its profiles over the plane. */
function gasMass(gas: AnalyticDiscGas): number {
  const { profiles, maxR } = gas.tables, n = 256;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const r = maxR * (i + .5) / n;
    m += (profiles.sigmaHI(r) + profiles.sigmaH2(r)) * r;
  }
  return m * 2 * Math.PI * 1e6 * maxR / n;
}

/**
 * Builds a scene from its galaxies; nothing of it is seen, and no shared buffer written, before the host shows it. Null: no galaxy has gas, or another
 * scene was asked for meanwhile (`late`). `alone`: no scene is shown yet, so the light may take the whole chip. `write`: puts its rows into the shared buffers.
 */
export async function buildScene(dev: GPUDevice, starlight: Starlight, inp: VtSceneInput, late: () => boolean, alone: () => boolean, write: (scene: VtScene) => void): Promise<VtScene | null> {
  const Q = dev.queue;
  const found = inp.galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS);
  // Gas-free galaxies (no equilibrium gas profiles) have no dust source in the tree.
  if (!found.length) return null;
  const gals = found.map(g => ({ ...g, ctx: reviveGas(g.ctx) }));
  await breath();
  const gas = await VtGasMaps.build(dev, gals.map(g => ({ gas: g.ctx.gas!, ctx: g.ctx })), 512);

  const vol = inp.vol, k = inp.kpcPerUnit;
  const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  // The halo ellipsoid (dust-volume-common halo_extent), centred on u_vol ambient_cfg.
  const haloR = Math.max(vol[35] ?? 0, 4.8), haloZ = 1.15 + 1.10 * ss((vol[39] ?? 0) / .04);
  const haloC: V3 = [vol[36] ?? 0, vol[37] ?? 0, vol[38] ?? 0];
  const comps = new Float32Array(VT_FILL_COMP_FLOATS * gals.length);
  const parts: { content: VtContent; R: number[]; s: number; c: V3 }[] = [];
  let half = 0;
  gals.forEach((g, i) => {
    const c = g.place;
    vtFillComp(comps, i, { rotation: c.rotation, scale: c.scale, centre: c.centre, layer: i, primary: i === 0 });
    const P = gas.layers[i]!.params, rMax = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
    const rowAt = (r: number) => {
      const u = Math.log(Math.max(r, 1e-9) / P[AT.rMin]!) / P[AT.lnSpan]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
      const j = Math.min(Math.floor(x), 62), f = x - j;
      return P[AT.warm + 8 * j]! + f * (P[AT.warm + 8 * (j + 1)]! - P[AT.warm + 8 * j]!);
    };
    parts.push({ R: c.rotation, s: c.scale, c: c.centre, content: discContent({
      rMin: P[AT.rMin]!, lnSpan: P[AT.lnSpan]!, nR: 512, nPhi: 512, rMax, heights: r => ({ warm: rowAt(r), lifted: P[AT.lifted]! }),
      haloZ: Math.max(8 * P[AT.lifted]!, 0.05), haloR: 0, midplane: (r0, r1) => gas.midplaneRange(i, r0, r1), coarse: -64 }) });
    half = Math.max(half, Math.hypot(c.centre[0], c.centre[1]) + rMax * c.scale);
  });
  half = Math.max(half, haloR + Math.hypot(haloC[0], haloC[1]));
  const zHalf = Math.max(haloZ + Math.abs(haloC[2]), ...parts.map(p => Math.abs(p.c[2]) + 0.6 * p.s));
  const tree = new VtTree(), maxLevel = 10;
  const carried = CarriedBricks.of(gals.map(g => g.carried));
  const eyeRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS * gals.length;
  const gasRow = eyeRow + VT_EYE_ROWS * gals.length;
  const hiiRow = gasRow + VT_GAS_BLOCK_ROWS * gals.length;
  // Over a second of work for a large spiral: in slices.
  const hii = await inSlices(hiiSceneSteps(gals.map((g, i) => ({ ctx: g.ctx, kept: gas.layers[i]!.kept })), hiiRow));
  await breath();
  const shellRow = hiiRow + HII_TABLE_ROWS, shells = shellScene(gals.map(g => g.ctx), shellRow), pnRow = shellRow + shells.rows.length / 4;
  const pn = gals.map(g => pnGalaxy(g.ctx));
  await breath();
  const tables = new Float32Array(4 * pnRow);
  tables.set(shells.rows, 4 * shellRow);
  tables.set(hii.rows, 4 * hiiRow);
  const prims: VtPrimSource[][] = [];
  const content: VtContent[] = [];
  const clusters = inp.catalogue ? clusterPrims(inp.catalogue.splats, inp.catalogue.count) : [];
  const identity = [1,0,0,0,1,0,0,0,1];
  const fills = gals.map(({ctx,place}, i) => {
    const {rotation:R, scale, centre} = place;
    const rotate = (v: number[]) => [0,1,2].map(j =>
      R[3*j]! * v[0]! + R[3*j+1]! * v[1]! + R[3*j+2]! * v[2]!) as V3;
    const transform = (v:V3) => rotate(v.map((x,j)=>(x-centre[j]!)/scale));
    const single = gals.length === 1;
    const own = gals[i]!.carried;
    const radius = Math.max(single ? half : Math.max(4.8,ctx.gas!.tables.maxR / ctx.gas!.tables.kpcPerUnit), ...own ? [...own.lo, ...own.hi].map(Math.abs) : []);
    const height = own ? Math.max(single ? zHalf : 2.25, Math.abs(own.lo[2]), Math.abs(own.hi[2])) : single ? zHalf : 2.25;
    const hc: V3 = single ? haloC : [0,0,0];
    const hr = single ? haloR : 4.8;
    const rootLevel = vtRootLevel(radius);
    const tableRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS*i;
    const layer = gas.layers[i]!;
    const comp = new Float32Array(VT_FILL_COMP_FLOATS);
    vtFillComp(comp,0,{rotation:identity, scale:1, centre:[0,0,0], layer:i, primary:true});
    const sysRows = vtSystemRows({ctx,ism:inp.ism,lutReady:true,gasParams:layer.params,localPerWorld:1/scale,
      rootLevel,maxLevel,halo:{z:hc[2],height:.78,r:hr,zExt:inp.ism.softHaloEdge===false?-haloZ:haloZ}});
    if (own) comp[VtPartRows.float('geom', 'amplitude')] = own.left;
    if (ctx.gasFree) comp[VtPartRows.float('geom', 'amplitude')] = 0;
    vtSystemComps(sysRows,comp,l=>gasRow+VT_GAS_BLOCK_ROWS*l);
    const lit=hii.light[i]!;
    VtSysRows.writeSome({ hii: { near: lit.near, reach: lit.reach/(1000*ctx.gas!.kpcPerUnit), light: lit.light } }, sysRows);
    tables.set(sysRows,4*tableRow);
    tables.set(vtGasBlock(layer.params,layer.hydrogen),4*(gasRow+VT_GAS_BLOCK_ROWS*i));
    tree.addSystem({rotation:R,scale,translation:transform([0,0,0]),aabbLo:[-radius,-radius,-height],
      aabbHi:[radius,radius,height],rootLevel,maxLevel,kpcPerUnit:k,tableRow,eyeRow:eyeRow+i*VT_EYE_ROWS,...own && {key:carriedKey(i,own)}});
    if (own) { hangBricks(tree, i, own, carried!.first[i]!, {c:hc,r:hr,z:haloZ}); content.push(carriedContent(own, {c:hc,r:hr,z:haloZ})); }
    else content.push(ctx.gasFree ? sceneContent([],null,-1) : sceneContent([{content:parts[i]!.content,R:identity,c:[0,0,0],s:1}],{c:hc,r:hr,z:haloZ},single?VT_CONTENT_CAP:-1));
    const list:VtPrimSource[]=[];
    const solar = vtSolarLayer(ctx);
    if (solar && single) {
      const cav=cavityPrim(localCavity(k,inp.ism.localIsm??0,inp.ism.localBubble),solar);
      if(cav)list.push(cav);
      list.push(...cloudPrims(layer.clouds,layer.params[AT.count]!,cav?[...SUN_POSITION] as V3:null,layer.params[AT.near]!));
    }
    for(const q of clusters){
      if(Math.min(gals.length-1,q.params![2]!)===i)list.push(placeCluster(q,place));
    }
    list.push(...hii.prims[i]!);
    list.push(...shells.prims.filter(q => q.params![3] === i));
    prims.push(list);
    const rows=vtFillRows({ctx,ism:inp.ism,halo:{strength:vol[3]??0,centre:hc,agn:vol[39]??0,
      cone:[vol[24]??0,vol[25]??0,vol[26]??1,vol[27]??1],bound:hr},wisp:{frequency:.34,on:true}});
    return {rows,comps:comp};
  });
  const packed = vtFillData(fills,gals.map((_,i)=>gas.layers[i]!.params));
  const fillData = dev.createBuffer({label:'vt fill data',size:packed.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  Q.writeBuffer(fillData,0,packed as Float32Array<ArrayBuffer>);
  const pool = new VtPool(dev, VT_BUDGET);
  const res = new VtResidency(tree, pool, maxLevel);
  const fill = new VtFill(dev, pool);
  await fill.ready;
  // The stars' light through the mean dust, before the scene is shown.
  const regions: StarlightRegion[] = [], lit: VtPrimSource[] = [];
  prims.forEach((list, system) => { for (const q of list) if (q.kind === VtPrimKind.CLUSTER) {
    lit.push(q);
    regions.push({ row: q.params![1]!, system, centre: q.centre, sigma: q.rows!.reduce((t, r) => t * Math.hypot(...r), 1) ** (-1 / 3) });
  } });
  const budget = starlightBudget(inp.catalogue?.splats ?? new Float32Array(0), inp.catalogue?.count ?? 0, gals.length, gals.map(g => mappedStars(g.ctx)));
  const light = await starlight.fill(gals, inp.catalogue, gas, budget, regions, late, alone());
  if (!light) { pool.destroy(); fill.destroy(); gas.destroy(); fillData.destroy(); return null; }
  // The march's region_glow reads the dust and the heating light from the prim.
  light.glow.forEach((g, i) => { lit[i]!.params!.splice(2, 2, g.kappa, g.heat); lit[i]!.params2 = [regions[i]!.system, g.reach2, 0, 0]; });
  const frame = sceneFrame(k);
  const places = gals.map(g => g.place);
  const scene: VtScene = { key: inp.key, records: inp.catalogue?.splats, frame, places, tables, hii, frames: places.map((p, i) => placedFrame(frame, p, `scene/${i}`)), tree, pool, res, fill, gas, content, prims, fixed: prims, fillData, kpcPerUnit: k, light,
    gasMass: gals.map(g => gasMass(g.ctx.gas!)), eyeRow, bandsKey: '', tableKey: '', primsAt: -1, maxLevel, commit: () => write(scene), shared: { shells, pn, pnRow }, carried };
  return scene;
}
