import { expect, it } from 'vitest';
import { installLook } from '../../../../../../src/engine/render/camera/graph/observe';
import type { LookId } from '../../../../../../src/engine/render/camera/graph/looks';
import { systemOf } from '../../../../../../src/session/worlds/scenes';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import { lookOf } from '../../../../../../src/ui/drawing/scene-look';

const made = (look: LookId) => { const o = { distanceMpc: 7 } as ObsState; installLook(o, look); return o; };
it('opens the first Earth in the look of its old pictures, and other scenes as they were', () => {
  for (const id of ['low-orbit', 'low-orbit-far', 'globe-full', 'plane']) expect(systemOf(id)!.seenIn).toBe('eye'); expect(systemOf('mars-globe')!.seenIn).toBeUndefined();
});
it('gives back the look that was there before', () => {
  const a = made('gallery'), first = lookOf('eye', a, null); expect(first.obs!.look).toBe('eye'); expect(first.obs!.distanceMpc).toBe(7); expect(a.look).toBe('gallery');
  const next = lookOf('eye', first.obs!, first.lent); expect(next.obs).toBeNull(); const out = lookOf(undefined, first.obs!, next.lent); expect(out.obs!.look).toBe('gallery'); expect(out.lent).toBeNull();
});
it('leaves a look alone that was chosen by hand, or that nobody asked to change', () => {
  const first = lookOf('eye', made('gallery'), null); expect(lookOf(undefined, made('night'), first.lent)).toEqual({ obs: null, lent: null }); expect(lookOf(undefined, made('gallery'), null)).toEqual({ obs: null, lent: null });
});
