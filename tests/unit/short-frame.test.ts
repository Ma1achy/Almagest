// A frame that only develops kept light again, or shows dark matter alone, has an encoder of its own: what the frame before left behind would finish that frame's a second time.
import { expect, it } from 'vitest';
import { Faults } from '../../src/engine/gpu/faults';
import { unrefinedCounts } from '../../src/engine/contents';
import { RenderResources } from '../../src/engine/renderer';

function world() {
  const submitted: string[][] = [];
  class Encoder {
    private over = false; private readonly passes: string[] = [];
    beginRenderPass(d: { label: string }) { if (this.over) throw new Error('Command encoding already finished'); this.passes.push(d.label); return { end() {} }; }
    finish() { if (this.over) throw new Error('Command encoding already finished'); this.over = true; return this.passes; }
  }
  const device = { createCommandEncoder: () => new Encoder(), queue: { submit: (list: string[][]) => { submitted.push(...list); } } };
  const old = new Encoder(); old.finish();
  const stale = () => { old.finish(); }, faults = new Faults(() => {}, () => 0);
  const frameCtx = { guard: { skips: () => false, run: () => stale() }, cut: stale, between: stale, telescope: { scene: null } } as { guard: { run(name: string, f: () => void): void }; cut?: unknown; between?: () => void; tsOn?: boolean };
  const r = Object.assign(Object.create(RenderResources.prototype), { device, frameCtx, owner: { faults }, lease: { scope: (_: string, run: () => unknown) => run() }, hierarchy: { maxBlocks: 1 }, currentBaseStarCount: 0,
    film: { reprocess: (enc: Encoder) => { enc.beginRenderPass({ label: 'film' }).end(); } }, filmTimestamps: () => undefined }) as { encodeDarkFrame(): { enc: Encoder }; encodeDetectorFrame(...a: unknown[]): { enc: Encoder } };
  return { r, frameCtx, submitted, faults, device };
}
const kinds = { 'develops kept light': (r: ReturnType<typeof world>['r']) => r.encodeDetectorFrame({ hierarchy: {}, starfield: {}, activeSplatCount: 0 }, () => null, false, {}), 'shows dark matter alone': (r: ReturnType<typeof world>['r']) => r.encodeDarkFrame() };
it('counts base rows alone without refinement and draws none for dark matter alone', () => {
  const { hierarchy, starfield } = unrefinedCounts(27, 1, 12);
  expect(hierarchy).toMatchObject({ activeL0: 27, activeL1: 0, activeL2: 0, maxBlocks: 1, spawnsThisFrame: 0 });
  expect(starfield).toMatchObject({ baseStarCount: 12, dynamicPrimCount: 0 });
  const { r } = world();
  Object.assign(r, { currentBaseStarCount: 12 });
  expect(r.encodeDarkFrame()).toMatchObject({ activeSplatCount: 0, stats: { ...hierarchy, activeL0: 0 }, sfStats: starfield });
});

it.each(Object.entries(kinds))('a frame that %s takes a drawing after it, all in its own encoder', (_, encode) => {
  const { r, frameCtx, submitted, device } = world(), { enc } = encode(r);
  frameCtx.guard.run('drawn', () => { enc.beginRenderPass({ label: 'drawn, key' }).end(); frameCtx.between?.(); enc.beginRenderPass({ label: 'drawn page' }).end(); });
  device.queue.submit([enc.finish() as unknown as string[]]);
  expect(submitted.flat().slice(-2)).toEqual(['drawn, key', 'drawn page']); expect(submitted).toHaveLength(1);
});
