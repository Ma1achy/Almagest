import { visibleBands } from '../../../../core/physics/matter/substances/paint';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { heard } from '../../../../core/workers/spawn';
import { SR_PER_ARCSEC2 } from '../../../simulate/light/lens/units';
import { OBS } from '../../../run/config/observation';
import { transportKey, type BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';

type ObservedBands = (obs: BandObservation) => Bands;
let loadedBands: ObservedBands | undefined;
let loadingBands: Promise<ObservedBands> | undefined;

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
  private coming?: BandObservation;
  gain: number = OBS.displayGainMult;
  onBands?: () => void;
  ready?: Promise<void>;

  observe(obs?: BandObservation) {
    const key = obs ? transportKey(obs) : '', gain = obs?.displayGainMult ?? OBS.displayGainMult;
    if (this.key === key && this.gain === gain) return false;
    this.key = key;
    this.gain = gain;
    this.ready = undefined;
    this.coming = obs;
    const bands = obs ? loadedBands?.(obs) : visibleBands;
    if (bands) return this.see(bands, obs);
    // source: OURS, the picture keeps the bands it has until the code of the others is there, and its light begins anew once and not twice
    const done = loadObservedBands().then(resolve => {
      if (!obs || this.coming !== obs) return;
      this.see(resolve(obs), obs);
      this.onBands?.();
    });
    this.ready = done;
    heard(done, 'Could not load observation bands');
    return false;
  }

  private see(bands: Bands, obs?: BandObservation) {
    this.bands = bands;
    this.observation = obs;
    this.revision++;
    return true;
  }
}
