import { searchCatalogueHere } from '../../universe/catalogue/here';
import { serveSearch, type ToSearch } from '../service';

interface SearchScope {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: { data: ToSearch }) => void) | null;
}
function isSearchScope(scope: unknown): scope is SearchScope {
  return typeof scope === 'object' && scope !== null
    && !('document' in scope)
    && 'postMessage' in scope && typeof scope.postMessage === 'function';
}
const scope: unknown = typeof self === 'undefined' ? undefined : self;
if (isSearchScope(scope)) {
  const here = scope;
  searchCatalogueHere();
  const answer = serveSearch(m => {
    const p = m.page;
    here.postMessage(m, p ? [p.positions.buffer, p.values.buffer, p.rgba.buffer] : []);
  });
  here.onmessage = e => {
    answer(e.data).catch((x: unknown) => {
      const id = (e.data as { id?: number } | null)?.id ?? 0;
      here.postMessage({ id, hits: [], done: true, error: x instanceof Error ? x.message : String(x) });
    });
  };
}
