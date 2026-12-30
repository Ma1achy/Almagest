import { COVERS, type Cover } from '../region';
import type { Drawer } from '../view';

// source: water/view.ts earthLook cover constituents and exposed glacier ice
const soils: Record<Cover, string> = {
  soil: 'soil', mud: 'soil', silt: 'soil', sand: 'dune sand', gravel: 'gravel', debris: 'gravel',
  travertine: 'limestone', grass: 'leaves', forest: 'leaves', reed: 'leaves',
  snow: 'snow', ice: 'old ice', frost: 'dry ice', dark: 'basalt', foam: 'foam',
};

export function glacierCover(drawer: Pick<Drawer, 'names' | 'iceAt' | 'w' | 'crevasseM'>) {
  const rock = 'granite', exposed = 'blue ice';
  const names = [...new Set([rock, ...drawer.names.map(name => soils[name]), exposed])];
  const slots = drawer.names.map(name => names.indexOf(soils[name]));
  const fracture = names.indexOf(exposed);
  const shares = new Float64Array(names.length);
  function sample() {
    shares.fill(0);
    shares[0] = drawer.w[COVERS.length]!;
    for (const [i, slot] of slots.entries()) {
      const at = i === drawer.iceAt && drawer.crevasseM > 0 ? fracture : slot;
      shares[at]! += drawer.w[i]!;
    }
    return shares;
  }
  return { names, sample };
}
