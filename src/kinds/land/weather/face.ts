import { sampledRelief } from './columns/wave-samples';
import { BoundedMap } from '../../../core/memory/cache';
import { each } from '../../../core/math/geometry/components';
import { add, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { packCloudVolume, type CloudFogGridInput } from '../../../engine/render/volume/clouds/records';
import type { Answer, AnswerFault, Faces, Take } from '../../../universe/address/faces';
import type { VolumeBoundRecord, VolumeLampRecord, VolumeLightGridRecord } from '../../../engine/render/volume/march/layout';
import { localEastNorth } from '../../../makers/land/weather/math';
import { solveFogPatch } from '../../../makers/land/weather/sky/drainage';
import { weatherSurfaceM } from '../../../makers/shared/particles/cover';
import { VT_INTERIOR } from '../../../universe/web/lattice';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { SECOND, window } from '../../../universe/time/clock';
import { openParcels } from './columns/parcels';
import { cloudRecordsFromWeather, openPuffGrower } from './columns/puffs';
import { openColumn } from './columns/profile';
import { overRelief } from './columns/relief';
import { cloudBrick } from './columns/brick';
import { skyOf } from './sky/face';

// source: OURS, a box wider than the storms and bands of a world reads the weather all over, not at its middle
const WIDE_M = 2e5;

export function cloudsFrom(take: Take, seed: number, grow = true): Faces['clouds'] {
  return { async of(asked): Promise<Answer<Clouds>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for clouds' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body });
    const weather = await atPlace(take, 'weather', asked);
    if (!weather.ok) return weather;
    const maker = grow ? await openParcels() : undefined;
    if (maker && !maker.ok) return maker;
    const read = maker?.value;
    const puffMaker = grow ? await openPuffGrower() : undefined;
    if (puffMaker && !puffMaker.ok) return puffMaker;
    const grower = puffMaker?.value;
    const waters = await atPlace(take, 'waters', asked);
    const crust = await atPlace(take, 'crust', asked);
    const light = await atPlace(take, 'light', asked);
    const bodySeed = byName(seed, 'body', address);
    // source: one brick of column references per dated atmosphere, including slant paths.
    const resolve = sampledRelief(weather.value);
    const columns = new BoundedMap<string, ReturnType<Clouds['column']>>(VT_INTERIOR ** 3);
    const column: Clouds['column'] = spot => {
      const key = [...spot.direction, spot.cellM].join('/');
      return columns.getOrMake(key, () => openColumn(weather.value, waters, light, bodySeed, spot, column, read, resolve));
    };
    const planet = crust.ok ? crust.value.surface?.planet : undefined;
    const sky = grow && planet && waters.ok && light.ok
      ? skyOf({ weather: weather.value, waters: waters.value, light: light.value, moment: asked.moment, dayS: planet.day, gravityMS2: planet.gravity }) : undefined;
    return succeeded({
      column,
      sky,
      brick(box, cellM) {
        if (box.radiusM === undefined && !crust.ok) return crust;
        const radiusM = box.radiusM ?? (crust.ok ? crust.value.surface?.radiusM : undefined);
        if (box.giant) return cloudBrick(weather.value, bodySeed, { ...box, radiusM }, cellM, undefined, read);
        if (!waters.ok) return waters;
        return cloudBrick(weather.value, bodySeed, { ...box, radiusM }, cellM, waters.value, read);
      },
      volume(box, eyeM, bands, cellM): Answer<VolumeBoundRecord | undefined> {
        const sizeM = sub(box.mostM, box.leastM);
        const centreM = each(i => box.leastM[i]! + sizeM[i]! * 0.5);
        const radiusAtCentre = len(centreM);
        if (!(radiusAtCentre > 0 && cellM > 0)) {
          return failed({ kind: 'outside-law', law: 'cloud volume', says: 'Give a finite box outside the body centre and positive cell width.' });
        }
        const up = unit(centreM, radiusAtCentre);
        const air = weather.value.at({ direction: up, cellM, heightM: 0 }, 'sustained');
        if (!air.ok) return air;
        const radiusM = box.radiusM ?? air.value.radiusM;
        if (!(radiusM > 0)) return failed({ kind: 'part-not-in-yet', what: 'atmospheric reference radius' });
        let groundM = 0;
        if (!box.giant && waters.ok) {
          const bed = waters.value.at({ direction: up, cellM });
          if (!bed.ok) return bed;
          groundM = weatherSurfaceM(bed.value);
        }
        const surfaceM = radiusM + groundM;
        const lowM = len(each(i => Math.max(box.leastM[i]!, -box.mostM[i]!, 0))) - surfaceM;
        const highM = len(each(i => Math.max(Math.abs(box.leastM[i]!), Math.abs(box.mostM[i]!)))) - surfaceM;
        const local = overRelief(air.value, { direction: up, cellM }, waters.ok ? waters.value : undefined, groundM, weather.value);
        if (!local.ok) return local;
        const sky = local.value.sky;
        const wide = Math.max(...sizeM) >= WIDE_M;
        let topM = sky.fog.depthM;
        for (const s of sky.sheets) if (wide || s.cover > 0) topM = Math.max(topM, s.topM);
        if (sky.heaps.cover > 0) topM = Math.max(topM, sky.heaps.baseM + sky.heaps.depthM);
        if (sky.storm.intensity > 0) topM = Math.max(topM, sky.storm.topM + 1100);
        if (topM <= 0 || lowM > topM + 500 || highM < -200) return succeeded(undefined);

        const col = column({ direction: up, cellM });
        if (!col.ok) return col;
        const midM = Math.max(0, Math.min(topM, (Math.max(0, lowM) + Math.min(topM, highM)) * 0.5));
        const inc = col.value.incident(midM, bands, eyeM);
        if (!inc.ok) return inc;
        const lamps: VolumeLampRecord[] = [];
        for (const beam of [inc.value, ...inc.value.others ?? []].slice(0, 4)) {
          if (beam.shadow >= 1) continue;
          lamps.push({
            direction: beam.sun,
            angularRadiusRad: beam.angularRadiusRad,
            fluxNmgy: scale(beam.directNmgy, 1 - beam.shadow),
            kind: 0,
          });
        }
        const { east, north } = localEastNorth(up);
        const halfM = Math.max(sizeM[0], sizeM[1], sizeM[2]) * 0.5;
        let fog: CloudFogGridInput | undefined;
        if (sky.fog.depthM > 0 && sky.fog.extinctionPerKm > 0 && waters.ok && !box.giant) {
          const dim = 16;
          const spanM = Math.min(2 * halfM, 16000);
          const stepM = spanM / dim;
          const groundH = new Float64Array(dim * dim);
          const wet = new Uint8Array(dim * dim);
          const origin = scale(up, radiusM);
          for (let j = 0; j < dim; j++) for (let i = 0; i < dim; i++) {
            const eM = (i + 0.5) * stepM - spanM * 0.5;
            const nM = (j + 0.5) * stepM - spanM * 0.5;
            const dir = unit(add(add(origin, east, eM), north, nM));
            const bed = waters.value.at({ direction: dir, cellM: stepM });
            if (!bed.ok) return bed;
            groundH[j * dim + i] = weatherSurfaceM(bed.value) - groundM;
            wet[j * dim + i] = Number(bed.value.surfacePresent);
          }
          const cells = new Float32Array(dim * dim * 8);
          if (sky.fog.flow) {
            const solved = solveFogPatch(sky.fog.flow, groundH, wet, sky.fog.depthM,
              local.value.wind.eastMS, local.value.wind.northMS, stepM, 4);
            for (let k = 0; k < dim * dim; k++) {
              cells.set([groundH[k]!, solved.depthM[k]!, solved.eastMS[k]!, solved.northMS[k]!,
                solved.lidM[k]!, solved.slopeM[k]!, -1e4, 0], k * 8);
            }
          } else {
            for (let k = 0; k < dim * dim; k++) {
              cells.set([groundH[k]!, sky.fog.depthM, sky.fog.driftEastMS ?? local.value.wind.eastMS,
                sky.fog.driftNorthMS ?? local.value.wind.northMS, groundH[k]! + sky.fog.depthM, 0, -1e4, 0], k * 8);
            }
          }
          const clockH = window(local.value.moment, 27000n * SECOND).share * 7.5;
          fog = {
            dimX: dim, dimY: dim,
            originEastM: -spanM * 0.5, originNorthM: -spanM * 0.5,
            sizeEastM: spanM, sizeNorthM: spanM,
            extPerM: sky.fog.extinctionPerKm * 1e-3,
            iceShare: sky.fog.iceShare,
            clockH,
            windEastMS: sky.fog.driftEastMS ?? local.value.wind.eastMS,
            windNorthMS: sky.fog.driftNorthMS ?? local.value.wind.northMS,
            cells,
          };
        }

        const gridHeightM = Math.max(topM + 400, 400);
        const groundNmgy: Vector3 = inc.value.surroundings?.groundNmgy ?? scale(inc.value.directNmgy, 0.06);
        const lightGrid: VolumeLightGridRecord = {
          originM: [0, 0, 0],
          axisX: east,
          axisY: north,
          axisZ: up,
          sizeM: [2 * halfM, 2 * halfM, gridHeightM],
          nx: 12,
          ny: 12,
          nz: 8,
          surfaceM,
          baseM: 0,
          skyNmgy: inc.value.skyNmgy,
          groundNmgy,
          localReachM: Math.max(cellM * 2.5, Math.min(2 * halfM / 12, gridHeightM / 8) * 1.3),
        };
        let unread: AnswerFault | undefined;
        const sheetsAt = wide ? (direction: Vector3) => {
          const there = weather.value.at({ direction, cellM, heightM: 0 }, 'sustained');
          if (there.ok) return cloudRecordsFromWeather(there.value, bodySeed, direction, surfaceM, halfM, cellM).sheets;
          unread ??= there.error;
          return [];
        } : undefined;
        const record = cloudRecordsFromWeather(local.value, bodySeed, up, surfaceM, halfM, cellM, grower, {
          leastM: box.leastM,
          sizeM,
          minStepM: Math.max(12, cellM * 0.5),
          lamps,
          lightGrid,
          fog,
          sheetsAt,
        });
        const packed = packCloudVolume(record);
        if (unread) return failed(unread);
        if (packed.maxExtinctionPerM <= 0) return succeeded(undefined);
        return succeeded(packed);
      },
    });
  } };
}
