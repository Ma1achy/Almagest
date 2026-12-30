import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { integrateBandWatts, narrowLineShare, WATTS_PER_ERG_S } from '../../../../core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../core/physics/light/spectrum/domain';
import type { NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import { continuumErgPerSHz, gasGroups, type GasSpectrum } from '../../../../makers/cosmos/galaxy/physics/nebular/light';
import type { Channels } from '../../picture/bands';

export type GroupWatts = readonly [Vec3, Vec3, Vec3, Vec3];

export class GasColours {
  private readonly lines = new Map<number, Vec3>();
  private readonly continua = new Map<number, Vec3>();
  private readonly known = new WeakMap<NebulaNear, { helium: number; watts: GroupWatts }>();
  constructor(private readonly windows: Channels['windows']) {}

  private line(um: number): Vec3 {
    let share = this.lines.get(um);
    if (!share) {
      this.lines.set(um, share = [0, 0, 0]);
      for (const { channel, weight, band } of this.windows) share[channel]! += weight * narrowLineShare(band, nuOfUm(um), 0) * WATTS_PER_ERG_S;
    }
    return share;
  }

  private continuum(temperatureK: number): Vec3 {
    const step = Math.max(1, Math.round(temperatureK / 250));
    let watts = this.continua.get(step);
    if (!watts) {
      this.continua.set(step, watts = [0, 0, 0]);
      const source = { hAlphaErgPerS: 1, temperatureK: 250 * step };
      for (const { channel, weight, band } of this.windows) watts[channel]! += weight * WATTS_PER_ERG_S * integrateBandWatts(band, nuHz => continuumErgPerSHz(source, nuHz)).watts;
    }
    return watts;
  }

  watts({ lines, continuum }: GasSpectrum): Vec3 {
    const out: Vec3 = [0, 0, 0];
    const put = (share: Vec3, power: number) => { for (let c = 0; c < 3; c++) out[c]! += share[c]! * power; };
    for (const [um, power] of lines) put(this.line(um), power);
    if (continuum) put(this.continuum(continuum.temperatureK), continuum.hAlphaErgPerS);
    return out;
  }

  groups(child: NebulaNear, helium = 0): GroupWatts {
    const had = this.known.get(child);
    if (had?.helium === helium) return had.watts;
    const [high, hydrogen, low, last] = gasGroups(child, helium);
    const watts: GroupWatts = [this.watts(high), this.watts(hydrogen), this.watts(low), this.watts(last)];
    this.known.set(child, { helium, watts });
    return watts;
  }
}

const recent = new Map<string, GasColours>();
const names = new WeakMap<Channels, GasColours>();
export function gasColours(channels: Channels): GasColours {
  let colours = names.get(channels);
  if (colours) return colours;
  const name = channels.windows.map(({ channel, weight, band }) => [channel, weight, band.nuLoHz, band.nuHiHz].join('/')).join();
  colours = recent.get(name);
  if (!colours) {
    if (recent.size > 3) recent.clear();
    recent.set(name, colours = new GasColours(channels.windows));
  }
  names.set(channels, colours);
  return colours;
}
