import { add, dot, scale, sub, unit, type Vector3 } from '../../../../core/math/vec';
import { each } from '../../../../core/math/geometry/components';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { CloudColumn, CloudLight, Medium } from './gives';
import { reflected } from './illumination';
import { clearPath, joined, overhead, shellDistance } from './shadow';
import { through, scatter, type Passage } from './transport';

interface Plane {
  baseM: number;
  topM: number;
  media: Medium[];
  lower: Passage[];
  source: Vector3[];
  depth: number[];
  light: CloudLight;
}

function between(a: Passage, b: Passage, t: number) {
  return { direct: a.direct + (b.direct - a.direct) * t, down: a.down + (b.down - a.down) * t,
    opticalDepth: a.opticalDepth + (b.opticalDepth - a.opticalDepth) * t };
}

function upstream(table: Passage[], side: number, x: number, y: number, outside: Passage) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const at = (u: number, v: number) => u < 0 || u >= side || v < 0 || v >= side ? outside : table[u + v * side]!;
  const row = (v: number) => between(at(ix, v), at(ix + 1, v), x - ix);
  return between(row(iy), row(iy + 1), y - iy);
}

export function sweep(column: CloudColumn, eyeM: Vector3, bands: Bands, leastM: Vector3, axis: number, side: number, cellM: number) {
  const { up } = column;
  let surfaceM = column.surfaceM;
  const a = (axis + 1) % 3, b = (axis + 2) % 3;
  const count = side * side;
  const planes: Plane[] = [];
  let samples = 0;
  function point(i: number, heightM: number) {
    const radiusM = surfaceM + heightM;
    const p = scale(up, radiusM);
    p[a] = leastM[a]! + (i % side + 0.5) * cellM;
    p[b] = leastM[b]! + (Math.floor(i / side) + 0.5) * cellM;
    p[axis] = Math.sign(up[axis]!) * Math.sqrt(Math.max(0, radiusM ** 2 - p[a]! ** 2 - p[b]! ** 2));
    return p;
  }

  const profiles: CloudColumn[] = [];
  if (column.varying && column.nearby) {
    for (let i = 0; i < count; i++) {
      const neighbour = column.nearby({ direction: unit(point(i, 0)), cellM });
      if (!neighbour.ok) return neighbour;
      profiles.push(neighbour.value);
    }
    surfaceM = Math.min(surfaceM, ...profiles.map(c => c.surfaceM));
  }
  const offsetM = column.surfaceM - surfaceM;
  const ceilingM = Math.max(offsetM + column.topM, ...profiles.map(c => c.surfaceM - surfaceM + c.topM));
  const boundariesM = profiles.length
    ? [...new Set([0, ...column.boundariesM.map(z => z + offsetM), ceilingM])].sort((a, b) => a - b)
    : column.boundariesM;
  const floorM: number[] = [];
  const below: Passage[] = [];
  function slice(baseM: number, topM: number): Answer<Plane> {
    const midM = (baseM + topM) / 2;
    const found = column.incident(Math.max(0, midM - offsetM), bands, midM > 0 ? eyeM : undefined);
    if (!found.ok) return found;
    const plane: Plane = { baseM, topM, light: found.value, media: [], lower: [], depth: [], source: [] };
    for (let i = 0; i < count; i++) {
      const direction = unit(point(i, midM));
      const local = profiles[i] ?? column;
      const deltaM = local.surfaceM - surfaceM;
      if (!profiles.length && column.floorM && floorM[i] === undefined) {
        const floor = column.floorM({ direction: unit(point(i, 0)), cellM });
        if (!floor.ok) return floor;
        floorM[i] = floor.value;
      }
      const bottomM = Math.max(baseM, floorM[i] ?? deltaM);
      const sample = topM === 0 ? local.sample(0, cellM, direction, cellM)
        : local.sample((bottomM < topM ? bottomM : baseM) - deltaM, topM - deltaM, direction, cellM);
      const fraction = topM > baseM ? Math.max(0, (topM - bottomM) / (topM - baseM)) : 1;
      const medium = fraction === 1 ? sample : { ...sample, extinctionPerKm: fraction * sample.extinctionPerKm,
        rainPerKm: fraction * sample.rainPerKm, waterKgM3: fraction * sample.waterKgM3 };
      samples++;
      const lengthM = topM - baseM;
      const pass = through(medium, lengthM);
      if (!below[i]) {
        const distanceM = baseM - deltaM;
        below[i] = distanceM > 0 && (column.varying || !column.empty?.(0, distanceM))
          ? through(local.sample(0, distanceM, direction, cellM), distanceM) : clearPath;
        samples += Number(distanceM > 0 && (column.varying || !column.empty?.(0, distanceM)));
      }
      plane.lower.push(reflected(local, joined(below[i]!, through(medium, lengthM / 2))));
      below[i] = joined(below[i]!, pass);
      plane.media.push(medium);
      plane.depth.push(medium.cover === 1 || !medium.extinctionPerKm ? pass.opticalDepth : -Math.log(pass.direct));
    }
    planes.push(plane);
    return succeeded(plane);
  }

  function light(): Answer<number[]> {
    const incoming: Passage[][] = [];
    const ground: number[] = [];
    let previousM = ceilingM;
    for (let level = planes.length - 1; level >= 0; level--) {
      const plane = planes[level]!;
      const { baseM, topM, light } = plane;
      const midM = (baseM + topM) / 2;
      const beams = [light, ...light.others ?? []];
      const paths: Passage[][] = [];
      // source: old/clouds-orbit light/grid/sweep.rs, pass the incident field down from the upwind neighbours.
      for (let k = 0; k <= beams.length; k++) {
        const beam = beams[k - 1];
        const sun = beam ? beam.sun : up;
        if (beam?.shadow === 1) {
          paths.push(Array<Passage>(count).fill(clearPath));
          incoming[k] = paths[k]!;
          continue;
        }
        const distance = shellDistance(column, midM - offsetM, sun);
        const nearM = midM < topM ? distance(topM - offsetM) : 0;
        const travelM = previousM > midM ? distance(previousM - offsetM) : 0;
        const dx = sun[a]! * travelM / cellM, dy = sun[b]! * travelM / cellM;
        const outside = overhead(column, Math.max(0, topM - offsetM), sun, beam?.angularRadiusRad ?? 0);
        if (!outside.ok) return outside;
        samples += outside.value.samples;
        const above = incoming[k];
        const next: Passage[] = [], centre: Passage[] = [];
        const stepCells = Math.hypot(dx, dy);
        const substeps = above && nearM > 0 && stepCells > 1.2 ? Math.min(4, Math.ceil(stepCells)) : 1;
        for (let i = 0; i < count; i++) {
          const ix = i % side, iy = Math.floor(i / side);
          const start = above ? upstream(above, side, ix + dx, iy + dy, outside.value) : outside.value;
          const medium = plane.media[i]!;
          const fullSelf = through(medium, 2 * nearM);
          // source: radiative transfer outer-skin mean across an opaque voxel; matches midpoint for thin cells and stays invariant across LODs.
          const skinM = nearM / (1 + fullSelf.opticalDepth / 1.4);
          if (substeps === 1) {
            centre.push(joined(start, through(medium, skinM)));
            next.push(joined(start, fullSelf));
          } else {
            let pass = start;
            const segM = nearM / substeps;
            for (let s = substeps - 1; s >= 1; s--) {
              const frac = (s + 0.5) / substeps;
              const u = Math.max(0, Math.min(side - 1, Math.round(ix + dx * frac * 0.5)));
              const v = Math.max(0, Math.min(side - 1, Math.round(iy + dy * frac * 0.5)));
              pass = joined(pass, through(plane.media[u + v * side]!, segM));
            }
            centre.push(joined(pass, through(medium, skinM)));
            next.push(joined(pass, fullSelf));
          }
        }
        incoming[k] = next;
        paths.push(centre);
      }
      previousM = midM;
      const hasRelief = floorM.length === count;
      for (let i = 0; i < count; i++) {
        if (topM > 0 && plane.depth[i]! === 0) {
          plane.source.push([0, 0, 0]);
          continue;
        }
        const ray = unit(sub(point(i, midM), eyeM));
        const shadows = beams.map((beam, k) => {
          const path = paths[k + 1]![i]!;
          if (!hasRelief || beam.shadow >= 1) return path;
          const sinEl = dot(up, beam.sun);
          if (sinEl <= 0.01 || sinEl > 0.96) return path;
          const ix = i % side, iy = Math.floor(i / side);
          const dirA = beam.sun[a]!, dirB = beam.sun[b]!;
          const horiz = Math.hypot(dirA, dirB);
          if (horiz < 1e-4) return path;
          const stepA = dirA / horiz, stepB = dirB / horiz;
          let blocked = false;
          for (let step = 1; step < side; step++) {
            const u = Math.round(ix + stepA * step), v = Math.round(iy + stepB * step);
            if (u < 0 || u >= side || v < 0 || v >= side) break;
            if (floorM[u + v * side]! > midM + (step * cellM * sinEl / horiz)) { blocked = true; break; }
          }
          return blocked ? { opticalDepth: path.opticalDepth + 80, direct: 0, down: path.down * 0.08 } : path;
        });
        const lit = scatter(plane.media[i]!, ray, up, light, paths[0]![i]!, shadows, plane.lower[i]!,
          light.surroundings?.groundNmgy, light.internalNmgySr);
        const { path } = light;
        const source = lit.sourceNmgySr;
        if (topM === 0 || path) {
          let unshaded = light.skyNmgy;
          for (const beam of beams) unshaded = add(unshaded, beam.directNmgy, (1 - beam.shadow) * Math.max(0, dot(up, beam.sun)));
          const total = unshaded[0] + unshaded[1] + unshaded[2];
          const pass = total > 0 ? (lit.downNmgy[0] + lit.downNmgy[1] + lit.downNmgy[2]) / total : 1;
          if (topM === 0) ground.push(pass);
          if (path) plane.source.push(each(j => path.scatteredNmgySr[j]! * pass + source[j]! * path.transmission[j]!));
        }
        if (!path) plane.source.push(source);
      }
    }
    return succeeded(ground);
  }
  return succeeded({ surfaceM, boundariesM, slice, light, point, get samples() { return samples; } });
}
