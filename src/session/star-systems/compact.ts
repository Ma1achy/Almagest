import type { SavedSystem } from './system';

export function compactSavedSystem(system: SavedSystem): SavedSystem {
  if (!system.star || !system.elements) return system;
  const { elements: _elements, ...rest } = system;
  void _elements;
  return rest;
}
