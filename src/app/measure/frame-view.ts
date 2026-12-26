import { picture } from '../../engine/debug-picture';
import type { Reading } from '../../engine/inspect-view';
import { FrameResources } from './frame-resources';
import { framePair } from './frame-pair';
import { Tap } from './tap';
import { reuseBetween } from './reuse';
import type { RendererOwner } from '../../engine/renderer-owner';

const recording = new WeakSet<GPUDevice>();

export async function frameView(renderer: RendererOwner, dirty: () => void, id: string): Promise<Reading> {
  const device = renderer.device;
  if (!device) throw new RangeError('Frame passes are not in yet');
  if (recording.has(device)) throw new RangeError('A frame reading is already running');
  const tap = new Tap(device, { resources: new FrameResources() });
  recording.add(device);
  try {
    const frames: RendererOwner['reuse'][] = [];
    const book = await framePair(tap, async () => {
      dirty();
      await new Promise(resolve => requestAnimationFrame(resolve));
      await device.queue.onSubmittedWorkDone();
      frames.push(renderer.reuse);
    });
    const details = { ...book, reuse: reuseBetween(frames[0]!, frames[1]!) };
    const passes = id === 'passes';
    const rows = passes ? details.passes : details.repeated;
    if (!rows.length) throw new RangeError(passes ? 'Frame passes are not in yet' : 'No repeated buffer uploads seen');
    const values = Float64Array.from(rows.map(r => r.bytes));
    const note = passes ? 'In pass order. Groups bound before capture may be missing. The bench records from startup.' :
      'In upload order. Identical bytes sent to the same buffer range in consecutive frames.';
    return { image: picture(id, 1, rows.length, values), note, details };
  } finally { tap.remove(); recording.delete(device); }
}
