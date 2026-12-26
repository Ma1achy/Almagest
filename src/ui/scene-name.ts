import type { GalaxyScenarioSpec } from '../makers/galaxy/presets';

/** A scene's own words, without the test bench's brackets. */
export const sceneName = (s: GalaxyScenarioSpec) => s.label.replace(/ · [a-z].*$/, '').replace(/^[^·]+· /, '').replace(/\s*\([^()]*\)/g, '').trim() || s.label;
