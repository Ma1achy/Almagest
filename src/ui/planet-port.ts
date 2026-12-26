import { work } from '../engine/work';
import { planetPlan, tellMap } from '../kinds/planet/requests';
import type { GroundPort } from './maps-near';
import type { MarkPort } from './places-near';
import type { Ground } from '../kinds/planet/maps/ground';
import type { Landmark } from '../kinds/planet/land/landmarks';

export function groundPort(failed: () => void): GroundPort | null {
  if (typeof Worker === 'undefined') return null;
  const controller = new AbortController();
  return {
    onmessage: null,
    postMessage({ id, ground: { map, ...surface } }) {
      const jobs = work();
      tellMap(jobs, map);
      jobs.request<{ ground: Ground }>(planetPlan, 'ground', surface, 'sheet', controller.signal).then(
        ({ ground }) => this.onmessage?.({ data: { id, ground, globe: map?.globe } }), failed);
    },
    terminate: () => controller.abort(),
  };
}

export function markPort(failed: () => void): MarkPort | null {
  if (typeof Worker === 'undefined') return null;
  const controller = new AbortController();
  return {
    onmessage: null,
    postMessage({ id, marks: { map, ...surface } }) {
      const jobs = work();
      tellMap(jobs, map);
      jobs.request<{ marks: Landmark[] }>(planetPlan, 'marks', surface, 'marked', controller.signal).then(
        ({ marks }) => this.onmessage?.({ data: { id, marks } }), failed);
    },
    terminate: () => controller.abort(),
  };
}
