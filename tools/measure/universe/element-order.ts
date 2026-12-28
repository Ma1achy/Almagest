import { elements } from '../../../src/universe/elements';
import { layers } from '../../../src/universe/systems/air/layers';

interface Reading {
  id: string;
  answer?: { value: string | number | null } | null;
}

const groups = [
  'galaxy.', 'galaxy.gas', 'galaxy.solid', 'nebula.', 'system.solid', 'system.gas', 'star.',
  'planet.', 'planet.lost', ...layers.map(layer => 'planet.' + layer), 'ground.rock',
];

export function byElementShare<T extends Reading>(rows: T[]) {
  const byId = new Map(rows.map(row => [row.id, row]));
  const first = new Map<string, T[]>();
  const grouped = new Set<string>();
  const share = (row: T) => typeof row.answer?.value === 'number' ? row.answer.value : -1;
  for (const group of groups) {
    const entries = elements.map(e => byId.get(group + e)).filter((row): row is T => !!row);
    if (!entries.length) continue;
    first.set(entries[0]!.id, entries.sort((a, b) => share(b) - share(a)));
    for (const row of entries) grouped.add(row.id);
  }
  return rows.flatMap(row => grouped.has(row.id) ? first.get(row.id) ?? [] : [row]);
}
