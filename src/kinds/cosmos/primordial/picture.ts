import { BoundedMap } from '../../../core/memory/cache';
import { len, sub, type Vector3 } from '../../../core/math/vec';
import { convert, UNIVERSE_CELL_PC, type Frame } from '../../../core/physics/frames/coordinates';
import { parsecM } from '../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../core/result';
import type { FileFault } from '../../../core/loading/held-file';
import { heard } from '../../../core/workers/spawn';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { catalogueAddress } from '../../../universe/catalogue/address';
import { cosmologyIn, type Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { cameraPlace } from '../../../engine/render/camera/flight/state';
import { viewAxes } from '../../../engine/render/camera/flight/view-axes';
import type { FlatSpace } from '../../../engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../engine/render/frame/hosts';
import type { Channels } from '../../../engine/render/picture/bands';
import type { LightScene } from '../../../engine/render/picture/contract';
import { addWebGasToLightScene, addWebToLightScene, type WebCameraBasis, type WebGasFilament, type WebGasHalo } from '../../../engine/render/web/light';
import { WebTree } from '../../../engine/render/web/tree';
import { addDeepFieldToScene, SPACE_TELESCOPE_10MIN } from './background/deep-field';
import { addFirstLightToScene } from './background/wall';
import { earlyReady, earlySoon } from './core';
import { addGasRecordToScene } from './gas/march';
import { gasRecordFromAddress, gasRecordNear } from './gas/record';
import { addYoungGalaxyToScene } from './gas/young/march';
import { youngSceneFromAddress, youngSceneNear } from './gas/young/record';
import { addDarkAgesToScene } from './web/journey';
import { halosInChecked, held, type ClusterHalo } from './web/map';
import { DARK, flight } from './web/flight';

export const PRIMORDIAL_VIEWS = new Set([
  'primordial/first-light',
  'primordial/polarised',
  'primordial/web-gas',
  'primordial/bubbles',
  'primordial/early-galaxy',
  'primordial/deep-field',
  'primordial/dark-ages',
]);

export interface PrimordialContext {
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly view?: string;
  readonly address?: string;
  readonly deepFieldMean?: Float32Array;
}

export interface PrimordialSpace extends FlatSpace {
  primordial?: PrimordialContext;
}

function findUniverseFrame(frame: FlatFrame): Frame {
  for (let cur: Frame | null = frame.frames.scene; cur; cur = cur.parent) {
    if (cur.kind === 'universe') return cur;
  }
  for (const known of frame.frames.known) {
    if (known.kind === 'universe') return known;
  }
  return frame.frames.scene;
}

export function isInsideLocalGalaxy(frame: FlatFrame): boolean {
  const sceneFrame = frame.frames.scene;
  if (sceneFrame.kind !== 'galaxy') return false;
  const place = convert(cameraPlace(frame.camera, frame.frames), sceneFrame);
  const distPc = Math.hypot(place.offset[0], place.offset[1], place.offset[2]) * sceneFrame.unitPc;
  return distPc < 50_000;
}

export function eyeAndAxesMpc(frame: FlatFrame): { readonly eyeMpc: Vector3; readonly axes: readonly [Vector3, Vector3, Vector3] } {
  const uFrame = findUniverseFrame(frame);
  const place = convert(cameraPlace(frame.camera, frame.frames), uFrame);
  const cellMpc = (uFrame.cellSize * uFrame.unitPc) / UNIVERSE_CELL_PC;
  const unitMpc = uFrame.unitPc / UNIVERSE_CELL_PC;
  const eyeMpc: Vector3 = [
    place.cell[0] * cellMpc + place.offset[0] * unitMpc,
    place.cell[1] * cellMpc + place.offset[1] * unitMpc,
    place.cell[2] * cellMpc + place.offset[2] * unitMpc,
  ];
  const raw = viewAxes(frame.camera, frame.frames, uFrame);
  const axes: readonly [Vector3, Vector3, Vector3] = [
    [raw[0]![0]!, raw[0]![1]!, raw[0]![2]!],
    [raw[1]![0]!, raw[1]![1]!, raw[1]![2]!],
    [raw[2]![0]!, raw[2]![1]!, raw[2]![2]!],
  ];
  return { eyeMpc, axes };
}

export function readPrimordialContext(frame: FlatFrame): { readonly context?: PrimordialContext; readonly openGalaxies: ReadonlySet<string> } {
  let context: PrimordialContext | undefined;
  const openGalaxies = new Set<string>();
  for (const space of frame.scene.spaces) {
    const tagged = space as PrimordialSpace & { light?: { address?: string } };
    if (tagged.primordial) context = tagged.primordial;
    if (tagged.light?.address) openGalaxies.add(tagged.light.address);
  }
  return { context, openGalaxies };
}

const CLUSTER_CACHE = new BoundedMap<string, readonly ClusterHalo[]>(16);

export function nearbyClusters(seed: number, eyeMpc: Vector3, z: number, wideMpc = 16): readonly ClusterHalo[] {
  const step = Math.max(16, wideMpc * 0.5);
  const cx = Math.floor(eyeMpc[0] / step);
  const cy = Math.floor(eyeMpc[1] / step);
  const cz = Math.floor(eyeMpc[2] / step);
  const zKey = Math.round(Math.max(0, Math.min(12, z)) * 4);
  const key = `${seed}|${cx}|${cy}|${cz}|${wideMpc}|${zKey}`;
  return CLUSTER_CACHE.getOrMake(key, () => {
    const sky = held(seed).sky;
    const corner: [number, number, number] = [cx * step - wideMpc * 0.5, cy * step - wideMpc * 0.5, cz * step - wideMpc * 0.5];
    const found = halosInChecked(sky, corner, wideMpc, Math.max(0, Math.min(12, z)));
    if (!found.ok) return [];
    return found.value.slice(0, 32).map(h => ({
      ...h,
      nowMpc: [corner[0] + h.nowMpc[0], corner[1] + h.nowMpc[1], corner[2] + h.nowMpc[2]],
    }));
  });
}

function filamentsBetweenHalos(clusters: readonly ClusterHalo[], z: number): readonly WebGasFilament[] {
  const out: WebGasFilament[] = [];
  const maxPairs = Math.min(clusters.length, 16);
  for (let i = 0; i < maxPairs; i++) {
    const a = clusters[i]!;
    for (let j = i + 1; j < maxPairs; j++) {
      const b = clusters[j]!;
      const span = len(sub(b.nowMpc as Vector3, a.nowMpc as Vector3));
      if (span < 3 || span > 26) continue;
      const mid: Vector3 = [
        0.5 * (a.nowMpc[0] + b.nowMpc[0]),
        0.5 * (a.nowMpc[1] + b.nowMpc[1]),
        0.5 * (a.nowMpc[2] + b.nowMpc[2]),
      ];
      // source: Cen & Ostriker (1999) / Davé et al. (2001) WHIM filament overdensity delta ~ 10-30, T ~ 10^5-10^6 K.
      out.push({
        address: `${a.address}--${b.address}`,
        centreMpc: mid,
        radiusMpc: Math.min(4.5, Math.max(1.2, 0.22 * span)),
        overdensity: Math.min(40, Math.max(8, 12 * (20 / span))),
        temperatureK: 2.5e5,
        redshift: z,
      });
      if (out.length >= 24) return out;
    }
  }
  return out;
}

export class PrimordialPictureHost implements Host<FlatFrame> {
  readonly name = 'volume' as const;
  readonly needs = ['scene', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  readonly bytes = 0;
  private facesChecked = false;
  private agesAvailable = false;
  private cachedTileKey = '';
  private cachedWebTree?: WebTree;
  private tables?: Result<void, FileFault>;
  private loadingTables = false;
  waiting = false;

  constructor(private readonly take?: Take) {}

  tablesFor(context: PrimordialContext | undefined): Answer<boolean> {
    this.waiting = false;
    if (!context) return succeeded(false);
    if (!this.tables && !this.loadingTables) {
      if (earlyReady()) this.tables = succeeded(undefined);
      else {
        this.loadingTables = true;
        heard(earlySoon().then(tables => { this.tables = tables; }), 'First light tables');
      }
    }
    if (this.tables) return this.tables.ok ? succeeded(true)
      : failed({ kind: 'not-loaded', face: 'first light', why: this.tables.error.message });
    this.waiting = true;
    return succeeded(false);
  }

  private localWebTree(seed: number, eyeMpc: Vector3): WebTree {
    const cx = Math.floor(eyeMpc[0] / 32);
    const cy = Math.floor(eyeMpc[1] / 32);
    const cz = Math.floor(eyeMpc[2] / 32);
    const key = `${seed}|${cx}|${cy}|${cz}`;
    if (this.cachedWebTree && this.cachedTileKey === key) return this.cachedWebTree;
    const sky = held(seed).sky;
    const rows = sky.tileRows({ level: 10, cell: [cx, cy, cz] });
    const tree = new WebTree([0, 0, 0]);
    tree.addTile({ level: 10, cell: [cx, cy, cz] }, rows);
    tree.ensureBuilt();
    this.cachedTileKey = key;
    this.cachedWebTree = tree;
    return tree;
  }

  giveLight(frame: FlatFrame, scene: LightScene, _channels: Channels): Answer<void> {
    const { context, openGalaxies } = readPrimordialContext(frame);
    const ready = this.tablesFor(context);
    if (!ready.ok) return ready;
    if (!ready.value || !context) return succeeded(undefined);
    const { eyeMpc, axes } = eyeAndAxesMpc(frame);
    const law = cosmologyIn(context.how);
    const farMpc = len(eyeMpc);
    const eyeZ = farMpc > 0 ? law.redshiftAtComovingMpc(farMpc) : 0;
    const view = context.view;

    const wantsFirstLightView = view === 'primordial/first-light' || view === 'primordial/polarised';
    const wantsPolarised = view === 'primordial/polarised';
    const wantsWebGas = view === 'primordial/web-gas';
    const wantsBubbles = view === 'primordial/bubbles';
    const wantsEarlyGalaxy = view === 'primordial/early-galaxy';
    const wantsDeepField = view === 'primordial/deep-field';
    const wantsDarkAges = view === 'primordial/dark-ages';

    const clusters = (wantsFirstLightView || wantsWebGas || farMpc > 2)
      ? nearbyClusters(context.seed, eyeMpc, eyeZ, wantsWebGas ? 24 : 16)
      : [];

    if ((wantsWebGas || (farMpc > 2 && eyeZ < 5)) && clusters.length) {
      const basis: WebCameraBasis = { eyeMpc, right: axes[0], down: axes[1], back: axes[2] };
      const gasHalos: WebGasHalo[] = clusters.map(h => ({
        address: h.address,
        centreMpc: [h.nowMpc[0], h.nowMpc[1], h.nowMpc[2]],
        r200Mpc: h.r200Mpc,
        massSolar: h.massSolar,
        temperatureMk: h.temperatureMk,
      }));
      const gasFilaments = filamentsBetweenHalos(clusters, eyeZ);
      const tree = this.localWebTree(context.seed, eyeMpc);
      if (tree.roots.length) {
        const webLight = addWebToLightScene(scene, {
          tree,
          chosen: tree.roots.map(r => tree.cellOf(r, false)),
          basis,
          cosmology: law,
          openGalaxies,
          gasHalos,
          gasFilaments,
        });
        if (!webLight.ok) return webLight;
      } else {
        const webGas = addWebGasToLightScene(scene, gasHalos, basis, gasFilaments, law);
        if (!webGas.ok) return webGas;
      }
    }

    if (wantsEarlyGalaxy) {
      const sky = held(context.seed).sky;
      const targetZ = Math.max(1.5, eyeZ);
      let built = undefined;
      if (context.address) {
        const parts = placeParts(context.address);
        if (parts.ok) {
          const parsed = catalogueAddress(parts.value.galaxy);
          if (parsed.ok) built = youngSceneFromAddress(context.seed, parsed.value, targetZ, { sky });
        }
      }
      built ??= youngSceneNear(sky, context.seed, eyeMpc, targetZ);
      if (built.ok) {
        const added = addYoungGalaxyToScene(scene, built.value, Math.max(1e21, farMpc * parsecM * 1e6), { steps: 64, coarse: 32 });
        if (!added.ok) return added;
      }
    }

    if (wantsDeepField) {
      const ahead: Vector3 = [-axes[2][0], -axes[2][1], -axes[2][2]];
      const deep = addDeepFieldToScene(scene, {
        seed: context.seed,
        apexMpc: eyeMpc,
        axis: ahead,
        telescope: SPACE_TELESCOPE_10MIN,
        hiddenAddresses: openGalaxies,
        meanTable: context.deepFieldMean,
      }, held(context.seed).sky);
      if (!deep.ok) return deep;
    }

    if ((wantsBubbles || (eyeZ >= 5 && eyeZ <= 25)) && earlyReady()) {
      const sky = held(context.seed).sky;
      const bubbleZ = Math.max(6, Math.min(22, eyeZ || 11));
      const recordResult = context.address
        ? gasRecordFromAddress(sky, context.seed, context.address, bubbleZ)
        : gasRecordNear(sky, context.seed, eyeMpc, bubbleZ);
      if (recordResult.ok) {
        const bubble = addGasRecordToScene(scene, recordResult.value, Math.max(1e22, farMpc * parsecM * 1e6), {
          stepScale: 0.5,
          maxCells: 64,
        });
        if (!bubble.ok) return bubble;
      }
    }

    if (wantsDarkAges || (eyeZ >= 15 && eyeZ < 520)) {
      const path = flight(law);
      const darkFrac = Math.max(0, Math.min(1, (Math.log(1 + Math.max(15, eyeZ)) - Math.log(16)) / (Math.log(521) - Math.log(16))));
      const dark = addDarkAgesToScene(scene, {
        seed: context.seed,
        redshift: Math.max(15, eyeZ),
        distanceMpc: Math.max(path.x[path.lit - 1] ?? 10000, farMpc),
        frameIndex: Math.round(darkFrac * (DARK - 1)),
      });
      if (!dark.ok) return dark;
    }

    if (earlyReady()) {
      const wall = addFirstLightToScene(scene, {
        seed: context.seed,
        eyeMpc,
        axes,
        moment: context.moment,
        how: context.how,
        gain: wantsFirstLightView ? 3000 : 1,
        solarDipole: farMpc < 1 && !wantsFirstLightView,
        polarised: wantsPolarised,
        lensing: wantsFirstLightView,
        clusters,
        matchedKelvin: wantsFirstLightView ? 2700 : undefined,
      });
      if (!wall.ok) return wall;
    }
    return succeeded(undefined);
  }

  prepare(): boolean {
    if (this.take && !this.facesChecked) {
      this.facesChecked = true;
      heard(this.take('ages').then(found => {
        this.agesAvailable = found.ok;
      }), 'Check primordial ages face');
    }
    return false;
  }

  draw(): boolean {
    return false;
  }

  destroy(): void {
    this.cachedWebTree = undefined;
    this.cachedTileKey = '';
    this.agesAvailable = false;
  }

  get hasAgesFace(): boolean {
    return this.agesAvailable;
  }
}

