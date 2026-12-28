import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { MORE, SCENES } from '../../../../../src/kinds/shared/registry/scenes';

it('keeps the ordered kinds and scene names used by saved visits and links', () => {
  const kinds = WORLD_KINDS.map(kind => kind.id);
  const scenes = Object.entries(SCENES).map(([id, rows]) => [id, rows.map(row => row.name)] as const);
  const more = Object.entries(MORE).map(([id, make]) => [id, make().map(row => row.name)] as const);
  expect(kinds).toHaveLength(31);
  expect(scenes).toHaveLength(31);
  expect(scenes.flatMap(([, names]) => names)).toHaveLength(416);
  expect(more.flatMap(([, names]) => names)).toHaveLength(130);
  const saved = JSON.stringify([kinds, scenes, more]);
  expect(createHash('sha256').update(saved).digest('hex')).toBe('23721e5048dc6095871084e8129bb244e9151ff2e34da4779568e31c23d453cc');
});
