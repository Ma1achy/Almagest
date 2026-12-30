import { attemptAsync, failed, succeeded } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { LightOf } from '../../../makers/shared/light/gives';
import type { Daylight, WithDaylight } from '../../../makers/shared/light/sources/daylight';
import { vUnit } from '../../../makers/shared/motion/det';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeParts, touches } from '../../../universe/address/place-key';
import type { FlatFrame } from '../frame/hosts';
import { inWatts, type Channels } from '../picture/bands';
import type { MotionAtmosphereSpec, MotionScene, MotionSpace } from './contract';

interface CachedLight {
  readonly moment: bigint;
  answer?: Answer<LightOf & WithDaylight>;
  stop?: () => void;
}

export function extractFrameMotionScene(frame: FlatFrame): MotionScene | undefined {
  const spaces = frame.scene?.spaces as readonly MotionSpace[] | undefined;
  if (!spaces || spaces.length === 0) return undefined;
  const found: MotionScene[] = [];
  for (const space of spaces) {
    if (space?.motion) found.push(space.motion);
  }
  if (found.length === 0) return undefined;
  if (found.length === 1) return found[0]!;
  const head = found[0]!;
  return {
    moment: head.moment,
    prevMoment: head.prevMoment,
    camera: head.camera,
    lighting: head.lighting,
    skinned: found.flatMap(s => s.skinned),
    cloths: found.flatMap(s => s.cloths),
    waters: found.flatMap(s => s.waters),
    pieces: found.flatMap(s => s.pieces),
    particles: found.flatMap(s => s.particles),
    statics: found.flatMap(s => s.statics ?? []),
  };
}

export function applyLiveDaylight(scene: MotionScene, daylight: Daylight, channels: Channels): MotionScene {
  const lamp = daylight.lamps[0];
  if (!lamp) return scene;
  const sunFluxWm2 = inWatts(channels, lamp.fluxNmgy);
  const sunDir = vUnit(lamp.disc.positionM, scene.lighting.sunDir);
  let atmosphere: MotionAtmosphereSpec | undefined = scene.lighting.atmosphere;
  if (daylight.angles > 0 && lamp.air.length >= daylight.angles * 8) {
    const zenithOffset = (daylight.angles - 1) * 8;
    const verticalTransmission: [number, number, number] = [
      lamp.air[zenithOffset]!,
      lamp.air[zenithOffset + 1]!,
      lamp.air[zenithOffset + 2]!,
    ];
    const verticalScatter: [number, number, number] = [
      lamp.air[zenithOffset + 4]!,
      lamp.air[zenithOffset + 5]!,
      lamp.air[zenithOffset + 6]!,
    ];
    const asymmetryG = lamp.air[zenithOffset + 3] ?? 0.24;
    const ratio = daylight.scaleM > 0 ? daylight.radiusM / daylight.scaleM : 750;
    const safeRadiusM = Math.min(daylight.radiusM, 60_000);
    const safeScaleM = safeRadiusM / Math.max(10, ratio);
    atmosphere = {
      planetRadiusM: safeRadiusM,
      scaleHeightM: safeScaleM,
      verticalTransmission,
      verticalScatter,
      asymmetryG,
      horizonHazePerM: scene.lighting.atmosphere?.horizonHazePerM ?? 0.002,
    };
  }
  return {
    ...scene,
    lighting: {
      ...scene.lighting,
      sunDir,
      sunIrradianceWm2: [sunFluxWm2[0], sunFluxWm2[1], sunFluxWm2[2]],
      ...(atmosphere ? { atmosphere } : {}),
    },
  };
}

export class LiveLightReader {
  private readonly cache = new Map<string, CachedLight>();

  constructor(private readonly take: Take, private readonly wake?: () => void) {}

  read(asked: PlaceAsked, channels: Channels): Answer<Daylight | undefined> {
    const parsed = placeParts(asked.address);
    if (!parsed.ok || !parsed.value.body) return succeeded(undefined);
    let entry = this.cache.get(asked.address);
    if (!entry || entry.moment !== asked.moment) {
      entry?.stop?.();
      entry = { moment: asked.moment };
      this.cache.set(asked.address, entry);
      heard(this.load(asked, entry), 'Motion light at ' + asked.address);
    }
    if (!entry.answer) return succeeded(undefined);
    if (!entry.answer.ok) return entry.answer;
    if (!entry.answer.value.daylight) {
      return failed({ kind: 'part-not-in-yet', what: 'daylight on light face' });
    }
    return entry.answer.value.daylight(channels.bands);
  }

  private async load(asked: PlaceAsked, entry: CachedLight): Promise<void> {
    const opened = await attemptAsync(async (): Promise<Answer<LightOf & WithDaylight>> => {
      const face = await this.take('light');
      if (!face.ok) return face;
      if (this.cache.get(asked.address) === entry) {
        entry.stop = face.value.moved?.(moved => {
          if (touches(moved, asked.address) && this.cache.get(asked.address) === entry) {
            entry.stop?.();
            this.cache.delete(asked.address);
            this.wake?.();
          }
        });
      }
      return face.value.of(asked);
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'light', why: String(why) }));
    if (this.cache.get(asked.address) !== entry) return;
    entry.answer = opened.ok ? opened.value : opened;
    this.wake?.();
  }

  destroy(): void {
    for (const entry of this.cache.values()) entry.stop?.();
    this.cache.clear();
  }
}
