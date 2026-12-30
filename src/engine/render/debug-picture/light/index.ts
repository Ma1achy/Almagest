import { visibleBands } from '../../../../core/physics/matter/substances/paint';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { heard } from '../../../../core/workers/spawn';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { OBS } from '../../../run/config/observation';
import { transportKey, type BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';

type ObservedBands = (obs: BandObservation) => Bands;
let loadedBands: ObservedBands | undefined;
let loadingBands: Promise<ObservedBands> | undefined;

export function registerObservedBands(resolve: ObservedBands): void {
  loadedBands = resolve;
}

function loadObservedBands(): Promise<ObservedBands> {
  return loadingBands ??= import('./bands').then(({ observedBands }) => {
    loadedBands = observedBands;
    return observedBands;
  });
}

export class FrameLight {
  bands: Bands = visibleBands;
  observation?: BandObservation;
  get exposure() { return this.gain * SR_PER_ARCSEC2; }
  revision = 0;
  private key = '';
  gain: number = OBS.displayGainMult;
  onBands?: () => void;
  ready?: Promise<void>;

  observe(obs?: BandObservation) {
    const key = obs ? transportKey(obs) : '';
    const gain = obs?.displayGainMult ?? OBS.displayGainMult;
    if (this.key === key && this.gain === gain) return false;
    this.revision++;
    this.observation = obs;
    this.key = key;
    this.gain = gain;
    if (!obs) {
      this.bands = visibleBands;
      this.ready = undefined;
      return true;
    }
    if (loadedBands) {
      this.bands = loadedBands(obs);
      this.ready = undefined;
      return true;
    }
    const targetKey = key;
    const done = loadObservedBands().then(resolve => {
      if (this.key !== targetKey || !this.observation) return;
      this.bands = resolve(this.observation);
      this.revision++;
      this.onBands?.();
    });
    this.ready = done;
    heard(done, 'Could not load observation bands');
    return true;
  }
}
