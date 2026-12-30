import type { Bands } from '../../../../core/physics/light/emission/bands';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { bandAroundUm } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../../core/result';
import type { LightOf, SunBeam } from '../../../../makers/shared/light/gives';
import type { Answer, Spot } from '../../../../universe/address/faces';

export function reflectedBeams(light: Pick<LightOf, 'sources'>, spot: Spot, bands: Bands): Answer<SunBeam[]> {
  const echoes = new Map<string, SunBeam>();
  for (const [i, channel] of bands.channels.entries()) {
    const sum = channel.reduce((total, [, weight]) => total + weight, 0);
    if (!(sum > 0)) return failed({ kind: 'outside-law', law: 'cloud light', says: 'Give positive channel weights.' });
    for (const [um, weight] of channel) {
      const band = bandAroundUm(um / (1 + bands.z), bands.widths?.[i] ?? undefined);
      if (!band.ok) return failed({ kind: 'outside-law', law: 'cloud light', says: 'Give a valid spectral band in micrometres.' });
      const reading = light.sources(band.value, spot);
      if (!reading.ok) return reading;
      for (const source of reading.value.strong) {
        if (!source.isEcho) continue;
        const beam: SunBeam = echoes.get(source.id) ?? { sun: [...source.direction], angularRadiusRad: source.angularHalfWidthRad,
          shadow: 0, directNmgy: [0, 0, 0] };
        // source: LightOf.sources has applied both eclipses and air. Liouville invariant Iν/ν³ and the AB nanomaggy.
        beam.directNmgy[i]! += source.spectralFluxWm2Hz * weight / (sum * W_M2_HZ_PER_NMGY * (1 + bands.z) ** 3);
        echoes.set(source.id, beam);
      }
    }
  }
  return succeeded([...echoes.values()]);
}
