/** Makes a scene of the brick tree: gas maps, tables, prims, tree, pool and the stars' light on the dust. */
import { cloudThreads, groupsPlaced, isAccepted } from '../../makers/galaxy/generator';
import { VT_FILL_COMP_FLOATS, vtFillComp, vtFillData, vtFillRows, vtGasBlock, vtSolarLayer, vtSystemComps, vtSystemRows } from './fill-tables';
import { VtGasMaps } from './gas';
import { vtRootLevel } from '../../universe/lattice';
import { VtPartRows, VtSysRows, VtPrimKind } from './layout';
import { eyeRow, gasRow, HII_ROW, SHELL_ROW, systemRow } from './table-rows';
import type { VtStore } from './store';
import { cavityPrim, cloudPrims, type VtPrimSource } from './prims';
import type { V3, VtContent } from './residency';
import { AT, HALO_R, discThick, gasContent, haloHeight, sceneContent } from './content';
import { localCavity } from '../../makers/galaxy/subsystems/local-ism';
import { SUN_POSITION } from '../../makers/galaxy/milky-way';
import { carriedContent, carriedKey, CarriedBricks, hangBricks } from './carried-gpu';
import { placedFrame } from './origin';
import { sceneFrame } from '../../universe/scene-frames';
import { carriedReach, discReach, partRegions, pointReach, reachOf, together } from './box';
import { clusterPrims, placeCluster } from './cluster';
import { Starlight, type StarlightRegion, mappedStars, starlightBudget } from './starlight';
import { breath, inSlices } from '../../makers/galaxy/slices';
import { hiiSceneSteps } from '../../kinds/nebula/hii-gpu';
import { pnGalaxy } from '../../kinds/nebula/pn-gpu';
import { PN_FLOATS } from '../../makers/galaxy/physics/planetary/population';
import { shellScene } from '../../kinds/remnant/maps.gpu';
import { reviveGas } from './revive';
import { contentKeySteps } from './galaxy-key';
import type { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/gas-field';
import { GAS_MAP_R } from '../../makers/galaxy/physics/dust/gas-maps';
import { type VtBuilt, type VtRooted, type VtScene, type VtSceneInput, MAX_SYSTEMS, VT_CONTENT_CAP } from './scene';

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
  const found = inp.galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS);
  // Gas-free galaxies (no equilibrium gas profiles) have no dust source in the tree.
  if (!found.length) return null;
  // All that a galaxy's bricks, gas and maps are made from. Gas that a run carries has bricks of its own, made for each scene.
  const { alfvenMach, drivingB, localIsm, localBubble, softHaloEdge } = inp.ism, keys: string[] = [];
  for (const g of found) keys.push(g.carried ? '' : await inSlices(contentKeySteps(g.ctx, { alfvenMach, drivingB, localIsm, localBubble, softHaloEdge },
    [3, 24, 25, 26, 27, 39].map(i => inp.vol[i] ?? 0), g.place.scale, inp.kpcPerUnit)));
  if (late()) return null;
  const gasMapPx = inp.gasMapPx ?? GAS_MAP_R;
  const stays = staying(keys, shown?.gas.maps.width === gasMapPx ? shown.keys : []);
  const gals = found.map(g => ({ ...g, ctx: reviveGas(g.ctx) }));
  await breath();
  const gas = await VtGasMaps.build(dev, gals.flatMap((g, layer) => {
    if (stays[layer] !== undefined) return [];
    const inputs = inp.catalogue?.gasLayers?.[layer];
    return [{ gas: g.ctx.gas!, ctx: g.ctx, layer, inputs: inputs?.prep.rows.length === gasMapPx ? inputs : undefined }];
  }), gasMapPx, true,
    shown ? { maps: shown.gas, layers: stays.flatMap((from, to) => from === undefined ? [] : [{ from, to }]) } : undefined);

  const vol = inp.vol, k = inp.kpcPerUnit;
  // The halo ellipsoid of a galaxy, about its own centre.
  const haloZ = haloHeight(vol[39] ?? 0), haloC: V3 = [0, 0, 0];
  const comps = new Float32Array(VT_FILL_COMP_FLOATS * gals.length);
  const parts: { content: VtContent; R: number[]; s: number; c: V3 }[] = [];
  gals.forEach((g, i) => {
    const c = g.place;
    vtFillComp(comps, i, { rotation: c.rotation, scale: c.scale, centre: c.centre, layer: i, primary: i === 0 });
    const rMax = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
    const content = gasContent(gas.layers[i]!.params, rMax, (r0, r1) => gas.midplaneRange(i, r0, r1));
    parts.push({ R: c.rotation, s: c.scale, c: c.centre, content });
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
  const identity = [1,0,0,0,1,0,0,0,1];
  const fills = gals.map(({ctx,place}, i) => {
    const {rotation:R, scale, centre} = place;
    const rotate = (v: number[]) => [0,1,2].map(j =>
      R[3*j]! * v[0]! + R[3*j+1]! * v[1]! + R[3*j+2]! * v[2]!) as V3;
    const transform = (v:V3) => rotate(v.map((x,j)=>(x-centre[j]!)/scale));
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
    const glows = clusters.filter(q => Math.min(gals.length - 1, q.params![2]!) === i).map(q => placeCluster(q, place));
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
    const comp = new Float32Array(VT_FILL_COMP_FLOATS);
    vtFillComp(comp,0,{rotation:identity, scale:1, centre:[0,0,0], layer:i, primary:true});
    const sysRows = vtSystemRows({ctx,ism:inp.ism,lutReady:true,gasParams:layer.params,localPerWorld:1/scale,
      rootLevel,maxLevel,halo:{z:haloC[2],height:.78,r:HALO_R,zExt:inp.ism.softHaloEdge===false?-haloZ:haloZ}});
    if (own) comp[VtPartRows.float('geom', 'amplitude')] = own.left;
    if (ctx.gasFree) comp[VtPartRows.float('geom', 'amplitude')] = 0;
    vtSystemComps(sysRows,comp,gasRow);
    const lit=hii.light[i]!;
    VtSysRows.writeSome({ hii: { near: lit.near, reach: lit.reach/(1000*ctx.gas!.kpcPerUnit), light: lit.light }, afar: { back: layer.lent, gone: 0 } }, sysRows);
    tables.set(sysRows,4*tableRow);
    tables.set(vtGasBlock(layer.params,layer.hydrogen),4*gasRow(i));
    const desc = {rotation:R,scale,translation:transform([0,0,0]),aabbLo:[-radius,-radius,-height] as V3,
      aabbHi:[radius,radius,height] as V3,rootLevel,maxLevel,kpcPerUnit:k,tableRow,eyeRow:eyeRow(i),...own && {key:carriedKey(own)}};
    systems.push({ desc, hang: (tree, system) => { if (own) hangBricks(tree, system, own, carried!.first[i]!, {c:haloC,r:HALO_R,z:haloZ}); partRegions(tree, system, content[i]!, glows); } });
    if (own) { content.push(carriedContent(own, {c:haloC,r:HALO_R,z:haloZ})); }
    else content.push(ctx.gasFree ? sceneContent([],null,-1) : sceneContent([{content:parts[i]!.content,R:identity,c:[0,0,0],s:1}],{c:haloC,r:HALO_R,z:haloZ},VT_CONTENT_CAP));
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
    regions.push({ row: q.params![1]!, system, centre: q.centre, sigma: q.rows!.reduce((t, r) => t * Math.hypot(...r), 1) ** (-1 / 3) });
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
