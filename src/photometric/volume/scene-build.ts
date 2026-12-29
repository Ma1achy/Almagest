/** Makes a scene of the brick tree: gas maps, tables, prims, tree, pool and the stars' light on the dust. */
import { cloudThreads, groupsPlaced, isAccepted } from '../generator';
import { vtGalaxyComp, vtFillData, vtFillRows, vtGasBlock, vtSolarLayer, vtSystemComps, vtSystemRows } from './fill-tables';
import { VtGasMaps } from './gas';
import { vtRootLevel } from './lattice';
import { VtSysRows, VtPrimKind } from './layout';
import { eyeRow, gasRow, HII_ROW, SHELL_ROW, systemRow } from './table-rows';
import type { VtStore } from './store';
import { cavityPrim, cloudPrims, type VtPrimSource } from './prims';
import { discContent, type V3, type VtContent } from './residency';
import { GasParams } from '../physics/dust/gas-rows';
import { localCavity } from '../subsystems/local-ism';
import { SUN_POSITION } from '../milky-way';
import { carriedContent, carriedKey, CarriedBricks, hangBricks, inHalo, type HaloBound } from './carried-gpu';
import { carriedAt } from './sample-carried';
import { vtPose } from './placement';
import { placedFrame } from './origin';
import { sceneFrame } from '../scene/frames';
import { carriedReach, discReach, partRegions, pointReach, reachOf, together } from './box';
import { clusterPrims, placedClusters } from './cluster';
import { Starlight, type StarlightRegion, mappedStars, starlightBudget } from './starlight';
import { breath, inSlices } from '../slices';
import { hiiSceneSteps } from './hii-gpu';
import { pnGalaxy } from './pn-gpu';
import { PN_FLOATS } from '../physics/planetary/population';
import { shellScene } from './remnant-gpu';
import { reviveGas } from './revive';
import { contentKeySteps } from './galaxy-key';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import { type VtBuilt, type VtRooted, type VtScene, type VtSceneInput, MAX_SYSTEMS, VT_CONTENT_CAP, vtGalaxies, vtGasComponent } from './scene';

/** Where the numbers of a galaxy's gas parameters stand; warm: rms height of warm HI in the first radial row. */
const AT = { rMin: GasParams.float('geom', 'rMin'), lnSpan: GasParams.float('geom', 'lnSpan'), lifted: GasParams.float('misc', 'lifted'), warm: GasParams.float('profile') + 2,
  count: GasParams.float('clouds', 'count'), near: GasParams.float('clouds', 'near') } as const;

/** Radius of a galaxy's halo of dust, scene units. */
const HALO_R = 5;
/** Height over its middle to which a layer of gas is followed, from the scale height of its lifted part. */
const discThick = (lifted: number) => Math.max(8 * lifted, 0.05);

function sceneContent(disc: VtContent | null, halo: HaloBound): VtContent {
  return {
    holds: (lo, e) => !!disc && (inHalo(halo, lo, e) || disc.holds(lo, e)),
    level: (lo, e) => disc?.holds(lo, e) ? Math.min(VT_CONTENT_CAP, disc.level(lo, e)) : -64,
    full: () => false,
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

/** For each galaxy, the number of the same one in the scene before. Of several alike each stands for one: that of its own number first. */
export function staying(keys: readonly string[], before: readonly string[]): (number | undefined)[] {
  const out = keys.map((k, i) => k && before[i] === k ? i : undefined), taken = new Set<number | undefined>(out);
  return out.map((n, i) => {
    if (n !== undefined || !keys[i]) return n;
    const at = before.findIndex((k, j) => k === keys[i] && !taken.has(j));
    if (at < 0) return undefined;
    taken.add(at);
    return at;
  });
}

/**
 * Builds a scene from its galaxies; nothing of it is seen, and no shared buffer written, before the host shows it. Null: no galaxy has gas, or another
 * scene was asked for meanwhile (`late`). `alone`: no scene is shown yet, so the light may take the whole chip. `write`: puts its rows into the shared buffers.
 * `shown`: the scene on the screen, whose galaxies stay if they are in this one too (null: make all anew).
 */
export async function buildScene(dev: GPUDevice, store: VtStore, starlight: Starlight, inp: VtSceneInput, late: () => boolean, alone: () => boolean, write: (scene: VtScene) => void, shown: VtScene | null = null): Promise<VtBuilt | null> {
  const found = vtGalaxies(inp);
  // Gas-free galaxies (no equilibrium gas profiles) have no dust source in the tree.
  if (!found.length) return null;
  // All that a galaxy's bricks, gas and maps are made from. Gas that a run carries has bricks of its own, made for each scene.
  const { alfvenMach, drivingB, localIsm, localBubble, softHaloEdge } = inp.ism, keys: string[] = [];
  for (const g of found) keys.push(g.carried ? '' : await inSlices(contentKeySteps(g.ctx, { alfvenMach, drivingB, localIsm, localBubble, softHaloEdge },
    [3, 24, 25, 26, 27, 39].map(i => inp.vol[i] ?? 0), g.place.scale, inp.kpcPerUnit)));
  if (late()) return null;
  const stays = staying(keys, shown?.keys ?? []);
  const gals = found.map(g => ({ ...g, ctx: reviveGas(g.ctx) }));
  await breath();
  const gas = await VtGasMaps.build(dev, gals.flatMap((g, layer) => stays[layer] === undefined ? [vtGasComponent(g, layer)] : []), 512, true,
    shown ? { maps: shown.gas, layers: stays.flatMap((from, to) => from === undefined ? [] : [{ from, to }]) } : undefined);

  const vol = inp.vol, k = inp.kpcPerUnit;
  const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  // The halo ellipsoid of a galaxy, about its own centre.
  const haloZ = 1.15 + 1.10 * ss((vol[39] ?? 0) / .04), haloC: V3 = [0, 0, 0];
  const discs = gals.map((g, i) => {
    if (g.carried || g.ctx.gasFree) return null;
    const P = gas.layers[i]!.params, rMax = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
    const rowAt = (r: number) => {
      const u = Math.log(Math.max(r, 1e-9) / P[AT.rMin]!) / P[AT.lnSpan]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
      const j = Math.min(Math.floor(x), 62), f = x - j;
      return P[AT.warm + 8 * j]! + f * (P[AT.warm + 8 * (j + 1)]! - P[AT.warm + 8 * j]!);
    };
    return discContent({
      rMin: P[AT.rMin]!, lnSpan: P[AT.lnSpan]!, nR: 512, nPhi: 512, rMax, heights: r => ({ warm: rowAt(r), lifted: P[AT.lifted]! }),
      haloZ: discThick(P[AT.lifted]!), haloR: 0, midplane: (r0, r1) => gas.midplaneRange(i, r0, r1), coarse: -64 });
  });
  const systems: VtRooted[] = [], maxLevel = 10;
  const carried = CarriedBricks.of(gals.map(g => g.carried));
  // Over a second of work for a large spiral: in slices.
  const hii = await inSlices(hiiSceneSteps(gals.map((g, i) => ({ ctx: g.ctx, kept: gas.layers[i]!.kept })), HII_ROW));
  await breath();
  const shells = shellScene(gals.map(g => g.ctx), SHELL_ROW, inp.shells);
  const pn = gals.map(g => pnGalaxy(g.ctx));
  await breath();
  const tables = new Float32Array(4 * SHELL_ROW + shells.rows.length);
  tables.set(shells.rows, 4 * SHELL_ROW);
  tables.set(hii.rows, 4 * HII_ROW);
  const prims: VtPrimSource[][] = [];
  const content: VtContent[] = [];
  const clusters = inp.catalogue ? clusterPrims(inp.catalogue.splats, inp.catalogue.count) : [];
  const fills = gals.map(({ctx,place}, i) => {
    const { scale } = place;
    const own = gals[i]!.carried;
    const tableRow = systemRow(i);
    const layer = gas.layers[i]!;
    const list:VtPrimSource[]=[];
    const solar = vtSolarLayer(ctx);
    // The Sun's cavity and the named clouds, whose gas the maps leave out. Not in torn gas, which is no longer where they stand.
    if (solar && !own) {
      const cav=cavityPrim(localCavity(k,inp.ism.localIsm??0,inp.ism.localBubble),solar);
      if(cav)list.push(cav);
      list.push(...cloudPrims(layer.clouds,layer.params[AT.count]!,cav?[...SUN_POSITION] as V3:null,layer.params[AT.near]!,isAccepted(ctx.params),Number(cloudThreads(ctx.params))));
    }
    const glows = placedClusters(clusters, place, i, gals.length);
    list.push(...glows);
    list.push(...hii.prims[i]!);
    list.push(...shells.prims.filter(q => q.params![3] === i));
    prims.push(list);
    // The box a ray is followed through holds all that is marched: the halo, the layer with its warp or the gas carried out of it, every prim.
    const rMax = ctx.gas!.tables.maxR / ctx.gas!.tables.kpcPerUnit, dying = pn[i];
    const { across: radius, up: height } = together([{ across: Math.max(HALO_R, rMax), up: haloZ }, reachOf(list),
      ...own ? [carriedReach(own)] : ctx.gasFree ? [] : [discReach(rMax, gas.midplaneRange(i, 0, rMax), discThick(layer.params[AT.lifted]!))],
      ...dying ? [pointReach(dying.data, dying.count, PN_FLOATS, 0)] : []]);
    const rootLevel = vtRootLevel(radius, height);
    const comp = vtGalaxyComp(gals[i]!, i);
    const sysRows = vtSystemRows({ctx,ism:inp.ism,lutReady:true,gasParams:layer.params,localPerWorld:1/scale,
      rootLevel,maxLevel,halo:{z:haloC[2],height:.78,r:HALO_R,zExt:inp.ism.softHaloEdge===false?-haloZ:haloZ}});
    vtSystemComps(sysRows,comp,gasRow);
    const lit=hii.light[i]!;
    VtSysRows.writeSome({ hii: { near: lit.near, reach: lit.reach/(1000*ctx.gas!.kpcPerUnit), light: lit.light }, afar: { back: layer.lent, gone: 0 } }, sysRows);
    tables.set(sysRows,4*tableRow);
    tables.set(vtGasBlock(layer.params,layer.hydrogen),4*gasRow(i));
    const desc = {...vtPose(place),aabbLo:[-radius,-radius,-height] as V3,
      aabbHi:[radius,radius,height] as V3,rootLevel,maxLevel,kpcPerUnit:k,tableRow,eyeRow:eyeRow(i),...own && {key:carriedKey(own)}};
    const halo = { c: haloC, r: HALO_R, z: haloZ };
    systems.push({ desc, hang: (tree, system) => {
      if (own) hangBricks(tree, system, own, carried!.first[i]!, halo);
      partRegions(tree, system, content[i]!, glows);
    } });
    content.push(own ? carriedContent(own, halo) : sceneContent(discs[i] ?? null, halo));
    const rows=vtFillRows({ctx,ism:inp.ism,halo:{strength:vol[3]??0,centre:haloC,agn:vol[39]??0,
      cone:[vol[24]??0,vol[25]??0,vol[26]??1,vol[27]??1],bound:HALO_R},wisp:{frequency:.34,on:true}});
    return {rows,comps:comp};
  });
  const fillData = vtFillData(fills,gals.map((_,i)=>gas.layers[i]!.params),MAX_SYSTEMS);
  await store.ready;
  // The stars' light through the mean dust, before the scene is shown.
  const regions: StarlightRegion[] = [], lit: VtPrimSource[] = [];
  prims.forEach((list, system) => { for (const q of list) if (q.kind === VtPrimKind.CLUSTER) {
    lit.push(q);
    const field = gals[system]!.carried;
    const centre = (field && carriedAt(field, q.centre)?.at) ?? q.centre;
    regions.push({ row: q.params![1]!, system, centre, sigma: q.rows!.reduce((t, r) => t * Math.hypot(...r), 1) ** (-1 / 3) });
  } });
  const budget = starlightBudget(inp.catalogue?.splats ?? new Float32Array(0), inp.catalogue?.count ?? 0, gals.length, gals.map(g => mappedStars(g.ctx)), gals.map(g => isAccepted(g.ctx.params) ? { ...g.place, placed: groupsPlaced(g.ctx.params) } : null));
  const light = await starlight.fill(gals, inp.catalogue, gas, budget, regions, late, alone());
  if (!light) { gas.destroy(); return null; }
  // The march's region_glow reads the dust and the heating light from the prim.
  light.glow.forEach((g, i) => { lit[i]!.params!.splice(2, 2, g.kappa, g.heat); lit[i]!.params2 = [regions[i]!.system, g.reach2, 0, 0]; });
  const frame = sceneFrame(k);
  const places = gals.map(g => g.place);
  const scene: VtBuilt = { key: inp.key, keys, from: shown, stays, records: inp.catalogue?.splats, ctxs: gals.map(g => g.ctx), frame, places, tables, hii, frames: places.map((p, i) => placedFrame(frame, p, `scene/${i}`)), systems, gas, content, prims, fixed: prims, fillData, kpcPerUnit: k, light,
    gasMass: gals.map(g => gasMass(g.ctx.gas!)), bandsKey: '', tableKey: '', primsAt: -1, maxLevel, commit: () => write(scene as VtScene), shared: { shells, pn }, carried };
  return scene;
}
