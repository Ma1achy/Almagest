import { lawful, LAWS, type Common, type Law, type LawKey } from '../universe/common';

export function lawValues(key: LawKey) {
  const law: Law = LAWS[key];
  return Math.round((law.most - law.least) / law.step) + 2;
}

export function lawStep(key: LawKey, how: Common) {
  const law = LAWS[key], value = how[key];
  return value === undefined ? 0 : 1 + Math.round((value - law.least) / law.step);
}

export function fromStep(key: LawKey, n: number) {
  const law = LAWS[key];
  return n ? lawful(key, law.least + (n - 1) * law.step) : law.usual;
}
