import { type Vec3 } from '../../../../../../../core/physics/frames/coordinates';
import { succeeded } from '../../../../../../../core/result';
import type { Answer, Take, PlaceAsked } from '../../../../../../../universe/address/faces';
import type { GalaxyLaws } from '../../../../laws/face';
import type { UniverseAsked } from '../../../../../../../universe/address/faces';
import type { Moment } from '../../../../../../../universe/time/clock';
import { galaxyAt } from '../../../../laws/place';
import { stellarCell } from '../../../../scene/stellar/cell';
import { inGalaxy, inKiloparsecs, reading } from '../../../../physics/reading';
import type { StarTree, StellarBranches, TreeStar } from '../../gives';
import { neighbours } from './lookup';

interface Neighbour { address: string; atPc: Vec3; gasPerCm3: number }

type OpenField = (laws: GalaxyLaws, how: UniverseAsked['how'], moment: Moment, seed: number) => Promise<Answer<{ unitPc: number; branches(): Answer<StellarBranches> }>>;

export function treeOfStars(take: Take, { seed, how }: UniverseAsked, openField: OpenField) {
  const galaxies = inGalaxy(take, laws => succeeded(laws));
  async function of(asked: PlaceAsked): Promise<Answer<StarTree>> {
    const home = await galaxies.of(asked);
    if (!home.ok) return home;
    const laws = home.value, { moment } = asked;
    const opened = await openField(laws, how, moment, seed);
    if (!opened.ok) return opened;
    const members = opened.value;
    const result = members.branches();
    if (!result.ok) return result;
    const branches = result.value;
    const { cells, clusters } = branches;
    function neighbour(star: TreeStar): Answer<Neighbour> {
      const point = reading(galaxyAt(laws, inKiloparsecs(star.atPc), moment));
      if (!point.ok) return point;
      return succeeded({ address: star.address, atPc: star.atPc, gasPerCm3: point.value.gas.hydrogenCm3 });
    }
    const tree = {
      branches,
      near: (middlePc: Vec3, radiusPc: number, most: number) => neighbours(cells, clusters, middlePc, radiusPc, most, members.unitPc),
      starsPerPc3(atPc: Vec3, cellPc: number) {
        const sample = stellarCell(laws, moment, atPc, cellPc);
        return sample.ok ? succeeded(sample.value.starsPerPc3) : sample;
      },
      starLife: {
        locate(address: string) {
          const star = branches.star(address);
          return star.ok ? neighbour(star.value) : star;
        },
        within(middlePc: Vec3, radiusPc: number) {
          const result: Neighbour[] = [];
          for (const star of neighbours(cells, clusters, middlePc, radiusPc, Infinity, members.unitPc)) {
            const row = neighbour(star);
            if (!row.ok) return row;
            result.push(row.value);
          }
          return succeeded(result);
        },
      },
    };
    return succeeded(tree);
  }
  return { of };
}
