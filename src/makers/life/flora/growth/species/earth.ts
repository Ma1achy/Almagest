import { broken } from '../../../../../core/result';
import type { Species } from '../grow';
import './varieties';
import { BUSHES, SPECIES } from './index';

// source: OURS, a place chooses among these and no others. Other files add the plants of ages, scenes and alien worlds to the same tables as they load, and a choice among all that a thread has loaded would give each thread a world of its own
export const EARTH_TREES = [
  'acacia', 'acai', 'alder', 'apple', 'ash', 'aspen', 'bamboo', 'banana', 'baobab', 'beech', 'birch', 'bog-spruce', 'cecropia', 'cherry',
  'cloud-laurel', 'cork-oak', 'cypress', 'dragon-tree', 'dwarf-pine', 'dwarf-spruce', 'eucalyptus', 'fan-palm', 'fig', 'fir', 'ginkgo', 'hawthorn',
  'joshua', 'juniper', 'kapok', 'larch', 'linden', 'low-juniper', 'mahogany', 'mangrove', 'maple',
  'monkey-puzzle', 'oak', 'old-fir', 'olive', 'palm', 'pine', 'plane', 'poplar', 'quiver-tree', 'redwood', 'rowan', 'saguaro', 'spruce',
  'stone-pine', 'swamp-cypress', 'tall-spruce', 'thorn-acacia', 'tree-fern', 'willow', 'yew',
] as const;
export const EARTH_BUSHES = [
  'arctic-willow', 'blackthorn', 'creosote', 'dog-rose', 'dwarf-birch', 'elder', 'gorse', 'hazel', 'holly', 'laurel-understory', 'lavender',
  'ocotillo', 'rhododendron', 'rosemary', 'sage', 'sea-buckthorn', 'tamarisk',
] as const;

const recordsOf = (names: readonly string[], all: Readonly<Record<string, Species>>): readonly Species[] => names.map(name => all[name] ?? broken(`There is no record of the plant '${name}'`));
// source: growth/species/index.ts, drawn for a red sun and for a heavy world
export const IMAGINED_TREES = ['dusk-spire', 'dusk-parasol', 'dusk-weeper', 'heavy-dome', 'heavy-cone'] as const;
export const earthTrees = recordsOf(EARTH_TREES, SPECIES), earthBushes = recordsOf(EARTH_BUSHES, BUSHES), imaginedTrees = recordsOf(IMAGINED_TREES, SPECIES);
