def ed(p,rs):
    t=open(p).read()
    for a,c in rs:
        assert t.count(a)==1,(p,a,t.count(a)); t=t.replace(a,c)
    return p,t
W=[]
p='src/makers/galaxy/scene/hii-clusters.ts'
q,t=ed(p,[
("import { random } from","import { gather, gathered, gatherPoint, type Gather } from '../physics/gas/gather';\nimport { random } from"),
("export interface HiiCluster extends Cluster {","export interface HiiCluster extends Cluster {\n  /** Its complex's cloud, gathered from the disc's gas (gather.ts): on the widest region, which draws it. */\n  gather?: Gather;\n  /** Every such cloud its gas may come from, in the order of the list. */\n  gathers?: Gather[];"),
("/** Clusters bright enough for a nebula of their own. */\nexport function hiiClusters(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[]): HiiPopulation {",
"""const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Clouds gather while their stars assemble and are gone when the last regions are [A: the end over 9 to 12 Myr]. */
const cloudThere = (ageMyr: number) => smooth(0, T_ASSEMBLE, ageMyr) * (1 - smooth(9, 12, ageMyr));
/**
 * Clusters bright enough for a nebula of their own. fromDisc: their clouds are drawn from the disc's own gas; false: smooth
 * birth clouds on top of it, debited from the disc's ring.
 */
export function hiiClusters(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], fromDisc = true): HiiPopulation {
  const layers = discLayers(gas, dust.plane), field = sceneField(dust), pcs = 1000 * gas.kpcPerUnit;
  const scene = (p: readonly number[], width: number) => layers.mean(p) * field(p as V3, width), out = new Float64Array(5);"""),
("    const here: HiiCluster[] = [];","""    const cloud = fromDisc && clusterQ(clusterMass(d.birthMsun, 0), 1) >= HII_MIN_Q ? gather(site, d.birthMsun / CLOUD_EFFICIENCY, layers.pressure(site), pcs, scene) : undefined;
    if (cloud) cloud.pull *= cloudThere(d.ageMyr);
    // Clusters form where the gathered gas is dense: both parts of its density decide between the places tried.
    const dense = cloud && ((p: V3, width: number) => {
      out[3] = out[4] = 1;
      gatherPoint(cloud, [p[0], p[1], p[2] + dust.plane(p[0], p[1])], pcs, out);
      return out[3]! * field([out[0]!, out[1]!, out[2]!], width * out[4]!);
    });
    const here: HiiCluster[] = [];"""),
("[{ n: 24, scatter: k ? COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }]);","[{ n: 24, scatter: k ? cloud ? cloud.radius / Math.sqrt(3) : COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }], dense);"),
("      const cloud = m / CLUMP_EFFICIENCY;","      const clumpMsun = m / CLUMP_EFFICIENCY;"),
("cloudAt: site, cloudPc,\n        nPeak, sigmaPc: Math.cbrt(cloud / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });",
 "cloudAt: site, cloudPc: cloud ? 0.6 * cloud.radius : cloudPc,\n        nPeak: cloud ? 0 : nPeak, sigmaPc: cloud ? 1 : Math.cbrt(clumpMsun / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });"),
("    if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas","    if (bright.length && cloud) bright.reduce((a, b) => size(b) > size(a) ? b : a).gather = cloud;\n    else if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas"),
("  const mass = clusters.reduce((a, c) => a + c.massMsun, 0);","""  // A cloud can move a point into the next one: each knows how far.
  if (fromDisc) {
    const clouds = clusters.flatMap(c => c.gather && c.gather.pull > 0 ? [c.gather] : []), moves = clouds.map(farthest);
    clouds.forEach((g, i) => { g.pad = Math.max(0, ...clouds.map((o, j) => i !== j && apart(g.at, o.at) * pcs < g.reach + o.reach + moves[i]! + moves[j]! ? moves[j]! : 0)); });
    for (const c of clusters) { const far = frontReach(c); c.gathers = clouds.filter(g => apart(g.at, c.centre) * pcs < g.reach + g.pad! + far); }
  }
  const mass = clusters.reduce((a, c) => a + c.massMsun, 0);"""),
("export function birthCloud(","const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);\n/** Farthest a cloud moves a point, pc. */\nconst farthest = (g: Gather) => { let m = 0; for (let i = 1; i < 40; i++) { const r = g.reach * i / 40; m = Math.max(m, gathered(g, r).from - r); } return m; };\nexport function birthCloud("),
("  const s = c.sigmaPc, u = 1 / pcPerUnit, g: V3 = [0, 0, 0];","  const s = c.sigmaPc, u = 1 / pcPerUnit, g: V3 = [0, 0, 0];\n  if (c.gathers) return { at: [0, 0, 0], sigma: s, peak: 0, giantPeak: 0, wide: c.gather?.reach ?? 0,\n    giantAt: (c.gather?.at ?? c.cloudAt).map((x, a) => (x - c.centre[a]!) * pcPerUnit) as V3 };"),
("    const from = (o: V3) => (d[0] * r - o[0])","    if (c.gathers) {\n      const o = new Float64Array([...p, 1, 1]);\n      for (const g of c.gathers) gatherPoint(g, [o[0]!, o[1]!, o[2]!], pcPerUnit, o);\n      const q: V3 = [o[0]!, o[1]!, o[2]!];\n      return o[3]! * field(q, width * u * o[4]!) * mean(q);\n    }\n    const from = (o: V3) => (d[0] * r - o[0])"),
])
i=t.index("/** Mean density of the disc's gas (H per cm^3), for")
t=t[:i]+'''/** Msun pc^-3 (km/s)^2 as P/k in K cm^-3. */
const PRESSURE_K = 1.98847e36 / 3.0856776e16 ** 3 / 1.380649e-17;
/**
 * The disc's gas at a scene point, before the dust field: H per cm^3, and pressure P/k in K cm^-3 (each phase's density
 * times its speed squared, so it falls with height as the gas does). plane: the midplane's height, scene units.
 */
export function discLayers(gas: AnalyticDiscGas, plane: (x: number, y: number) => number) {
  const g = gas.tables.profiles;
  const at = (p: readonly number[], speeds: boolean) => {
    const r = Math.hypot(p[0]!, p[1]!) * gas.kpcPerUnit, phi = Math.atan2(p[1]!, p[0]!), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2]! - plane(p[0]!, p[1]!)) * 1000 * gas.kpcPerUnit, u = r / g.r25;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * Math.exp(-0.5 * (z / h) ** 2);
    const h2 = layer(gas.sigma('H2', r, phi), v.H2.rms), hi = layer(gas.sigma('HI', r, phi), v.HI.rms);
    return speeds ? PRESSURE_K * (h2 * dispersionH2(u, g) ** 2 + hi * dispersionHI(u) ** 2) : (h2 + hi) / MSUN_PC3_PER_H;
  };
  return { mean: (p: readonly number[]) => at(p, false), pressure: (p: readonly number[]) => at(p, true) };
}
/** Mean density of the disc's gas (H per cm^3), for `mean` above. */
export const discMean = (ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean =>
  discLayers(gas, (x, y) => evalYoungMidplaneZ(ctx, Math.hypot(x, y), Math.atan2(y, x))).mean;
'''
t=t.replace("import { clump, type SceneDust }","import { clump, sceneField, type SceneDust }").replace("MSUN_PC3_PER_H, spitzer, type GasDensity","MSUN_PC3_PER_H, spitzer, T_ASSEMBLE, type GasDensity")
W.append((q,t))
W.append(ed('src/makers/galaxy/physics/gas/gather.ts',[("  mass: number; radius: number; column: number; from: number;\n}","  mass: number; radius: number; column: number; from: number;\n  /** Farthest another cloud may move a point before it meets this one, pc. */\n  pad?: number;\n}")]))
W.append(ed('src/makers/galaxy/physics/gas/birthplace.ts',[
("pc: number, levels: readonly Level[]): V3 {","pc: number, levels: readonly Level[],\n  density: (p: V3, width: number) => number = (p, width) => dustField(dust, null, p, width, dust.turn)): V3 {"),
("const w = dustField(dust, null, c, width * pc, dust.turn) ** 1.5;","const w = density(c, width * pc) ** 1.5;"),
]))
W.append(ed('src/kinds/nebula/hii-gpu.ts',[
("    const e = (r.c.cloudGas ? Math.max(reach, Math.hypot(...r.cloud.giantAt) + r.cloud.wide) : reach) / r.pc;","    const g = r.c.gather, e = (r.c.cloudGas || g ? Math.max(reach, Math.hypot(...r.cloud.giantAt) + r.cloud.wide + (g?.pad ?? 0)) : reach) / r.pc;"),
("...b.giantAt, r.c.cloudPc], o + 4);","...b.giantAt, g ? g.pull : r.c.cloudPc], o + 4);"),
(" : [0, 0, 0, reach], o + 20);"," : [0, g && g.pull > 0 ? g.reach : 0, g?.pad ?? 0, reach], o + 20);"),
("cloud.wide, 0, r.spread], o + 19);","cloud.wide, 0, r.spread], o + 19);\n      (c.gathers ?? []).slice(0, BUILD_CLOUDS).forEach((g, i) => F.set([...g.at, g.pull / pc, g.reach / pc], o + 28 + 8 * i));"),
("const JOB_BYTES = 256;","const JOB_BYTES = 512;\n/** Gathered clouds a map's gas may come from (hii-build.wgsl, gk). */\nconst BUILD_CLOUDS = 6;"),
]))
t=open('src/makers/galaxy/procedural.ts').read()
a="sceneDust(ctx), capture.records);";assert t.count(a)==1
i=t.rfind("export function generateProceduralSplats");print(t[i:i+200])
W.append(('src/makers/galaxy/procedural.ts',t.replace(a,"sceneDust(ctx), capture.records, ctx.params.gatheredClouds !== false);")))
W.append(ed('src/makers/galaxy/types.ts',[("  craftedGas?: boolean;","  craftedGas?: boolean;\n  /** Star-forming clouds drawn together from the disc's own gas (makers/galaxy/physics/gas/gather.ts); off: smooth birth clouds added to it. */\n  gatheredClouds?: boolean;")]))
W.append(ed('src/engine/export.ts',[("'craftedGas',","'craftedGas', 'gatheredClouds',")]))
W.append(ed('src/session/defaults.ts',[("  p.craftedGas ??= false;","  p.craftedGas ??= false;\n  p.gatheredClouds ??= true;")]))
W.append(ed('src/ui/schema.ts',[("  o('enableDust',","  p('gatheredClouds', 'Clouds gathered from the disc', {help: 'Star-forming clouds are drawn together from the gas around them. Off, smooth clouds are added instead.'});\n  o('enableDust',")]))
W.append(ed('src/engine/volume/shaders/dust-volume-march.wgsl',[("        vt_prims_march(span, ray, &mhits);\n        let np = mhits.n;\n","        vt_prims_march(span, ray, &mhits);\n        gk_begin(span, ray);\n        let np = mhits.n;\n")]))
for p,t in W: open(p,'w').write(t)
