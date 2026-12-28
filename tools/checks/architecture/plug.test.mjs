import { expect, it } from 'vitest';
import { places } from '../rules.mjs';

const violations = imports => places(new Map([
  ['src/session/levels.ts', imports],
  ['src/session/ice/plug.ts', "export default {id:'ice', world:{open: () => import('../../engine/frost')}} satisfies Plug;"],
  ['src/session/ice/transport.ts', 'export interface Message {}'],
  ['src/engine/frost.ts', 'export function open() {}'],
  ['src/engine/level/shared.ts', 'export interface Cell {}'],
  ['src/engine/layer.ts', "export { open } from './frost';"],
])).filter(p => p.rule === 'plug').map(p => p.what);

it('allows shared infrastructure even beside a plug or deep in the engine', () => {
  expect(violations("import type { Message } from './ice/transport'; import type { Cell } from '../engine/level/shared';")).toEqual([]);
});

it.each([
  ["import { open } from '../engine/frost';", 'engine/frost.ts'],
  ["const load = () => import('../engine/frost');", 'engine/frost.ts'],
  ["import { open } from '../engine/layer';", 'engine/layer.ts'],
  ['import ice from "./ice/plug.ts";', 'ice/plug.ts'],
])('rejects direct access to the registered implementation through %s', (source, target) => {
  expect(violations(source)).toEqual(['imports ' + target]);
});
