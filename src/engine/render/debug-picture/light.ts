import type { FlatView } from './view';
import { visibleBands } from '../matter/surface/answers';
import { SR_PER_ARCSEC2 } from '../../simulate/light/lens/units';
import { OBS } from '../../run/config/observation';
import { channelBands, channelWidths, transportKey } from '../../../makers/cosmos/galaxy/spectrum/spectra';
import { bandRedshift, type BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation';
import type { SurfacePass } from '../matter/surface/picture.gpu';
import type { SurfaceRange } from '../matter/surface/patches';

export class FrameLight {
  bands = visibleBands;
  observation?: BandObservation;
  get exposure() { return this.gain * SR_PER_ARCSEC2; }
  revision = 0;
  private key = '';
  gain: number = OBS.displayGainMult;

  observe(obs?: BandObservation) {
    const key = obs ? transportKey(obs) : '';
    const gain = obs?.displayGainMult ?? OBS.displayGainMult;
    if (this.key === key && this.gain === gain) return false;
    this.revision++;
    this.observation = obs;
    this.key = key;
    this.gain = gain;
    this.bands = obs ? { channels: channelBands(obs), z: bandRedshift(obs), widths: channelWidths(obs) } : visibleBands;
    return true;
  }

  pass(vertices: GPUBuffer, wake: () => void, covered: (ranges: readonly SurfaceRange[]) => void, view: FlatView): SurfacePass {
    const { bands, gain } = this;
    let exposure = this.exposure;
    return { bands, view, vertices, wake, covered, get exposure() { return exposure; },
      meter(irradianceNmgy) {
        // source: Lambert's cosine law, a normal white card has radiance E / pi.
        if (irradianceNmgy > 0) exposure = gain * Math.PI / irradianceNmgy;
      } };
  }
}
