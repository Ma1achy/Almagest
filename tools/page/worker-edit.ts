type Registry = typeof import('../../src/kinds/world');
type Placement = typeof import('../../src/engine/place');

export async function workerEdit(stamp: number) {
  const src = new URL(import.meta.env.BASE_URL + 'src/', self.location.origin);
  const load = <T>(path: string): Promise<T> => import(/* @vite-ignore */ new URL(path + '.ts?t=' + stamp, src).href);
  const [{ WORLD_KINDS }, { placing }] = await Promise.all([load<Registry>('kinds/world'), load<Placement>('engine/place')]);
  return { KINDS: WORLD_KINDS, placing };
}
