import { universeFrame } from '../../src/core/frames';
import { WebTree } from '../../src/engine/web-tree';
import { OpenGalaxies } from '../../src/session/bare/galaxies';
import { OpenUniverse } from '../../src/session/bare/universe';
import { openCatalogue } from '../../src/universe/catalogue';

export function openWeb() {
  const root = universeFrame();
  return new OpenUniverse({ tree: new WebTree(), space: { frame: root, cell: [0, 0, 0] } }, new OpenGalaxies(openCatalogue(), root));
}
