import { traceSource, type NebulaSourceTrace } from './trace';
import { failed, succeeded, type Result } from '../../../../../core/result';
import { pointPc, type GalaxyVerbAsk, type GalaxyVerbFault } from '../reading';
import type { GasPlace, NebulaNear } from './gives';

export async function inspectNebulae({ take, args, moment }: GalaxyVerbAsk): Promise<Result<GasPlace | NebulaSourceTrace | NebulaNear | readonly NebulaNear[], GalaxyVerbFault>> {
  const [action, address, ...values] = args;
  if (!address) return failed({ kind: 'usage', say: 'Give a galaxy or nebula address.' });
  if (action === 'gas' && values.length === 4) {
    const centre = pointPc(values.slice(0, 3));
    if (!centre.ok) return centre;
    const volumes = await take('gas-levels');
    if (!volumes.ok) return volumes;
    const volume = await volumes.value.of({ address, moment });
    return volume.ok ? volume.value.gas(centre.value, Number(values[3])) : volume;
  }
  const face = await take('nebulae');
  if (!face.ok) return face;
  const field = await face.value.of({ address, moment });
  if (!field.ok) return field;
  if (action === 'why' && !values.length) return traceSource(field.value, { address, moment }, take);
  if (action === 'at' && !values.length) {
    const child = field.value.children.find(item => item.address === address);
    return child ? succeeded(child) : failed({ kind: 'nothing-there', address, what: 'nebula at this date' });
  }
  const centre = pointPc(values.slice(0, 3));
  if (!centre.ok) return centre;
  const widthPc = Number(values[3]), most = Number(values[4]);
  if (action === 'near' && values.length === 5 && Number.isFinite(widthPc) && widthPc >= 0 && Number.isSafeInteger(most) && most > 0) {
    return succeeded(field.value.near(centre.value, widthPc, most));
  }
  return failed({ kind: 'usage', say: 'Give a radius in parsecs and a positive whole count, or a gas cell width in parsecs.' });
}
