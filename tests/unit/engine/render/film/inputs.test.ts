import { expect, it, vi } from 'vitest';
import { InputSnapshot } from '../../../../../src/session/views/input-snapshot';
import { filmSceneKey } from '../../../../../src/engine/render/film/scene-key';
import { twoSuns } from '../../../../../src/engine/simulate/worlds/scene';

it('serializes once until a nested setting changes, including edits in place', () => {
  const key = new InputSnapshot(), value = {a: [2, {x: 1}]};
  const spy = vi.spyOn(JSON, 'stringify');
  try {
    const first = key.json(value), again = key.json({a: [2, {x: 1}]});
    value.a[0] = 3;
    const next = key.json(value);
    expect(spy.mock.calls.filter(call => call[0] === value || call[0] && typeof call[0] === 'object' && 'a' in call[0])).toHaveLength(2);
    expect(first).toBe(again); expect(next).not.toBe(first);
  } finally { spy.mockRestore(); }
});

it('reuses film light until the view, clock, drawn parts or device changes', () => {
  const snapshot = new InputSnapshot(), body = { scene: twoSuns(), parts: 'sun' };
  const obs = { filmDevice: 'instant', filmDevelopmentMin: 5 };
  const key = (view = 'first') => filmSceneKey(snapshot, view, body, {}, obs, false);
  const first = key(), value = snapshot.value;
  expect(key()).toBe(first);
  expect(snapshot.value).toBe(value);
  obs.filmDevelopmentMin++;
  expect(key()).toBe(first);
  expect(key('another')).not.toBe(first);
  body.scene.time++;
  const later = key();
  expect(later).not.toBe(first);
  body.parts = 'sun+rings';
  const rings = key();
  expect(rings).not.toBe(later);
  obs.filmDevice = 'portra';
  expect(key()).not.toBe(rings);
});
