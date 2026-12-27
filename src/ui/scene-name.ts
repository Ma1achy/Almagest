import type { GalaxyScenarioSpec } from '../makers/galaxy/presets';

export const sceneName = (s: GalaxyScenarioSpec) => s.label.replace(/ · [a-z].*$/, '').replace(/^[^·]+· /, '').replace(/\s*\([^()]*\)/g, '').trim() || s.label;
