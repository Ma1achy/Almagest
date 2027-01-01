import { expect, it } from 'vitest';
import { OpenWorlds } from '../../../../src/session/plug/worlds';
import { pageThings } from '../../../../src/session/things/crew';
import type { WorldHost } from '../../../../src/engine/render/level/open-world';

it('hands the room for things on to what asks the open worlds', () => {
  const things = pageThings({ wake() {}, take: () => undefined, cause: () => 0 } as unknown as WorldHost);
  expect(new OpenWorlds({ things }).room).toMatchObject({ things: 0, dropped: 0, errorPx: 1, roomBytes: expect.any(Number), moves: [] });
});
