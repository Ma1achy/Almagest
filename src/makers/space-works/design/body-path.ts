import type { NumberHandle, SpaceWantTag } from './bases';

function freezeInPlace<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      freezeInPlace(child);
    }
  }
  return value;
}

export function deepFreezeClone<T>(value: T): T {
  const cloned = structuredClone(value);
  return freezeInPlace(cloned);
}

export function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>;
  }
  return {};
}

export function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export function readBodyPath(body: Readonly<Record<string, unknown>>, path: string): unknown {
  const steps = path.split('.');
  let cur: unknown = body;
  for (const step of steps) {
    if (cur === null || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[step];
  }
  return cur;
}

export function writeBodyPath(
  body: Readonly<Record<string, unknown>>,
  path: string,
  nextValue: unknown,
): Record<string, unknown> {
  const root = structuredClone(body) as Record<string, unknown>;
  const steps = path.split('.');
  let cur: Record<string, unknown> = root;
  for (let i = 0; i < steps.length - 1; i++) {
    const key = steps[i]!;
    const existing = cur[key];
    if (existing === null || typeof existing !== 'object' || Array.isArray(existing)) {
      const fresh: Record<string, unknown> = {};
      cur[key] = fresh;
      cur = fresh;
    } else {
      cur = existing as Record<string, unknown>;
    }
  }
  const leaf = steps[steps.length - 1]!;
  cur[leaf] = structuredClone(nextValue);
  return root;
}

export function collectNumericHandles(
  record: Readonly<Record<string, unknown>>,
  prefixes: readonly string[],
): Record<string, NumberHandle> {
  const out: Record<string, NumberHandle> = {};
  for (const prefix of prefixes) {
    const sub = asRecord(record[prefix]);
    for (const [key, val] of Object.entries(sub)) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        const path = `${prefix}.${key}`;
        const isRatio = key === 'cell' || key === 'shade' || key === 'worn';
        const isTemp = key === 'trad' || key === 'sink';
        const lo = isRatio ? Math.max(0.02, val * 0.6) : isTemp ? Math.max(40, val * 0.85) : val * 0.65;
        const hi = isRatio ? Math.min(0.95, val * 1.35) : isTemp ? val * 1.25 : val * 1.55;
        if (hi > lo) {
          out[path] = {
            range: [lo, hi],
            scale: hi / Math.max(lo, 1e-9) > 8 ? 'log' : 'linear',
          };
        }
      }
    }
  }
  return out;
}

export function wantsForBaseRecord(id: string, kind: string, summary: string): readonly SpaceWantTag[] {
  const text = `${id} ${kind} ${summary}`.toLowerCase();
  const tags = new Set<SpaceWantTag>();
  if (text.includes('ring') && (text.includes('5 000') || text.includes('great'))) {
    tags.add('live');
    tags.add('gather-light');
  }
  if (text.includes('farm') || text.includes('valley') || text.includes('green')) tags.add('grow');
  if (text.includes('depot') || text.includes('cycler') || text.includes('ship') || text.includes('thrower')) tags.add('carry');
  if (text.includes('mirror') || text.includes('sun') || text.includes('light')) tags.add('gather-light');
  if (text.includes('pole') || text.includes('mine') || text.includes('stone') || text.includes('bag')) tags.add('mine');
  if (text.includes('dish') || text.includes('watch')) tags.add('watch');
  if (tags.size === 0 || text.includes('station') || text.includes('drum') || text.includes('city') || text.includes('wheel')) {
    tags.add('live');
  }
  return [...tags];
}
