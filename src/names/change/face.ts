import { succeeded } from '../../core/result';
import type { Face } from '../../universe/address/faces';
import type { Changes } from './gives';
import type { UniverseChanges } from './updates';

export function changesFace(store: UniverseChanges): Required<Face<Changes>> {
  return {
    async of({ address }) {
      const { records, tiles, tile } = store.atAddress(address);
      const values = new Map(records.filter(record => record.op === 'set').map(record => [record.field, record.value]));
      return succeeded({
        version: store.version,
        state: store.state,
        stateHere: store.stateAt(address),
        tileDates: Array.from(tiles.values(), ({ since }) => since === undefined ? undefined : BigInt(since)),
        records,
        placements: store.placementsAt(address),
        value: key => values.get(key),
        tile: (face, level, i, j) => tile({ face, level, i, j }),
      });
    },
    moved: hear => store.moved(hear),
  };
}
