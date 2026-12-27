import { noteFault } from '../../core/spawn';
import { Setbacks } from '../../engine/setbacks';

export async function untilLoaded<T>(what: string, load: () => Promise<T>): Promise<T> {
  const setbacks = new Setbacks();
  for (;;) {
    try { return await load(); }
    catch (why) {
      noteFault(`${what} did not load`, String(why));
      await new Promise(due => setTimeout(due, setbacks.add(what, String(why))));
    }
  }
}
