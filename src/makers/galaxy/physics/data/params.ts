import gas from './gas/parameters.json';
import clouds from './gas/clouds.json';
import galaxy from './galaxy-priors.json';

export const sources = [gas, clouds, galaxy];
const entries = { ...gas.params, ...clouds.params, ...galaxy.params };
type Entries = typeof entries;

function freeze<T>(v: T): T {
  if (Array.isArray(v)) v.forEach(freeze);
  return Object.freeze(v);
}

export function provenance<K extends keyof Entries>(key: K) {
  return entries[key];
}

export const params = Object.freeze(Object.fromEntries(
  Object.entries(entries).map(([k, p]) => [k, freeze(p.value)])
)) as { readonly [K in keyof Entries]: Entries[K]['value'] };
