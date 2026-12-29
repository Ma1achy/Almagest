import { designed } from './patterns';
import { HAIR_DIAMETER_M } from '../../../core/physics/matter/substances/hair';
import { PANE_M } from '../../../core/physics/matter/substances/glass';
import { made } from './mixture';
import { finishForms } from './families/skins';

export const FINISHES = designed({
  // source: local-ground/valley/src/plant.rs bark, oak surface in simulate/life/tree/record.ts
  'oak bark': (seed = 1) => made('coat', {
    form: finishForms.split, of: [['oak bark', 1], ['oak furrow', 0]], rough: .5,
    relief: .003, piece: [.028, .028 * 5.5, .020, .013], own: [],
  }, seed),
  // source: alien/machines/stuff.ts weave, 12 threads across the 35 mm repeat, craft blanket roughness
  'glass cloth': (seed = 1) => made('coat', {
    form: finishForms.woven, of: [['glass cloth', 1]], rough: .6,
    relief: .0012, piece: [.035 / 12, .035 / 12, .0012, 0], own: [],
  }, seed),
  // source: alien/machines/stuff.ts cured hide repeat, dent count and bump
  'dark hide': (seed = 1) => made('coat', {
    form: finishForms.split, of: [['dark hide', 1]], rough: .55,
    relief: .0016 * .16, piece: [.16 / 21, .16 / 21, .0016 * .5, .0016], own: [],
  }, seed),
  // source: fauna/cast/rust/animals/src/features/coat.rs hair length and roughness, hair diameter in the substance table
  'fur ground': (seed = 1) => made('coat', {
    form: finishForms.strands, of: [['red hair', 1]], rough: .4, relief: HAIR_DIAMETER_M,
    piece: [HAIR_DIAMETER_M, .029, HAIR_DIAMETER_M, 0], own: [],
  }, seed),
  // source: towns/architecture/buildings/matter.ts window glass. Design prior for abrasion from the iron test piece
  'window glass': (seed = 1) => ({ ...made('plain', { of: [['window glass', 1]], rough: .05, own: [.08, .0004, .2] }, seed), thickM: PANE_M }),
});
