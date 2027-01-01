import { heard } from '../../../core/workers/spawn';
import type { Radians, Seconds } from '../../../core/units';
import type { Answer } from '../../../universe/address/faces';
import { attemptAsync, succeeded } from '../../../core/result';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { FilmPass } from '../film/pass.gpu';
import type { GpuCameraChain, GpuCameraStep, GpuRadianceTarget, GpuScreenTarget } from '../picture/screen.gpu';
import type { Sight } from '../picture/projection';
import { ARCSEC_PER_RADIAN } from './capture/input';
import { resolveInstrumentRecord } from './capture/presets';
import type { InstrumentRecord } from './capture/records';
import { lampsInScene, type LampInScene } from './lamps';
import { coneProjection, filmProjection, lightAsked, lightBands } from './page-light';
import type { MeterReading } from './meter/histogram';
import { CameraPictureChain, type GpuRadianceTarget as Lit } from './picture-chain.gpu';

export interface PageMoment { readonly moment: bigint; readonly viewerS: Seconds; readonly sightOf: (frame: number) => Sight; readonly awaited?: (come: Pick<GpuRadianceTarget, 'swept' | 'solid'>) => MeterReading | undefined }
type Stage<Name extends 'sensor' | 'film' | 'look'> = Parameters<CameraPictureChain[Name]>[0];

// source: ESTIMATE: a lamp this much weaker than the light of the whole view is not told apart from it
const LEAST_SHARE = 0.02, VIEW_SR = 0.84;
const SAME_TONE = 1e-3;
// source: the meter is read back some frames after the light it measures
const READ_WITHIN_RUNS = 5;

export class PageChain implements GpuCameraChain<unknown, unknown, unknown> {
  private readonly chain: CameraPictureChain;
  private films = true;
  private seen?: { readonly key: string; readonly lamps: readonly LampInScene[] };
  private lastTone = '';
  private getsReady = true;
  private owed = 0;
  private ranTurn = 0;
  fault?: string;
  shown = false;
  turn = 0;

  constructor(device: GPUDevice, readonly record: InstrumentRecord, private readonly now: () => PageMoment, wake: () => void, private readonly stir: () => void) {
    const format: GPUTextureFormat = 'rgba8unorm', { medium } = record;
    this.chain = new CameraPictureChain(device, record, {}, format, { wake, stir });
    if (medium.kind !== 'film') return;
    this.films = false;
    heard(attemptAsync(() => Promise.all([FilmPass.warmup(device, format), FilmPass.loadFilm(medium.stockId)]), why => ({ kind: 'not-loaded', why: String(why) } as const)).then(ready => {
      this.films = true;
      if (!ready.ok) this.fault = ready.error.why;
      wake();
    }), 'The film could not be loaded');
  }

  get open(): boolean { return this.films && this.chain.open; }
  get why(): string | undefined { return this.fault ?? this.chain.fault; }
  get waiting(): boolean { return !this.open || this.getsReady || this.owed > 0 || this.chain.eyeWaitsForFirst; }
  get bytes(): number { return this.chain.bytes; }
  get reading() {
    const { eyeNow, cameraNow, usualCdM2, glanced, eyeWaiting } = this.chain;
    return {
      usualCdM2, nearestDepthM: glanced?.nearestDepthM, cameraNow, turn: this.turn, eyeWaiting,
      ...eyeNow && { pupilMm: eyeNow.pupilMm, squint: eyeNow.squint, shut: eyeNow.shut, glareRating: eyeNow.rating, coneCdM2: eyeNow.coneCdM2 },
      lamps: this.seen?.lamps.map(({ id, inView, xPx, yPx, radiusRad }) => ({ id, inView, xPx, yPx, radiusRad, lightRgb: glanced?.lampRgb.get(id) })),
    };
  }

  light(page: ObsState | undefined): ObsState { return lightAsked(this.record, page); }
  takes(): boolean { return this.open && !this.why; }

  holds(target: GpuRadianceTarget, step: GpuCameraStep): boolean {
    this.getsReady = this.chain.getsReady(this.lit(target), this.stepOf(step));
    if (this.getsReady) {
      this.turn++;
      this.stir();
    }
    return this.getsReady;
  }

  optics(target: GpuRadianceTarget, step: GpuCameraStep): Answer<unknown> {
    this.shown = true;
    return this.chain.optics(this.lit(target), this.stepOf(step));
  }
  sensor(image: unknown, step: GpuCameraStep): Answer<unknown> { return this.chain.sensor(image as Stage<'sensor'>, this.stepOf(step)); }
  film(signal: unknown, step: GpuCameraStep): Answer<unknown> { return this.chain.film(signal as Stage<'film'>, this.stepOf(step)); }
  look(developed: unknown, step: GpuCameraStep): Answer<GpuScreenTarget> {
    const shown = this.chain.look(developed as Stage<'look'>, this.stepOf(step));
    if (!shown.ok) return shown;
    if (this.restless()) {
      this.turn++;
      this.stir();
    }
    return succeeded(shown.value);
  }

  destroy(): void { this.chain.destroy(); }

  private stepOf({ encoder }: GpuCameraStep) { return { encoder, moment: this.now().moment }; }

  private restless(): boolean {
    if (this.record.medium.kind === 'eye') return true;
    const { cameraNow } = this.chain, fresh = this.ranTurn === this.turn;
    const tone = cameraNow ? [cameraNow.exposureS, cameraNow.fNumber, cameraNow.iso, 1 + 1 / cameraNow.focusDistanceM].map(value => Math.round(Math.log(value) / SAME_TONE)).join() : '';
    this.owed = fresh ? READ_WITHIN_RUNS : tone === this.lastTone ? Math.max(0, this.owed - 1) : Math.max(2, this.owed);
    this.lastTone = tone;
    this.ranTurn = this.turn;
    return this.owed > 0;
  }

  private lit({ width, height, buffer, bytes, channels, focalPx, matter, viewKey, swept, solid }: GpuRadianceTarget): Lit {
    const { viewerS, sightOf, awaited } = this.now(), key = [viewKey, width, height, focalPx].join(), pixelRad: Radians = 1 / focalPx, pixelScaleArcsec = pixelRad * ARCSEC_PER_RADIAN;
    if (this.seen?.key !== key) this.seen = { key, lamps: matter ? lampsInScene(matter, sightOf, { width, height, focalPx }) : [] };
    const bands = lightBands(channels), projection = coneProjection(channels, this.record) ?? filmProjection(channels, this.record), { glanced } = this.chain;
    const usualLux = (this.chain.usualCdM2 ?? 0) * VIEW_SR, sr = pixelRad * pixelRad;
    const lamps = this.seen.lamps.map(lamp => ({ ...lamp, ...this.chain.brightSource(lamp, pixelScaleArcsec, projection) }));
    const sources = lamps.flatMap(({ id, inView, fluxRgb, radiusPx = 0, xPx, yPx, depthM }) => {
      const flux = inView ? glanced?.lampRgb.get(id) : fluxRgb;
      if (!flux || Math.max(...flux) * sr < LEAST_SHARE * usualLux) return [];
      return [{ xPx, yPx, depthM, radiusPx, fluxRgb: flux }];
    });
    return {
      width, height, buffer, bytes, bands, channels: bands.length, projection, pixelScaleArcsec, viewerS, sources, expected: awaited?.({ swept, solid }),
      meanRgb: glanced?.meanRgb, nearestDepthM: glanced?.nearestDepthM,
      spots: lamps.filter(({ inView }) => inView).map(({ id, xPx, yPx, radiusPx = 0 }) => ({ id, xPx: xPx + 0.5, yPx: yPx + 0.5, radiusPx: radiusPx > 1 ? radiusPx + 1 : 0.5 })),
    };
  }
}

export function openPageChain(device: GPUDevice, id: string, now: () => PageMoment, wake: () => void, stir: () => void): PageChain | undefined {
  const record = resolveInstrumentRecord(id);
  return record && new PageChain(device, record, now, wake, stir);
}
