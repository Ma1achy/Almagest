import { attempt } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import type { Recovery } from '../../engine/render/gpu/recovery/restore';

export function recovery(store: Storage | undefined): Recovery {
  const tab = attempt(() => globalThis.sessionStorage, cause => ({ kind: 'tab', cause } as const));
  if (!tab.ok) noteFault('Graphics settings cannot be kept for this tab', String(tab.error.cause));
  return { store: store ?? null, tab: tab.ok ? tab.value ?? null : null, unixMs: () => Date.now(), nowMs: () => performance.now() };
}
