import { scale } from '../../../core/math/vec';
import { PC_PER_KPC } from '../../../core/physics/frames/coordinates';
import { succeeded } from '../../../core/result';
import type { GasPlace } from '../../../makers/cosmos/galaxy/physics/nebular/gives';
import { sayFault } from '../../../session/plug/register';
import { entries, log, type Field, type Sample } from '../../field';

const region = entries('nebula', 'region', 'one clump width', 'one volume sample', 'gas-levels');

function around(key: string, name: string, unit: string, value: keyof Omit<GasPlace, 'flowKmS'>): Field {
  return {
    ...region('physics', key, name, unit, () => 'not in yet', ['nebula.size'], log),
    async from(asked, take) {
      const face = await take('gas-levels');
      if (!face.ok) return face;
      const volumes = await face.value.of(asked);
      if (!volumes.ok) return volumes;
      return succeeded<Sample>(site => {
        const centre = site.point.discKpc, clump = site.region();
        if (!centre || !clump) return 'Choose a nebula in a galaxy.';
        const sample = volumes.value.gas(scale(centre, PC_PER_KPC), clump.sigmaPc);
        return sample.ok ? sample.value[value] : sayFault(sample.error);
      });
    },
  };
}

export const gasFields = [
  around('cosmic', 'Cosmic ray energy density', 'eV/cm³', 'cosmicEvCm3'),
  around('magnetic', 'Magnetic field strength', 'μG', 'magneticMicroG'),
  around('molecular', 'Hydrogen in molecules', 'H/cm³', 'molecularCm3'),
  around('ionised', 'Ionised hydrogen', 'H/cm³', 'ionisedCm3'),
  around('dust', 'Dust to gas mass ratio', 'ratio', 'dustPerGas'),
];
