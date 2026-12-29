import { describe, expect, it } from 'vitest';
import { AREA_STEP, MAX_RECOVERY_RELOADS, RELOAD_WINDOW_MS, allowReload, deviceSignature, keepState, markUnsafe, safeArea, takeState } from '../../src/photometric/gpu/recovery';
import { viewport } from '../../src/photometric/gpu/context';

function store() {
  const map = new Map<string, string>();
  return {getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k)};
}

describe('device recovery', () => {
  it('learns a smaller safe area per device and build after an unexplained loss', () => {
    const local = store();
    const phone = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 402, height: 874}, 3, 'v1');
    const next = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 402, height: 874}, 3, 'v2');
    expect(safeArea(phone, local)).toBeNull();
    const native = 1206 * 1980;
    expect(markUnsafe(phone, native, local)).toBe(Math.floor(native / AREA_STEP));
    // Only ever smaller.
    expect(markUnsafe(phone, native * 4, local)).toBe(Math.floor(native / AREA_STEP));
    expect(safeArea(phone, local)).toBe(Math.floor(native / AREA_STEP));
    // A new build relearns.
    expect(safeArea(next, local)).toBeNull();
    // The viewport keeps the aspect and fits the area.
    const limits = {maxTextureDimension2D: 16384, maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 1 << 30} as GPUSupportedLimits;
    const size = viewport(1206, 1980, limits, 0, safeArea(phone, local)!);
    expect(size.width * size.height).toBeLessThanOrEqual(native / AREA_STEP);
    expect(size.width / size.height).toBeCloseTo(1206 / 1980, 2);
    expect(viewport(1206, 1980, limits, 0)).toEqual({width: 1206, height: 1980});
  });

  it('bounds recovery reloads in a window and hands the view to the next page once', () => {
    const session = store();
    const t = 1_000_000;
    for (let i = 0; i < MAX_RECOVERY_RELOADS; i++) expect(allowReload(t + i, session)).toBe(true);
    expect(allowReload(t + 10, session)).toBe(false);
    // The window runs from the last reload: a loop keeps it open.
    expect(allowReload(t + MAX_RECOVERY_RELOADS + RELOAD_WINDOW_MS, session)).toBe(true);
    keepState('#state=abc', session);
    expect(takeState(session)).toBe('#state=abc');
    expect(takeState(session)).toBeNull();
  });
});
