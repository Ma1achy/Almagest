import { formulaElements, mixElementShares } from './elements';

export const SRC_GRAINS = 'PRIOR: Mavko, Mukerji & Dvorkin, The Rock Physics Handbook; Deer, Howie & Zussman mineral constants';
export const SRC_ROCKS = 'PRIOR: Mavko et al. Rock Physics Handbook & Jaeger, Cook & Zimmerman, Fundamentals of Rock Mechanics';
export const SRC_EARTHS = 'PRIOR: soil dynamics small-strain shear speed tables & Embleton, Piercy & Daigle (1983), JASA 74, 1239';
export const SRC_SNOW = 'PRIOR: Mellor (1975), review of basic snow mechanics & Warren & Brandt (2008) ice constants';
export const SRC_HANDBOOK = 'PRIOR: CRC Handbook of Chemistry and Physics & Ashby Materials Selection in Mechanical Design';
export const SRC_LIVING = 'PRIOR: Niklas (1992) Plant Biomechanics & Wainwright et al. Mechanical Design in Organisms';
export const SRC_BUILDINGS = 'architecture/matter.ts (cloud/architecture 3b760193d): likely values, not measured';
export const SRC_PLANTS = 'living-ground/species.ts (cloud/living-places adea8756b): likely values, not measured';
export const SRC_LEAVES = 'core/light/pigment.ts up to 0.75 um; beyond it leaf water absorption from memory';
export const SRC_CRAFT = 'space-builders/src/mats.rs (cloud/space-stations 1352827d9): round values from memory';
export const SRC_METALS = 'PRIOR: complex index from memory of Johnson & Christy (1974) and Palik handbook tables';
export const SRC_CLOSE = 'cloud/ground-close src/kinds.rs in the visible from memory; infrared PRIOR';
export const SRC_PAINT = 'cloud/spacecraft src/mats.rs, typed from memory';
export const SRC_PRIOR = 'PRIOR: from memory of published handbook ranges';
export const SRC_PANCAM = 'Johnson et al. 2006, Pancam on Spirit and Opportunity, doi 10.1029/2005JE002494 and 10.1029/2006JE002762';
export const SRC_RETURNED = 'RELAB Spectral Library Bundle, NASA Planetary Data System, doi 10.17189/1519032, returned lunar samples';
export const SRC_LAND = 'body/land/spectra.ts (cloud/planet-land-2), typed from memory of library spectra';
export const SRC_HAIR = 'makers/shared/stuffs/hair.ts: d Eon (2011) hair pigment absorption from memory';
export const SRC_BEASTS = 'animals-2/coats/red-deer.coat (cloud/animals-2 540087f4c): visible and wet tissue from memory';
export const SRC_MAKERS = 'cloud/ground-close bf3e85e17 (kinds.rs): three-channel maker basis, not measured';
export const SRC_RADIO = 'PRIOR: Olhoeft & Strangway (1975) & Ulaby, Moore & Fung radar dielectric tables';

export const EL_BASALT = mixElementShares([
  { elements: formulaElements('Ca Al2 Si2 O8'), massShare: 0.28 },
  { elements: formulaElements('Na Al Si3 O8'), massShare: 0.22 },
  { elements: formulaElements('Ca Mg Si2 O6'), massShare: 0.26 },
  { elements: formulaElements('Fe Si O3'), massShare: 0.14 },
  { elements: formulaElements('Fe3 O4'), massShare: 0.10 },
]);
export const EL_SANDSTONE = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.84 },
  { elements: formulaElements('K Al Si3 O8'), massShare: 0.08 },
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.05 },
  { elements: formulaElements('Fe2 O3'), massShare: 0.03 },
]);
export const EL_SHALE = mixElementShares([
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.52 },
  { elements: formulaElements('Si O2'), massShare: 0.28 },
  { elements: formulaElements('Mg3 Fe2 Al2 Si3 O18 H8'), massShare: 0.14 },
  { elements: formulaElements('C50 H55 N4 O22'), massShare: 0.06 },
]);
export const EL_SOIL = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.48 },
  { elements: formulaElements('K Al3 Si3 O12 H2'), massShare: 0.34 },
  { elements: formulaElements('Fe O2 H'), massShare: 0.08 },
  { elements: formulaElements('C50 H55 N4 O22'), massShare: 0.10 },
]);
export const EL_CELLULOSE = formulaElements('C6 H10 O5');
export const EL_LEAF = mixElementShares([
  { elements: formulaElements('H2 O'), massShare: 0.72 },
  { elements: EL_CELLULOSE, massShare: 0.26 },
  { elements: formulaElements('C55 H72 Mg N4 O5'), massShare: 0.02 },
]);
export const EL_KERATIN = formulaElements('C44 H70 N12 O14 S');
export const EL_SODA_GLASS = mixElementShares([
  { elements: formulaElements('Si O2'), massShare: 0.73 },
  { elements: formulaElements('Na2 O'), massShare: 0.14 },
  { elements: formulaElements('Ca O'), massShare: 0.10 },
  { elements: formulaElements('Mg O'), massShare: 0.03 },
]);
export const EL_FIRED_CLAY = mixElementShares([
  { elements: formulaElements('Al2 Si2 O7'), massShare: 0.62 },
  { elements: formulaElements('Si O2'), massShare: 0.30 },
  { elements: formulaElements('Fe2 O3'), massShare: 0.08 },
]);
export const EL_LIME_MORTAR = mixElementShares([
  { elements: formulaElements('Ca C O3'), massShare: 0.35 },
  { elements: formulaElements('Si O2'), massShare: 0.65 },
]);
export const EL_CONCRETE = mixElementShares([
  { elements: formulaElements('Ca3 Si2 O9 H4'), massShare: 0.32 },
  { elements: formulaElements('Si O2'), massShare: 0.68 },
]);
export const EL_STEEL = mixElementShares([
  { elements: formulaElements('Fe'), massShare: 0.992 },
  { elements: formulaElements('C'), massShare: 0.008 },
]);
export const EL_PAINT_ZINC = mixElementShares([
  { elements: formulaElements('Zn O'), massShare: 0.55 },
  { elements: formulaElements('C10 H16 O4'), massShare: 0.45 },
]);
export const EL_PAINT_LEAD = mixElementShares([
  { elements: formulaElements('Pb3 O4'), massShare: 0.65 },
  { elements: formulaElements('C18 H30 O2'), massShare: 0.35 },
]);
export const EL_PAINT_ORG = formulaElements('C12 H18 O4');
