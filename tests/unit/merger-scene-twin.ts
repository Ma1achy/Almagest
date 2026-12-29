import type { GeneratedSplatBuffers } from '../../src/photometric/procedural';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../src/photometric/types';
import { vtGalaxies, vtGasComponent } from '../../src/photometric/volume/scene';
import { carriedOffsets } from '../../src/photometric/volume/sample-carried';
import { buildGasMaps, hydrogenPerDust, type GasMaps } from '../../src/photometric/physics/dust/gas-maps';
import { carriedReach, partRegions, reachOf, together } from '../../src/photometric/volume/box';
import { carriedContent, carriedKey, hangBricks } from '../../src/photometric/volume/carried-gpu';
import { clusterPrims, placedClusters } from '../../src/photometric/volume/cluster';
import { vtGalaxyComp, vtGasBlock, vtSystemComps, vtSystemRows } from '../../src/photometric/volume/fill-tables';
import { vtRootLevel } from '../../src/photometric/volume/lattice';
import { VT_NO_SLOT, VtNodeWord, VtPrimKind, packSlotWord } from '../../src/photometric/volume/layout';
import { VT_IDENTITY, vtLocal, vtPose, type VtPlace } from '../../src/photometric/volume/placement';
import { VT_DUST, VT_NEB, VtTwin, type V3, type V4 } from '../../src/photometric/volume/sample-twin';
import { eyeRow, gasRow, systemRow, TABLE_ROWS } from '../../src/photometric/volume/table-rows';
import { VtTree } from '../../src/photometric/volume/tree';
import { softplus } from './merger-starlight';

function buildGasMipPyramid(layers: GasMaps[]) {
  const n0 = Math.round(layers[0]!.params[2]!);
  const levels = Math.floor(Math.log2(n0)) + 1;
  const mips = layers.map(gm => {
    const mapLevels: Float32Array[] = [gm.map];
    const auxLevels: Float32Array[] = [gm.aux];
    for (let l = 1; l < levels; l++) {
      const s = n0 >> (l - 1), n = Math.max(1, s >> 1);
      const prevM = mapLevels[l - 1]!, prevA = auxLevels[l - 1]!;
      const nextM = new Float32Array(4 * n * n), nextA = new Float32Array(4 * n * n);
      for (let x = 0; x < n; x++) {
        const i0 = Math.min(2 * x, s - 1), i1 = Math.min(i0 + 1, s - 1);
        for (let y = 0; y < n; y++) {
          const j0 = (2 * y) % s, j1 = (j0 + 1) % s;
          const o = 4 * (x * n + y);
          const idx = [4 * (i0 * s + j0), 4 * (i1 * s + j0), 4 * (i0 * s + j1), 4 * (i1 * s + j1)];
          for (let c = 0; c < 4; c++) {
            nextM[o + c] = 0.25 * (prevM[idx[0]! + c]! + prevM[idx[1]! + c]! + prevM[idx[2]! + c]! + prevM[idx[3]! + c]!);
            nextA[o + c] = 0.25 * (prevA[idx[0]! + c]! + prevA[idx[1]! + c]! + prevA[idx[2]! + c]! + prevA[idx[3]! + c]!);
          }
        }
      }
      mapLevels.push(nextM);
      auxLevels.push(nextA);
    }
    return { mapLevels, auxLevels };
  });
  return {
    levels,
    texel(layer: number, lod: number, i: number, j: number): V4 {
      const g = Math.floor(layer / 2), aux = (layer & 1) === 1;
      const n = Math.max(1, n0 >> lod);
      const arr = aux ? mips[g]!.auxLevels[lod]! : mips[g]!.mapLevels[lod]!;
      const ii = Math.min(Math.max(i, 0), n - 1), jj = ((j % n) + n) % n;
      const o = 4 * (ii * n + jj);
      return [arr[o]!, arr[o + 1]!, arr[o + 2]!, arr[o + 3]!];
    },
  };
}

export function buildSceneTwin(data: GeneratedSplatBuffers, mapN = 128) {
  const gals = vtGalaxies({ galaxies: data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY }] });
  const tree = new VtTree();
  const tables = new Float32Array(4 * TABLE_ROWS);
  const gasLayers = gals.map(vtGasComponent).map(g => buildGasMaps(g.gas, g.ctx, mapN, mapN, g.named));
  const rawClusters = clusterPrims(data.splats, data.count);
  const primList: ReturnType<typeof placedClusters> = [];
  const { first: carriedFirst } = carriedOffsets(gals.map(g => g.carried));
  gals.forEach((g, i) => {
    const { ctx, place, carried } = g;
    const glows = placedClusters(rawClusters, place, i, gals.length);
    primList.push(...glows);
    const rMax = ctx.gas!.tables.maxR / ctx.gas!.tables.kpcPerUnit;
    const { across: radius, up: height } = together([
      { across: Math.max(5, rMax), up: 1.15 },
      reachOf(glows),
      ...(carried ? [carriedReach(carried)] : []),
    ]);
    const rootLevel = vtRootLevel(radius, height);
    const maxLevel = 10;
    const tableRow = systemRow(i);
    const layer = gasLayers[i]!;
    const comp = vtGalaxyComp(g, i);
    const sysRows = vtSystemRows({
      ctx,
      ism: {},
      lutReady: false,
      gasParams: layer.params,
      localPerWorld: 1 / place.scale,
      rootLevel,
      maxLevel,
      halo: { z: 0, height: 0.78, r: 5, zExt: 1.15 },
    });
    vtSystemComps(sysRows, comp, gasRow);
    tables.set(sysRows, 4 * tableRow);
    const hPerD = hydrogenPerDust(ctx.gas!, layer.rMin * ctx.gas!.kpcPerUnit, layer.lnSpan);
    tables.set(vtGasBlock(layer.params, hPerD), 4 * gasRow(i));

    tree.addSystem({
      ...vtPose(place),
      aabbLo: [-radius, -radius, -height],
      aabbHi: [radius, radius, height],
      rootLevel,
      maxLevel,
      kpcPerUnit: ctx.gas!.kpcPerUnit,
      tableRow,
      eyeRow: eyeRow(i),
      ...(carried ? { key: carriedKey(carried) } : {}),
    });

    if (carried) {
      const halo = { c: [0, 0, 0] as V3, r: 5, z: 1.15 };
      hangBricks(tree, i, carried, carriedFirst[i]!, halo);
      partRegions(tree, i, carriedContent(carried, halo), glows);
    } else {
      const { first, dims } = tree.roots[i]!;
      for (let n = 0; n < dims[0] * dims[1] * dims[2]; n++) {
        tree.setWord(first + n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: !!ctx.gasFree }));
      }
    }
  });
  const emptyAtlas = { dims: [18, 18, 18] as V3, data: new Float32Array(4 * 18 ** 3) };
  const twin = new VtTwin({
    systems: tree.systemBuffer(),
    nodes: tree.nodeBuffer().slice(),
    prims: new Float32Array(0),
    tables,
    frame: { pix: [0, 1e-4, 0, 0], systems: gals.length },
    atlas: { c0: emptyAtlas, c1: emptyAtlas, c2: emptyAtlas },
    gas: buildGasMipPyramid(gasLayers),
    carried: gals.map(g => g.carried),
  });
  return { twin, gals, primList };
}

export function sampleTwinPoint(twin: VtTwin, p: V3, fp = 0.015, system?: number) {
  const ray = { o: [p[0], p[1], p[2] - 1e-4] as V3, d: [0, 0, 1] as V3, t0: 0, t1: 2e-4, fp0: fp, fpRate: 0, jitter: 0.5 };
  const c = twin.vtBegin(ray);
  let dust = 0, neb = 0;
  for (let guard = 0; guard < 16; guard++) {
    const span = twin.vtNext(c, true);
    if (span.n === 0) break;
    if (span.t0 <= 1e-4 && span.t1 >= 1e-4) {
      const k = system === undefined ? -1 : span.sys.indexOf(system);
      if (system !== undefined && k < 0) break;
      const part = k < 0 ? span : { ...span, sys: [system!], node: [span.node[k]!], n: 1 };
      const x = twin.vtSample(part, p, fp, VT_DUST | VT_NEB);
      dust = x.kappa[0] + x.kappa[1] + x.kappa[2] + x.kappa[3] + x.kappaClumped;
      neb = x.neb[0] + x.neb[1];
      break;
    }
  }
  return { dust, neb };
}

export function sampleClusterGlowDensity(
  splats: Float32Array,
  primList: Readonly<ReturnType<typeof placedClusters>>,
  gals: readonly { place: VtPlace }[],
  sys: number,
  p: V3,
): number {
  const place = gals[sys]!.place;
  const pl = vtLocal(place, ...p);
  const invScale3 = 1 / place.scale ** 3;
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  let rho = 0;
  for (const q of primList) {
    if (q.kind !== VtPrimKind.CLUSTER) continue;
    const rowIdx = q.params![1]!;

    const owner = Math.min(gals.length - 1, words[rowIdx * STRIDE + Word.seed_id]! >>> 24);
    if (owner !== sys) continue;
    const d = [pl[0] - q.centre[0], pl[1] - q.centre[1], pl[2] - q.centre[2]];
    const rows = q.rows!;
    const u0 = d[0]! * rows[0]![0]! + d[1]! * rows[0]![1]! + d[2]! * rows[0]![2]!;
    const u1 = d[0]! * rows[1]![0]! + d[1]! * rows[1]![1]! + d[2]! * rows[1]![2]!;
    const u2 = d[0]! * rows[2]![0]! + d[1]! * rows[2]![1]! + d[2]! * rows[2]![2]!;
    const qq = u0 * u0 + u1 * u1 + u2 * u2;
    if (qq > 30) continue;
    const lum = softplus(splats[rowIdx * STRIDE + Word.log_amp]!);
    const detRows = Math.hypot(...rows[0]!) * Math.hypot(...rows[1]!) * Math.hypot(...rows[2]!);

    rho += lum * detRows * invScale3 * Math.exp(-0.5 * qq) / (2 * Math.PI) ** 1.5;
  }
  return rho;
}

