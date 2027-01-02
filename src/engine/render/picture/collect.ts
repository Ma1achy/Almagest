import { CloudShares } from './bodies';
import { NO_FINER, SKY_RADIUS, skyVolume, type FinerRooms } from '../volume/kept-sky/volume';
import { galaxyOfSystem } from './whole-galaxy';
import type { SkyWay } from '../volume/kept-sky/passage';
import { each } from '../../../core/math/geometry/components';
import { add, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { succeeded } from '../../../core/result';
import { Word } from '../../../makers/cosmos/galaxy/types';
import { bandTable, type BandTable } from './band-table';
import type { Answer } from '../../../universe/address/faces';
import { makeDefaultObs } from '../camera/defaults';
import { cameraFocalPx } from '../camera/flight/state';
import { FrameLight } from '../debug-picture/light';
import { Spectra } from '../debug-picture/light/spectra';
import { Starlight } from '../debug-picture/light/starlight';
import type { FlatScene } from '../debug-picture/scene';
import type { FlatView } from '../debug-picture/view';
import type { FlatFrame, Hosts } from '../frame/hosts';
import { starLight } from '../light/lens/sky/points';
import { bandRadiance } from '../light/planck-table';
import type { BodySpace } from '../volume/scene/bodies';
import type { LuminousSpace } from '../volume/scene/radiance';
import { channelsOf, inWatts, type Channels } from './bands';
import { LightScene, type CustomVolumeGiver, type LateBody, type PackedFramePointBatch } from './contract';
import type { LitBody } from './lit-bodies';
import { GALAXY_HOOK } from '../volume/galaxies/part';
import { GalaxyColours, type Observed } from '../volume/galaxies/part-colour';
import { galaxyScene, type MarchFrom } from './galaxy';
import { RegionPoints } from './region-points';
import type { NebulaPoints } from '../volume/nebulae/points';
import type { MadeMap } from '../volume/nebulae/maps.gpu';
import { sight } from './projection';
import { addSceneToPicture } from './reference';
import { Picture } from './target';

interface CachedStars {
  sourceCount: number;
  count: number;
  data: Float32Array;
  words: Uint32Array;
  hasOpaque: boolean;
  generalCandidates: number;
  pointsW: Map<string, Vector3>;
  bandsRev: number;
  readonly id: object;
  spacesKey: string;
}

const FOUR_PI = 4 * Math.PI;
const INV_FOUR_PI = 1 / FOUR_PI;
// source: starSky reference distance 1 Mpc in metres, 4 * pi * (1e6 pc)^2 converts reference-distance flux to watts.
const REFERENCE_SPHERE_M2 = FOUR_PI * (1e6 * parsecM) ** 2;

const BYTES_PER_ROW = 16;
// source: OURS, the rest is for the gaps that blocks leave which have come and gone
const VOLUME_SHARE = 0.8, NEBULAE_SHARE = 0.1;

export class Collector {
  readonly clouds = new CloudShares();
  cloudsKey = '';
  readonly light = new FrameLight();
  dark = false;
  private readonly colours = new GalaxyColours();
  private readonly stars = new Starlight();
  private lutBands?: FrameLight['bands'];
  private table?: BandTable;
  private spectraRevision = 0;
  private lastSpectraCount = -1;
  private lastSpectraPass = -1;
  private starCacheKey = '';
  bodyBlocks = new Map<string, number>();
  private bodyTurn = 0;
  private starCache?: CachedStars;
  private channelRead?: { bands: FrameLight['bands']; revision: number; answer: Answer<Channels> };
  private readonly pointCache = new RegionPoints();
  marched = false;
  skySlots = 0;
  skyWay: SkyWay = 'live';
  skyFiner: FinerRooms = NO_FINER;
  sheets?: { readonly revision: number; of(address: string): MadeMap | undefined; comes(address: string): boolean };
  private passes = 0;

  private observed(): Observed {
    const { light } = this, own = light.observation ?? {
      ...makeDefaultObs(),
      surveyPreset: 'custom_lambda' as const,
      bandWavelengthsUm: light.bands.channels.map(ch => ch[0]![0]) as Vector3,
    };
    return { revision: light.revision, bands: { ...own, distanceMpc: 1, redshiftZ: light.bands.z } };
  }

  private marchFrom({ volumes }: FlatScene): MarchFrom {
    return { observed: this.observed(), colours: this.colours, shelf: volumes, dark: this.dark, pass: this.passes++, sheet: address => this.sheets?.of(address), comes: address => !!this.sheets?.comes(address), pack: (points, unitPc, frame) => { const read = this.channels(); return read.ok ? this.ensurePoints(points, read.value, unitPc, frame) : undefined; } };
  }

  private ensurePoints(points: NebulaPoints, channels: Channels, unitPc: number, frameIndex: number): PackedFramePointBatch {
    return this.pointCache.of(points, channels, unitPc, frameIndex);
  }

  private ensureStarCache(scene: FlatScene, channels: Channels): CachedStars {
    const { spectra, spaces } = scene;
    if (spectra.changed || spectra.count !== this.lastSpectraCount || spectra.pass !== this.lastSpectraPass) {
      this.spectraRevision++;
      this.lastSpectraCount = spectra.count;
      this.lastSpectraPass = spectra.pass;
    }
    let spacesKey = `${spaces.length}`;
    for (let i = 0; i < spaces.length; i++) {
      const s = spaces[i] as LuminousSpace;
      spacesKey += `|${s.light?.address ?? s.frame.id}:${s.frame.unitPc}`;
    }
    const key = `${this.spectraRevision}|${this.light.revision}|${spectra.count}|${spacesKey}`;
    if (this.starCache && this.starCacheKey === key) return this.starCache;

    const total = spectra.count;
    const specStride = spectra.stride;
    const dirtyRow = Math.floor(spectra.dirtyFrom / specStride);
    const prev = this.starCache;
    const canAppend = !!prev
      && prev.bandsRev === this.light.revision
      && prev.spacesKey === spacesKey
      && total >= prev.sourceCount
      && dirtyRow >= prev.sourceCount;

    const startRow = canAppend ? prev.sourceCount : 0;
    let data = prev && prev.data.length >= total * 12 ? prev.data : new Float32Array(Math.max(12, total * 12));
    let words = data === prev?.data ? prev.words : new Uint32Array(data.buffer);
    if (canAppend && data !== prev.data) {
      data.set(prev.data.subarray(0, prev.count * 12));
    }
    let outCount = canAppend ? prev.count : 0;
    let hasOpaque = canAppend ? prev.hasOpaque : false;
    let generalCandidates = canAppend ? prev.generalCandidates : 0;
    const pointsW = canAppend ? prev.pointsW : new Map<string, Vector3>();
    const addPointW = (address: string, r: number, g: number, b: number) => {
      const existing = pointsW.get(address);
      if (existing) { existing[0] += r; existing[1] += g; existing[2] += b; }
      else pointsW.set(address, [r, g, b]);
    };

    if (total > startRow) {
      if (!this.table || this.lutBands !== this.light.bands) {
        this.lutBands = this.light.bands;
        this.table = bandTable(this.observed().bands);
      }
      const { lut, kExt } = this.table;
      const { wm2PerNmgy } = channels;
      const specFloats = spectra.floats;
      const specWords = spectra.words;
      const lumSpaces = spaces as (LuminousSpace & BodySpace)[];

      for (let i = startRow * specStride; i < total * specStride; i += specStride) {
        const at = i + Spectra.position;
        const frameIdx = specWords[at + 3]!;
        const space = lumSpaces[frameIdx];
        if (!space) continue;
        const address = space.light?.address ?? space.frame.id;
        const unitM = space.frame.unitPc * parsecM;
        const temperatureK = specFloats[i + 2]!;
        let px: number, py: number, pz: number, radiusM: number, w0: number, w1: number, w2: number;
        if (temperatureK > 0) {
          px = specFloats[at]! + specFloats[at + 4]!;
          py = specFloats[at + 1]! + specFloats[at + 5]!;
          pz = specFloats[at + 2]! + specFloats[at + 6]!;
          radiusM = specFloats[i + 3]!;
          // source: Lambertian emitting sphere total power 4 * pi * R^2 * pi * B_nu.
          const areaFactor = FOUR_PI * Math.PI * radiusM * radiusM;
          w0 = areaFactor * bandRadiance(this.light.bands, 0, temperatureK) * wm2PerNmgy[0]!;
          w1 = areaFactor * bandRadiance(this.light.bands, 1, temperatureK) * wm2PerNmgy[1]!;
          w2 = areaFactor * bandRadiance(this.light.bands, 2, temperatureK) * wm2PerNmgy[2]!;
        } else {
          const weight = specFloats[i + 1]!;
          if (!(weight > 0)) continue;
          const recAt = i + 4;
          const own = specFloats[recAt + Word.quat + 3] === 2;
          px = specFloats[recAt + Word.pos]! + (own ? specFloats[recAt + Word.quat]! : 0);
          py = specFloats[recAt + Word.pos + 1]! + (own ? specFloats[recAt + Word.quat + 1]! : 0);
          pz = specFloats[recAt + Word.pos + 2]! + (own ? specFloats[recAt + Word.quat + 2]! : 0);
          radiusM = 0;
          const lum = starLight(specFloats, specWords, recAt, lut, kExt);
          const scaleW = weight * REFERENCE_SPHERE_M2;
          w0 = lum[0]! * scaleW * wm2PerNmgy[0]!;
          w1 = lum[1]! * scaleW * wm2PerNmgy[1]!;
          w2 = lum[2]! * scaleW * wm2PerNmgy[2]!;
          if (!(w0 + w1 + w2 > 0)) continue;
        }
        if (radiusM > 0) { hasOpaque = true; generalCandidates++; }
        const o = outCount * 12;
        data[o] = px;
        data[o + 1] = py;
        data[o + 2] = pz;
        data[o + 3] = radiusM;
        data[o + 4] = w0;
        data[o + 5] = w1;
        data[o + 6] = w2;
        words[o + 7] = 0;
        data[o + 8] = unitM;
        words[o + 9] = frameIdx & 0x3fffffff;
        words[o + 10] = 0;
        data[o + 11] = INV_FOUR_PI;
        addPointW(address, w0, w1, w2);
        outCount++;
      }
    }
    this.starCache = {
      sourceCount: total,
      count: outCount,
      data,
      words,
      hasOpaque,
      generalCandidates,
      pointsW,
      bandsRev: this.light.revision,
      id: canAppend ? prev.id : {},
      spacesKey,
    };
    this.starCacheKey = key;
    return this.starCache;
  }

  late: readonly LateBody[] = [];
  lights: readonly LitBody[] = [];
  private stood: ReadonlyMap<string, { readonly giver: CustomVolumeGiver; readonly frameId: string }> = new Map();

  matterSignature(frame: FlatFrame, hosts: Hosts<FlatFrame>): string {
    const { scene } = frame;
    for (const [key, revision] of this.bodyBlocks) {
      const now = scene.volumes.get(key)?.revision ?? revision;
      if (now === revision) continue;
      this.bodyBlocks.set(key, now);
      this.bodyTurn++;
    }
    const { spectra } = scene;
    if (spectra.changed || spectra.count !== this.lastSpectraCount || spectra.pass !== this.lastSpectraPass) {
      this.spectraRevision++;
      this.lastSpectraCount = spectra.count;
      this.lastSpectraPass = spectra.pass;
    }
    const spaces = scene.spaces as (LuminousSpace & BodySpace)[];
    let sig = `${this.dark}|${this.bodyTurn}|${this.light.revision}|${this.spectraRevision}|${spectra.count}|${spaces.length}|${this.cloudsKey}`;
    for (let i = 0; i < spaces.length; i++) {
      const s = spaces[i]!;
      if (s.light) {
        sig += `|L:${s.light.address}:${s.light.watts[1]}:${s.light.regions.key}:${s.light.own ?? 1}:${s.light.shown ?? 1}:${s.light.nebulae ? this.sheets?.revision : ''}`;
        for (const part of s.light.parts) sig += `:${part.matter}:${part.treeRoom}:${part.lum}:${part.near?.revision ?? 0}:${part.knots ? 1 : 0}`;
      }
      if (s.emitters?.length) {
        sig += `|E:${i}:${s.emitters.length}`;
        // source: OURS, steps of a fiftieth, so that a world that turns its phase does not have the light laid anew in every picture
        for (const { light, watts } of s.emitters) if (light) sig += ':' + Math.round(50 * Math.log(Math.max(watts[1], 1e-30)));
      }
    }
    const sky = this.skyOf(frame);
    sig += `|K:${sky === undefined ? '' : `${sky}${this.skyWay === 'dark' ? ' dark' : ''}`}`;
    if (sky !== undefined && this.skyFiner[0]) sig += `|F:${this.skyFiner.join('+')}`;
    if (scene.webLight) sig += `|W:${scene.webLight.revision}`;
    if (this.late.length) sig += `|N:${this.late.reduce((sum, { waitsFor }) => sum + waitsFor.filter(key => scene.volumes.get(key)).length, 0)}`;
    this.lights = hosts.wouldLight(frame);
    for (const { hookId, address, turn = '' } of this.lights) sig += `|B:${hookId}:${address}:${turn}`;
    if (hosts.hasLightGivers) {
      sig += `|H:${frame.reading?.selectionId ?? 0}`;
    }
    return sig;
  }

  // source: OURS, all that lies beyond the system the eye is in comes from one sky that is kept by direction
  inSystem(frame: FlatFrame): boolean { return this.skyOf(frame) !== undefined; }
  private skyOf({ camera, scene }: FlatFrame): number | undefined {
    const galaxy = this.marched || this.dark ? undefined : galaxyOfSystem(camera);
    const at = galaxy === undefined ? -1 : scene.spaces.findIndex(({ frame }) => frame.id === galaxy);
    return at < 0 ? undefined : at;
  }

  // source: OURS, what the glow of the galaxies hangs on, without what follows the eye in its trees
  skyLight({ scene }: FlatFrame): readonly string[] {
    return (scene.spaces as LuminousSpace[]).flatMap(({ light }) => light ? [[light.address, light.watts[1], light.own ?? 1, light.nebulae ? this.sheets?.revision : '', ...light.parts.map(({ matter }) => matter)].join(':')] : []);
  }

  private channels(): Answer<Channels> {
    const { bands, revision } = this.light, held = this.channelRead;
    if (held?.bands === bands && held.revision === revision) return held.answer;
    const answer = channelsOf(bands);
    this.channelRead = { bands, revision, answer };
    return answer;
  }

  collectMatter(frame: FlatFrame, hosts: Hosts<FlatFrame>, limitBytes = Infinity): Answer<LightScene> {
    const { camera, scene } = frame;
    const { width, height } = camera;
    const channels = this.channels();
    if (!channels.ok) return channels;
    const out = new LightScene({ width, height, focalPx: cameraFocalPx(camera) }, this.light.bands, channels.value);
    const spaces = scene.spaces as (LuminousSpace & BodySpace)[];
    const cachedStars = this.ensureStarCache(scene, channels.value);
    const pointsW = new Map<string, Vector3>();
    for (const [addr, w] of cachedStars.pointsW) pointsW.set(addr, [w[0], w[1], w[2]]);

    if (cachedStars.count > 0) {
      const batch: PackedFramePointBatch = {
        count: cachedStars.count,
        data: cachedStars.data.subarray(0, cachedStars.count * 12),
        hasOpaque: cachedStars.hasOpaque,
        generalCandidates: cachedStars.generalCandidates,
        key: 'stars',
        id: cachedStars.id,
      };
      out.addFramePointBatch(batch);
    }

    const account = (address: string, watts: Vector3) => {
      const prev = pointsW.get(address);
      if (prev) { prev[0] += watts[0]; prev[1] += watts[1]; prev[2] += watts[2]; }
      else pointsW.set(address, [watts[0], watts[1], watts[2]]);
    };

    for (let i = 0; i < spaces.length; i++) {
      const space = spaces[i]!;
      if (space.emitters) {
        const unitM = space.frame.unitPc * parsecM;
        const invUnitM = 1 / unitM;
        for (let e = 0; e < space.emitters.length; e++) {
          const { address, galaxyAddress, positionM, radiusM, watts } = space.emitters[e]!;
          account(galaxyAddress, watts);
          out.add({
            kind: 'frame-point',
            address,
            emitterId: out.emitterId(address),
            frame: i,
            position: [positionM[0] * invUnitM, positionM[1] * invUnitM, positionM[2] * invUnitM],
            unitM,
            radiusM,
            powerW: watts,
          });
        }
      }
    }

    const rowsMost = limitBytes / BYTES_PER_ROW, room = { left: Math.floor(VOLUME_SHARE * rowsMost), nebulae: Math.floor(NEBULAE_SHARE * rowsMost) }, wide = (i: number) => spaces[i]!.light?.parts[0]?.radiusPx ?? 0;
    for (const i of spaces.map((_, at) => at).sort((a, b) => wide(b) - wide(a))) {
      const space = spaces[i]!;
      if (!space.light) continue;
      const points = this.ensurePoints(space.light.regions, channels.value, space.frame.unitPc, i);
      const result = galaxyScene(out, space.light, space.frame.unitPc, i, pointsW.get(space.light.address) ?? [0, 0, 0], { ...this.marchFrom(scene), room }, points);
      if (!result.ok) return result;
    }

    const at = this.skyOf(frame);
    if (at !== undefined && this.skyWay === 'dark') out.customVolumes.splice(0, Infinity, ...out.customVolumes.filter(({ hookId }) => hookId !== GALAXY_HOOK));
    if (at !== undefined) out.add(skyVolume(spaces[at]!.frame.id, at, spaces[at]!.frame.unitPc * parsecM, SKY_RADIUS, this.skySlots, this.skyFiner));

    out.webLight = scene.webLight;
    const placeOf = (id: string) => spaces.findIndex(space => space.frame.id === id), { stood } = this;
    out.standing = (hookId, address) => {
      const before = stood.get(hookId + '|' + address), at = before ? placeOf(before.frameId) : -1;
      return at < 0 ? undefined : { ...before!.giver, frame: at };
    };
    out.cloudsShown = at => this.clouds.of(spaces[at]!.frame.id);
    const sent = hosts.giveLight(frame, out, channels.value);
    if (!sent.ok) return sent;
    this.late = out.late;
    this.stood = new Map(out.customVolumes.filter(({ hookId }) => hookId !== GALAXY_HOOK).map(giver => [giver.hookId + '|' + giver.address, { giver, frameId: spaces[giver.frame]!.frame.id }]));
    this.bodyBlocks = new Map(out.customVolumes.filter(({ hookId, bySurface }) => hookId !== GALAXY_HOOK && !bySurface).flatMap(({ blocks = [] }) => blocks.map(({ key, revision }) => [key, revision] as const)));
    return succeeded(out);
  }

  collectScene(frame: FlatFrame, view: FlatView, hosts: Hosts<FlatFrame>): Answer<LightScene> {
    const { camera, scene } = frame;
    const { width, height } = camera;
    const channels = this.channels();
    if (!channels.ok) return channels;
    const out = new LightScene({ width, height, focalPx: cameraFocalPx(camera) }, this.light.bands, channels.value);
    const spaces: (LuminousSpace & BodySpace)[] = scene.spaces;
    const axes = spaces.map((_, i) => sight(view, i));
    const pointsW = new Map<string, Vector3>();
    const account = (address: string, watts: Vector3) => {
      pointsW.set(address, add(pointsW.get(address) ?? [0, 0, 0], watts));
    };
    if (scene.spectra.count) {
      const { data } = this.stars.collect(scene, view, this.light, 1);
      const words = new Uint32Array(data.buffer);
      for (let i = 0; i < data.length; i += 8) {
        const index = words[i + 7]!, space = spaces[index]!, distanceM = data[i + 3]!;
        const address = space.light?.address ?? space.frame.id;
        const centreM = axes[index]!.camera(scale(each(c => data[i + c]!), distanceM));
        const flux = inWatts(channels.value, data.subarray(i + 4, i + 7));
        account(address, scale(flux, 1 / irradianceWm2(1, distanceM)));
        out.add({ kind: 'point', address: `${address}>star/${i >> 3}`, centreM, radiusM: 0, irradianceWm2: flux });
      }
    }
    for (const [i, space] of spaces.entries()) {
      const part = axes[i]!;
      if (space.emitters) for (const { address, galaxyAddress, positionM, radiusM, watts } of space.emitters) {
        const centreM = part.camera(sub(positionM, part.eye)), distanceM = len(centreM);
        account(galaxyAddress, watts);
        out.add({
          kind: 'point',
          address,
          emitterId: out.emitterId(address),
          centreM,
          radiusM,
          irradianceWm2: each(c => irradianceWm2(watts[c]!, distanceM)),
        });
      }
    }
    for (const [i, space] of spaces.entries()) if (space.light) {
      const result = galaxyScene(out, space.light, space.frame.unitPc, i, pointsW.get(space.light.address) ?? [0, 0, 0], this.marchFrom(scene));
      if (!result.ok) return result;
    }
    const sent = hosts.giveLight(frame, out, channels.value);
    return sent.ok ? succeeded(out) : sent;
  }

  collect(frame: FlatFrame, view: FlatView, hosts: Hosts<FlatFrame>): Answer<Picture> {
    const collected = this.collectScene(frame, view, hosts);
    if (!collected.ok) return collected;
    const scene = collected.value;
    const picture = new Picture(scene.view, scene.bands);
    addSceneToPicture(picture, scene, index => sight(view, index));
    const sent = hosts.illuminate(frame, picture, scene.channels);
    return sent.ok ? succeeded(picture) : sent;
  }
}
