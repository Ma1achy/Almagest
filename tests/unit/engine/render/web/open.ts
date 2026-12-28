import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { OpenGalaxies } from '../../../../../src/session/galaxy/galaxies';
import { OpenUniverse } from '../../../../../src/session/world';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';

export function openWeb() {
  const root = universeFrame();
  return new OpenUniverse({ tree: new WebTree(), space: { frame: root, cell: [0, 0, 0] } }, new OpenGalaxies(openCatalogue(), root));
}
