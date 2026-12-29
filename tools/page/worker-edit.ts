import { answer } from '../../src/engine/crew';
import type { JobSource } from '../../src/engine/jobs';
import { solidsOf } from '../../src/engine/solid/near';

type Registry = typeof import('../../src/kinds/index');
type Placement = typeof import('../../src/engine/place');

export async function workerEdit(stamp: number, others: readonly JobSource[]) {
  const src = new URL(import.meta.env.BASE_URL + 'src/', self.location.origin);
  const load = <T>(path: string): Promise<T> => import(/* @vite-ignore */ new URL(path + '.ts?t=' + stamp, src).href);
  const [{ KINDS }, { placing }] = await Promise.all([load<Registry>('kinds/index'), load<Placement>('engine/place')]);
  return answer([...KINDS, placing(KINDS), ...solidsOf(KINDS), ...others]);
}
