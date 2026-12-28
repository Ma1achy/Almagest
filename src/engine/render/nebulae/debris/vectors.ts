import { finite3 } from '../../../../core/math/geometry/finite3';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/population';
import type { Vector3 } from '../types';

type JsonRow<T> = T extends Vector3 ? number[] : { [K in keyof T]: JsonRow<T[K]> };

function valid(row: JsonRow<Shell>): row is Shell {
  const { slope, cloud, cavity, neighbour, lopsided, jets } = row.around;
  return finite3(row.centre) && finite3(row.field) && finite3(row.axis)
    && (!slope || finite3(slope.dir)) && (!cloud || finite3(cloud.at))
    && (!cavity || finite3(cavity.at) && finite3(cavity.axis))
    && (!neighbour || finite3(neighbour.at)) && (!lopsided || finite3(lopsided))
    && (!jets || finite3(jets.axis));
}

export function shellRows(rows: JsonRow<Shell>[]): Result<Shell[], { kind: 'invalid-shell-vector'; id: string }> {
  const out: Shell[] = [];
  for (const row of rows) {
    if (!valid(row)) return failed({ kind: 'invalid-shell-vector', id: row.id });
    out.push(row);
  }
  return succeeded(out);
}
