import { elements, totalMass } from '../../../universe/elements';
import { layers } from '../../../universe/systems/air/layers';
import { entries, log, share, withScience } from '../../field.ts';

const planet = entries('planet', 'body', 'one body', 'one formation record', 'gather → retain → differentiate');
const partitions = entries('planet', 'body', 'one layer', 'one inventory', 'differentiate → layer inventory');
export const layerFields = withScience([
  planet('generation', 'formed', 'Formation distance', 'AU', s => s.mix()?.formedAu,
    ['system.axis', 'planet.family', 'system.waterLine', 'system.rockLine'], log),
  planet('generation', 'delivery', 'Parent mass from beyond the water line', 'share', s => s.mix()?.delivered,
    ['planet.formed', 'system.waterLine', 'system.settling'], share),
  planet('chemistry', 'rock', 'Other solids besides iron, water and CO', 'solid mass share', s => s.mix()?.rock,
    ['planet.iron', 'planet.water', 'planet.co'], share),
  planet('chemistry', 'co', 'Retained carbon monoxide ice', 'solid mass share', s => s.mix()?.co,
    ['planet.formed', 'system.coLine', 'system.solidC', 'planet.delivery', 'planet.light'], share),
  planet('physics', 'loss', 'Mass lost during assembly and escape', 'initial mass share', s => s.mix()?.lost,
    ['system.age', 'planet.light', 'planet.formed', 'planet.delivery', 'system.sootLine', 'system.sulphideLine'], log),
  ...elements.flatMap(e => [
    planet('chemistry', e, e + ' in the whole planet', 'body mass share', s => s.mix()?.elements[e],
      ['system.solid' + e, 'system.gas' + e, 'planet.delivery', 'planet.gas'], log),
    planet('chemistry', 'lost' + e, e + ' lost per kg left', 'kg/kg', s => s.mix()?.lostPerKg[e],
      ['system.solid' + e, 'system.gas' + e, 'planet.loss'], log, true),
    ...layers.map(layer => partitions('chemistry', layer + e, e + ' in the ' + layer, 'body mass share',
      s => s.mix()?.layers[layer][e], ['planet.' + e, 'planet.kind', 'planet.pressure', 'system.age'], log, layer !== 'crust' && layer !== 'air')),
  ]),
  ...layers.map(layer => partitions('chemistry', layer, layer + ' mass', 'body mass share', s => {
    const mix = s.mix();
    return mix && totalMass(mix.layers[layer]);
  }, elements.map(e => 'planet.' + layer + e), log, layer !== 'crust')),
], { geology: 'formed' });
