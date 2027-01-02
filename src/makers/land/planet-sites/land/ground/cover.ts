import type { Exposure } from '../../../terrain/landforms/erosion/deposits';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { PlaceMatterRecord } from '../../../minerals/place';
import { conditions, SPOT, type Spot } from '../../../terrain/history/conditions';
import { bareYears, historyOf, live, wearRate } from '../../../terrain/history';
import { palette } from '../../../terrain/history/operators';
import { STONES, type Stone } from '../../../terrain/history/stone';
import type { World } from '../../../terrain/history/world';

export function coverOf(world: World, material: PlaceMatterRecord, heightM: number, slope: number, local?: Partial<Spot>):
  Answer<Exposure> {
  const shares: Readonly<Record<string, number | undefined>> = material.minerals;
  let rock: Stone | undefined, best = 0;
  for (const stone of Object.values(STONES)) {
    const overlap = Object.entries(stone.of).reduce((sum, [id, share]) => sum + Math.min(share, shares[id] ?? 0), 0);
    if (overlap > best) { rock = stone; best = overlap; }
  }
  if (!rock) return failed({ kind: 'part-not-in-yet', what: 'weathering of ' + material.rockId });
  const spot = { ...SPOT, z: heightM, slope, ...local };
  const weather = conditions(world, spot, rock.rho);
  const rate = wearRate(world, weather, rock, slope);
  const years = bareYears(world, rate.sum);
  const state = live(world, rock, spot, historyOf(world, rock, years), palette(world, rock));
  return succeeded({ rock, state, weather, rate });
}
