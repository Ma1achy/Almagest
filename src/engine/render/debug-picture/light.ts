import { visibleBands } from '../../../core/physics/matter/substances/paint';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { coneOf } from '../../../core/physics/light/filters/cones';
import { heard } from '../../../core/workers/spawn';
import { SR_PER_ARCSEC2 } from '../../simulate/light/lens/units';
import { OBS } from '../../run/config/observation';
import { bandRedshift, channelWidths, transportKey, type BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation-key';

type ChannelBands = (obs: BandObservation) => [um: number, weight: number][][];
function bandsOf(obs: BandObservation, channels: ChannelBands): Bands {
  return { channels: channels(obs), z: bandRedshift(obs), widths: channelWidths(obs), ...obs.look && obs.bandIds.every(id => coneOf(id) >= 0) && { filters: obs.bandIds } };
}

let loadedBands: ChannelBands | undefined;
let loadingBands: Promise<ChannelBands> | undefined;

export function registerBandTransport(resolve: ChannelBands): void {
  loadedBands = resolve;
}

function loadBandTransport(): Promise<ChannelBands> {
  return loadingBands ??= import('../../../makers/cosmos/galaxy/spectrum/transport').then(({ channelBands }) => {
    loadedBands = channelBands;
    return channelBands;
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
      this.bands = bandsOf(obs, loadedBands);
      this.ready = undefined;
      return true;
    }
    const targetKey = key;
    const done = loadBandTransport().then(resolve => {
      if (this.key !== targetKey || !this.observation) return;
      this.bands = bandsOf(this.observation, resolve);
      this.revision++;
      this.onBands?.();
    });
    this.ready = done;
    heard(done, 'Could not load observation bands');
    return true;
  }
}
