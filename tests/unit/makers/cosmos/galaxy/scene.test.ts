import { describe } from 'vitest';
import { checkComposition } from './scene/composition';
import { checkDeformation } from './scene/deformation';

describe('N galaxies, one system: GalaxySpec progenitors placed by deformation maps', () => {
  checkComposition();
  checkDeformation();
});
