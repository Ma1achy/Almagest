import { describe, expect, it } from 'vitest';
import { AREA_STEP, LEAST_AREA, UNSAFE_DAYS, forgetUnsafe, MAX_RECOVERY_RELOADS, RELOAD_WINDOW_MS, allowReload, deviceSignature, keepState, markUnsafe, safeArea, takeState } from '../../../../src/engine/gpu/recovery';
import { browserOf } from '../../../../src/core/browser';
import { viewport } from '../../../../src/engine/gpu/context';

function store() {
  const map = new Map<string, string>();
  return {getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k)};
}

describe('device recovery', () => {
  it('learns a smaller safe area per device after an unexplained loss, for a few days and every build in them', () => {
    const local = store(), day = 86_400_000, t = 1e12;
    const phone = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 402, height: 874}, 3);
    const next = deviceSignature({vendor: 'apple', architecture: 'apple'}, {width: 1512, height: 982}, 2);
    expect(safeArea(phone, local, t)).toBeNull();
    const native = 1206 * 1980;
    expect(markUnsafe(phone, native, local, t)).toBe(Math.floor(native / AREA_STEP));
    // Only ever smaller, down to a floor.
    expect(markUnsafe(phone, native * 4, local, t)).toBe(Math.floor(native / AREA_STEP));
    for (let i = 0; i < 9; i++) markUnsafe(phone, safeArea(phone, local, t)!, local, t);
    expect(safeArea(phone, local, t)).toBe(LEAST_AREA);
    expect(safeArea(phone, local, t + (UNSAFE_DAYS + 1) * day)).toBeNull();
    // Another screen starts afresh, and what it learns replaces the old.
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

  it('begins the next visit at full size after one loss, and smaller after two', () => {
    const kept = store(), one = store(), two = store(), t = 1e12, who = 'a card';
    const first = markUnsafe(who, 4e6, kept, t, one);
    expect(safeArea(who, kept, t, one)).toBe(first); expect(safeArea(who, kept, t, two)).toBeNull();
    // Lost there as well: from the size it had, not from the one before.
    const again = markUnsafe(who, 4e6, kept, t, two); expect(again).toBe(first);
    expect(safeArea(who, kept, t, store())).toBe(again);
    expect(safeArea(who, kept, t + (UNSAFE_DAYS + 1) * 86_400_000, store())).toBeNull();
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

  it('knows Chromium and WebKit by what they say, not by the name alone', () => {
    const of = (tail: string) => browserOf(`Mozilla/5.0 (X) AppleWebKit/537.36 (KHTML, like Gecko) ${tail}`);
    expect(of('Chrome/148.0.0.0 Safari/537.36')).toEqual({ name: 'Chrome', chromium: true, webkit: false });
    expect(of('Chrome/148.0.0.0 Safari/537.36 Edg/148.0')).toEqual({ name: 'Edge', chromium: true, webkit: false });
    expect(of('Chrome/148.0.0.0 Safari/537.36 OPR/120.0')).toEqual({ name: 'Opera', chromium: true, webkit: false });
    expect(of('Version/26.0 Safari/605.1.15')).toEqual({ name: 'Safari', chromium: false, webkit: true });
    expect(of('CriOS/148.0 Mobile/15E148 Safari/604.1')).toEqual({ name: 'Chrome', chromium: false, webkit: true });
    expect(browserOf('Mozilla/5.0 (X; rv:150.0) Gecko/20100101 Firefox/150.0')).toEqual({ name: 'Firefox', chromium: false, webkit: false });
    expect(browserOf('')).toEqual({ name: '', chromium: false, webkit: false });
  });
});
