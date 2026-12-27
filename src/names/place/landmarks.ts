/** Names of the landmarks of one world, all from one theme, as mapmakers do: the law of the first names, on the places the ground really has. */
import type { Landmark, MarkKind } from '../../kinds/planet/land/made/landmarks';
import { mix } from '../mix';
import { SIDES, THEMES } from '../words';

const said = (kind: MarkKind, t: string, odd: boolean) => kind === 'peak' ? `Mount ${t}` : kind === 'sea' ? odd ? `Sea of ${t}` : `${t} Sea` : `${t} ${kind[0]!.toUpperCase()}${kind.slice(1)}`;
/** `star`: the seed of the star; `body`: the id of the world in its system. The same for all who look. */
export function landmarkNames(universe: number, star: number, body: string, marks: readonly Landmark[]): string[] {
  const lo = mix(universe, star % 4294967296, Math.floor(star / 4294967296), ...[...body].map(c => c.charCodeAt(0))), hi = mix(lo, 77), keys = Object.keys(THEMES), list = THEMES[keys[mix(lo, 500) % keys.length]!]!;
  const order = list.map((_, i) => i).sort((a, b) => mix(lo, a) - mix(lo, b));
  return marks.map((m, i) => said(m.kind, `${i < list.length ? '' : `${SIDES[mix(hi, i) % SIDES.length]!} `}${list[order[i % list.length]!]!}`, !!(mix(lo, i) & 1)));
}
