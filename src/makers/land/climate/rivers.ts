import { broken } from '../../../core/result';
import { EARTH_YEAR_S, QUARTER_PI, TAU, cos, exp, sin, smooth, tan } from '../../../universe/systems/air/climate/math';
import { chartDir, gridOf, placeDir } from './grid';
import { MONTHS, type ClimateSolution } from './solve/state';

export interface RiverBudget {
  given: number;
  toSea: number;
  lakes: number;
  largestM3S: number;
  closedAreaKm2: number;
  lakeAreaKm2: number;
  landAreaKm2: number;
}

export interface RiverNetwork {
  readonly n: number;
  readonly to: Int32Array;
  readonly qMeanM3S: Float32Array;
  readonly qCosM3S: Float32Array;
  readonly qSinM3S: Float32Array;
  readonly lakeShare: Float32Array;
  readonly saltShare: Float32Array;
  readonly waterLevelM: Float32Array;
  readonly heightM: Float32Array;
  readonly budget: RiverBudget;
}

const NEIGH_OFFSETS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [-1, -1], [1, -1], [-1, 1],
];

const _p: [number, number, number] = [0, 0, 0];

function fillNeighbours(n: number, i: number, out: Int32Array): void {
  const n2 = n * n;
  const f = Math.floor(i / n2), rem = i - f * n2;
  const y = Math.floor(rem / n), x = rem - y * n;
  for (let k = 0; k < 8; k++) {
    const [dx, dy] = NEIGH_OFFSETS[k]!;
    const p = x + dx, q = y + dy;
    if (p >= 0 && q >= 0 && p < n && q < n) {
      out[k] = f * n2 + q * n + p;
    } else {
      const d = chartDir(f, p + 0.5, q + 0.5, n);
      placeDir(d[0], d[1], d[2], _p);
      const u = Math.min(n - 1, Math.max(0, Math.floor(_p[1] * n)));
      const v = Math.min(n - 1, Math.max(0, Math.floor(_p[2] * n)));
      out[k] = _p[0] * n2 + v * n + u;
    }
  }
}

function cellAreaSteradian(n: number, i: number): number {
  const n2 = n * n, rem = i - Math.floor(i / n2) * n2;
  const y = Math.floor(rem / n), x = rem - y * n;
  const u = tan(((x + 0.5) / n * 2 - 1) * QUARTER_PI);
  const v = tan(((y + 0.5) / n * 2 - 1) * QUARTER_PI);
  const s = 2 * QUARTER_PI / n;
  const r = 1 + u * u + v * v;
  return s * s * (1 + u * u) * (1 + v * v) / (r * Math.sqrt(r));
}

// source: priority-flood drainage & closed-basin lake/salt balance (Barnes, Lehman & Mulla 2014; photoreal/tools/objects/planet-climate/src/rivers.rs)
export function routeRivers(climate: ClimateSolution, n: number, heightM: Float32Array): RiverNetwork {
  const nc = climate.cellsAFace, climateGrid = gridOf(nc);
  const ratio = n / nc;
  if (!Number.isInteger(ratio) || ratio < 1) {
    broken(`a river grid of ${n} splits the climate grid of ${nc} evenly`);
  }
  const c = 6 * n * n, n2 = n * n, nc2 = nc * nc;
  const to = new Int32Array(c);
  const qMean = new Float32Array(c);
  const qCos = new Float32Array(c);
  const qSin = new Float32Array(c);
  const lake = new Float32Array(c);
  const salt = new Float32Array(c);
  const level = heightM.slice();
  const budget: RiverBudget = {
    given: 0, toSea: 0, lakes: 0, largestM3S: 0,
    closedAreaKm2: 0, lakeAreaKm2: 0, landAreaKm2: 0,
  };

  for (let i = 0; i < c; i++) to[i] = i;
  if (!climate.record.hasWater) {
    return { n, to, qMeanM3S: qMean, qCosM3S: qCos, qSinM3S: qSin, lakeShare: lake, saltShare: salt, waterLevelM: level, heightM, budget };
  }

  const a2 = climate.record.radiusM * climate.record.radiusM;
  const area = new Float32Array(c);
  for (let i = 0; i < c; i++) area[i] = cellAreaSteradian(n, i);

  const coarseOf = (i: number) => {
    const f = Math.floor(i / n2), rem = i - f * n2;
    const y = Math.floor(rem / n), x = rem - y * n;
    return f * nc2 + Math.floor(y / ratio) * nc + Math.floor(x / ratio);
  };

  const landAreaInCoarse = new Float64Array(climateGrid.c);
  for (let i = 0; i < c; i++) {
    if (heightM[i]! > 0) {
      const j = coarseOf(i);
      landAreaInCoarse[j] = landAreaInCoarse[j]! + area[i]!;
    }
  }

  const r0 = new Float32Array(climateGrid.c);
  const rc = new Float32Array(climateGrid.c);
  const rs = new Float32Array(climateGrid.c);
  for (let m = 0; m < MONTHS; m++) {
    const angle = TAU * (m + 0.5) / MONTHS;
    const ca = cos(angle), sa = sin(angle);
    const runM = climate.runoffKgM2S[m]!;
    for (let j = 0; j < climateGrid.c; j++) {
      const rv = runM[j]! * (1 - climate.seaMask[j]!);
      r0[j] = r0[j]! + rv / MONTHS;
      rc[j] = rc[j]! + rv * ca / 6;
      rs[j] = rs[j]! + rv * sa / 6;
    }
  }

  let lostToSea = 0;
  for (let j = 0; j < climateGrid.c; j++) {
    const vol = r0[j]! * climateGrid.area[j]! * a2 * EARTH_YEAR_S * 1e-15;
    budget.given += vol;
    if (landAreaInCoarse[j]! <= 0) lostToSea += vol;
  }
  budget.toSea += lostToSea;

  for (let i = 0; i < c; i++) {
    if (heightM[i]! > 0) {
      const j = coarseOf(i);
      const w = (area[i]! / landAreaInCoarse[j]!) * climateGrid.area[j]! * a2 * 1e-3;
      qMean[i] = r0[j]! * w;
      qCos[i] = rc[j]! * w;
      qSin[i] = rs[j]! * w;
    }
  }

  const heapZ = new Float32Array(c + 1);
  const heapId = new Int32Array(c + 1);
  let heapLen = 0;
  const pushHeap = (z: number, id: number) => {
    let k = heapLen++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      const pz = heapZ[p]!, pid = heapId[p]!;
      if (pz < z || (pz === z && pid < id)) break;
      heapZ[k] = pz; heapId[k] = pid; k = p;
    }
    heapZ[k] = z; heapId[k] = id;
  };
  const popHeap = (): [number, number] => {
    const zOut = heapZ[0]!, idOut = heapId[0]!;
    heapLen--;
    if (heapLen > 0) {
      const lz = heapZ[heapLen]!, lid = heapId[heapLen]!;
      let k = 0;
      for (;;) {
        let ch = (k << 1) + 1;
        if (ch >= heapLen) break;
        if (ch + 1 < heapLen) {
          const z1 = heapZ[ch + 1]!, z0 = heapZ[ch]!;
          if (z1 < z0 || (z1 === z0 && heapId[ch + 1]! < heapId[ch]!)) ch++;
        }
        const cz = heapZ[ch]!, cid = heapId[ch]!;
        if (lz < cz || (lz === cz && lid < cid)) break;
        heapZ[k] = cz; heapId[k] = cid; k = ch;
      }
      heapZ[k] = lz; heapId[k] = lid;
    }
    return [zOut, idOut];
  };

  const done = new Uint8Array(c);
  const order = new Int32Array(c);
  let orderLen = 0;
  const nbs = new Int32Array(8);
  let anySea = false;

  for (let i = 0; i < c; i++) {
    if (heightM[i]! <= 0) {
      done[i] = 1;
      anySea = true;
      fillNeighbours(n, i, nbs);
      for (let k = 0; k < 8; k++) {
        if (heightM[nbs[k]!]! > 0) { pushHeap(0, i); break; }
      }
    }
  }
  if (!anySea) {
    let lowest = 0;
    for (let i = 1; i < c; i++) if (heightM[i]! < heightM[lowest]!) lowest = i;
    done[lowest] = 1;
    pushHeap(heightM[lowest]!, lowest);
  }

  while (heapLen > 0) {
    const [z, i] = popHeap();
    fillNeighbours(n, i, nbs);
    for (let k = 0; k < 8; k++) {
      const u = nbs[k]!;
      if (done[u]) continue;
      done[u] = 1;
      to[u] = i;
      const lv = heightM[u]! > z ? heightM[u]! : z;
      level[u] = lv;
      order[orderLen++] = u;
      pushHeap(lv, u);
    }
  }

  const mouth = new Int32Array(c);
  for (let i = 0; i < c; i++) mouth[i] = i;
  const held = new Map<number, number[]>();
  for (let idx = 0; idx < orderLen; idx++) {
    const u = order[idx]!;
    const p = to[u]!;
    if (level[u]! > heightM[u]! + 0.5) {
      mouth[u] = level[p]! > heightM[p]! + 0.5 && Math.abs(level[p]! - level[u]!) < 0.01 ? mouth[p]! : u;
      const mId = mouth[u]!;
      let list = held.get(mId);
      if (!list) { list = []; held.set(mId, list); }
      list.push(u);
    }
  }

  const dry = new Float32Array(climateGrid.c);
  for (let j = 0; j < climateGrid.c; j++) {
    let d = 0;
    for (let m = 0; m < MONTHS; m++) d += (climate.petKgM2S[m]![j]! * 1.1 - climate.rainKgM2S[m]![j]!) / MONTHS;
    dry[j] = d;
  }

  for (let idx = orderLen - 1; idx >= 0; idx--) {
    const u = order[idx]!;
    if (mouth[u] === u) {
      const v = held.get(u);
      if (v) {
        let deep = 0;
        for (let k = 0; k < v.length; k++) {
          const cell = v[k]!;
          const d = level[cell]! - heightM[cell]!;
          if (d > deep) deep = d;
        }
        if (deep > 8 || v.length > 3) {
          const lossOf = (cell: number) => Math.max(0, dry[coarseOf(cell)]!) * area[cell]! * a2 * 1e-3;
          let need = 0;
          for (let k = 0; k < v.length; k++) need += lossOf(v[k]!);
          const come = qMean[u]!;
          if (come >= need) {
            for (let k = 0; k < v.length; k++) lake[v[k]!] = 1;
            const s = (come - need) / Math.max(come, 1e-9);
            budget.lakes += need * EARTH_YEAR_S * 1e-12;
            qMean[u] = qMean[u]! * s;
            qCos[u] = qCos[u]! * 0.4 * s;
            qSin[u] = qSin[u]! * 0.4 * s;
          } else {
            const sorted = v.slice().sort((a, b) => heightM[a]! - heightM[b]! || a - b);
            let left = come;
            const floor = heightM[sorted[0]!]!;
            for (let k = 0; k < sorted.length; k++) {
              const cell = sorted[k]!;
              const e = Math.max(lossOf(cell), 1e-9);
              const z = Math.min(1, left / e);
              lake[cell] = z;
              left -= z * e;
              const up = heightM[cell]! - floor;
              salt[cell] = v.length < 7 ? 0 : Math.min(1, (1 - z) * exp(-up / 25) * smooth(1e-6, 9e-6, dry[coarseOf(cell)]!));
              budget.closedAreaKm2 += area[cell]! * a2 * 1e-6;
              if (left <= 0 && up > 80) break;
            }
            budget.lakes += come * EARTH_YEAR_S * 1e-12;
            qMean[u] = 0; qCos[u] = 0; qSin[u] = 0;
            level[u] = heightM[u]!;
          }
        }
      }
    }
    const p = to[u]!;
    if (heightM[p]! <= 0 && done[p] && p !== u) {
      budget.toSea += qMean[u]! * EARTH_YEAR_S * 1e-12;
      if (qMean[u]! > budget.largestM3S) budget.largestM3S = qMean[u]!;
    } else if (p !== u) {
      qMean[p] = qMean[p]! + qMean[u]!;
      qCos[p] = qCos[p]! + qCos[u]!;
      qSin[p] = qSin[p]! + qSin[u]!;
    }
  }

  for (let i = 0; i < c; i++) {
    const aKm2 = area[i]! * a2 * 1e-6;
    if (heightM[i]! > 0) {
      budget.landAreaKm2 += aKm2;
      budget.lakeAreaKm2 += aKm2 * lake[i]!;
    }
  }

  return { n, to, qMeanM3S: qMean, qCosM3S: qCos, qSinM3S: qSin, lakeShare: lake, saltShare: salt, waterLevelM: level, heightM, budget };
}

export function riverSwellAt(rivers: RiverNetwork, cell: number, yearTurn: number): number {
  const mean = rivers.qMeanM3S[cell]!, angle = TAU * yearTurn;
  if (mean <= 0) return 1;
  return Math.max(0, 1 + (rivers.qCosM3S[cell]! * cos(angle) + rivers.qSinM3S[cell]! * sin(angle)) / mean);
}
