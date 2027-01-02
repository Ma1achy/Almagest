import { failed, succeeded } from '../../../core/result';
import type { LightOf } from '../../../makers/shared/light/gives';
import { withAirLight } from '../../simulate/light/air-light';
import type { Daylight, WithDaylight } from '../../../makers/shared/light/sources/daylight';
import { vUnit } from '../../../makers/shared/motion/det';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { DAYLIGHT_LASTS, readFace, Readings } from '../../../universe/address/readings';
import type { FlatFrame } from '../frame/hosts';
import { inWatts, type Channels } from '../picture/bands';
import type { MotionAtmosphereSpec, MotionScene, MotionSpace } from './contract';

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
  private readonly readings: Readings<LightOf & WithDaylight>;

  constructor(take: Take, wake: () => void = () => {}) {
    this.readings = new Readings({ face: 'light', lasts: DAYLIGHT_LASTS, wake, read: async (asked, watch) => {
      const light = await readFace<LightOf & WithDaylight>(take('light'), asked, watch);
      return light.ok ? withAirLight(light.value) : light;
    } });
  }

  read(asked: PlaceAsked, channels: Channels): Answer<Daylight | undefined> {
    const parsed = placeParts(asked.address);
    if (!parsed.ok || !parsed.value.body) return succeeded(undefined);
    const answer = this.readings.at(asked);
    if (!answer) return succeeded(undefined);
    if (!answer.ok) return answer;
    if (!answer.value.daylight) return failed({ kind: 'part-not-in-yet', what: 'daylight on light face' });
    return answer.value.daylight(channels.bands);
  }

  destroy(): void {
    this.readings.clear();
  }
}
