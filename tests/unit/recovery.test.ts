import { describe, expect, it } from 'vitest';
import { AREA_STEP, LEAST_AREA, UNSAFE_DAYS, forgetUnsafe, MAX_RECOVERY_RELOADS, RELOAD_WINDOW_MS, allowReload, deviceSignature, keepState, markUnsafe, safeArea, takeState } from '../../src/photometric/gpu/recovery';
import { viewport } from '../../src/photometric/gpu/context';

function store() {
  const map = new Map<string, string>();
  return {getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k)};
}

describe('device recovery', () => {
  it('learns a smaller safe area per device and build after an unexplained loss, for a few days', () => {
    const local = store(), day = 86_400_000, t = 1e12;
    const phone = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 402, height: 874}, 3, 'v1');
    const next = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 402, height: 874}, 3, 'v2');
    expect(safeArea(phone, local, t)).toBeNull();
    const native = 1206 * 1980;
    expect(markUnsafe(phone, native, local, t)).toBe(Math.floor(native / AREA_STEP));
    // Only ever smaller, down to a floor.
    expect(markUnsafe(phone, native * 4, local, t)).toBe(Math.floor(native / AREA_STEP));
    for (let i = 0; i < 9; i++) markUnsafe(phone, safeArea(phone, local, t)!, local, t);
    expect(safeArea(phone, local, t)).toBe(LEAST_AREA);
    expect(safeArea(phone, local, t + (UNSAFE_DAYS + 1) * day)).toBeNull();
    // A new build starts afresh, and what it learns replaces the old.
    expect(safeArea(next, local, t)).toBeNull();
    markUnsafe(next, native, local, t);
    expect(safeArea(phone, local, t)).toBeNull();
    // The viewport keeps the aspect and fits the area.
    const limits = {maxTextureDimension2D: 16384, maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 1 << 30} as GPUSupportedLimits;
    const size = viewport(1206, 1980, limits, 0, safeArea(next, local, t)!);
    expect(size.width * size.height).toBeLessThanOrEqual(native / AREA_STEP);
    expect(size.width / size.height).toBeCloseTo(1206 / 1980, 2);
    expect(viewport(1206, 1980, limits, 0)).toEqual({width: 1206, height: 1980});
    forgetUnsafe(next, local);
    expect(safeArea(next, local, t)).toBeNull();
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
