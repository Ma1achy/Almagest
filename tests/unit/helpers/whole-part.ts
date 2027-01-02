import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import type { FlatFrame, Host } from '../../../src/engine/render/frame/hosts';

// source: later.ts, a part stands in its place until it is asked for; this asks for it as the page does once its first picture is out
export async function wholePart(part: Host<FlatFrame>): Promise<Host<FlatFrame>> {
  const open = part.comes?.({ scene: new FlatScene() } as unknown as FlatFrame, true, false);
  return open ? open() : part;
}
