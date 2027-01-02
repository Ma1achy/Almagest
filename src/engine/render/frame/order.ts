import { failed, succeeded, type Result } from '../../../core/result';
import type { Guest, Host, HostFault } from './hosts';

export const SURFACE_HITS = Symbol('surface hits');
type Opened<F> = { readonly host: Host<F>; readonly guest: Guest<F> };

export function hostAccess<F>(host: Host<F>): { reads: readonly PropertyKey[]; writes: readonly PropertyKey[] } {
  return {
    reads: host.needs,
    writes: [...host.writes ?? [], ...host.encodeSurfaceHits && !host.marksHits ? [SURFACE_HITS] : []],
  };
}

export const resourceName = (resource: PropertyKey) => typeof resource === 'symbol' ? resource.description ?? String(resource) : String(resource);

export function orderHosts<F>(opened: readonly Opened<F>[]): Result<Opened<F>[], HostFault> {
  const waiting = opened.map(part => ({ part, ...hostAccess(part.host) }));
  const ordered: Opened<F>[] = [];
  while (waiting.length) {
    const next = waiting.findIndex(reader => !waiting.some(writer => writer !== reader &&
      writer.writes.some(target => reader.reads.includes(target))));
    if (next < 0) {
      const hosts = waiting.map(({ part }) => part.host.name);
      return failed({ kind: 'pass-dependencies', hosts,
        message: 'The picture pass dependencies form a cycle. Check the resources for ' + hosts.join(', ') + '.' });
    }
    ordered.push(waiting.splice(next, 1)[0]!.part);
  }
  return succeeded(ordered);
}
