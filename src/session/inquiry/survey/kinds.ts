export interface LateKind { readonly kind: string; readonly count: number; readonly first: string }

export const lateKindOf = (name: string) => name.replace(/[ /](?:place-|[^ ]*\d).*$/, '').replace(/ \d+$/, '');

export function lateKinds(names: readonly string[]): LateKind[] {
  const kinds = new Map<string, { kind: string; count: number; first: string }>();
  for (const name of names) {
    const kind = lateKindOf(name), row = kinds.get(kind);
    if (row) row.count++;
    else kinds.set(kind, { kind, count: 1, first: name });
  }
  return [...kinds.values()].sort((a, b) => b.count - a.count);
}
export const sayLate = (names: readonly string[]) => lateKinds(names).map(({ kind, count, first }) => count === 1 ? first : `${count} ${kind}, as ${first}`).join('; ');
