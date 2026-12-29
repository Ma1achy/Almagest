import { describe, expect, it } from 'vitest';
import { choose, inPixels } from '../../src/engine/choose';
import { ItemIndex, type Seen } from '../../src/engine/items';
import type { Draw } from '../../src/engine/surface/draws';
import { thingLevel, thingMarks } from '../../src/engine/surface/levels';
import { rockScene } from '../../src/makers/alien/rock-world';
import { isleScene } from '../../src/makers/alien-seas/isles';
import { item as placedItem, shapesOf } from '../../src/makers/craft/laid/kind';
import { SITE } from '../../src/engine/scene';
import { KINDS } from '../../src/kinds';
import { SCENES } from '../../src/kinds/scenes';
import { levelViews, things } from '../../src/engine/debug-views';
import { levelView } from '../../src/session/level-views';
import { levelRows } from '../../src/ui/level-picture';

const screen = { width: 800, height: 480, focal: 400 };
const axes: Seen['axes'] = [[1,0,0], [0,1,0], [0,0,1]];
function example(id: string) {
  if (id === 'rock-place' || id === 'sea-isle') {
    const rock = id === 'rock-place';
    const scene = rock ? rockScene('plain', 2) : isleScene('close-root', 2);
    const shape = shapesOf(rock ? { rock: 'plain' } : { isle: 'close-root' }, { ...scene, copies: Array.from(scene.copies).slice(0, 1) });
    return placedItem(0, { frame: SITE, offset: [0,0,0], turn: [0,0,0,1] }, shape[0]!);
  }
  const scenes = SCENES[id]!;
  for (const scene of [...scenes].sort((a,b) => Number(!!a.heavy) - Number(!!b.heavy))) {
    const item = scene.items[0];
    if (item) return item;
  }
  throw Error('Supply a scene containing ' + id);
}

const examples = KINDS.map(kind => ({ kind, item: example(kind.id) }));

describe('the levels of the picture', () => {
  it('has one view for every kind', () => {
    expect(new Set(levelViews).size).toBe(levelViews.length);
    expect([...things].sort()).toEqual(KINDS.map(k => k.id).sort());
    expect(() => levelView('missing')).toThrow(/Choose/);
  });
  for (const { kind, item } of examples) it('reads the draw of ' + kind.id, () => {
    const index = new ItemIndex();
    index.put({ frame: item.place.frame, at: [0,0,0], level: 0 }, kind, [item]);
    const entry = [...index.all()][0]!, distM = entry.reachM, originM = distM + entry.reachM;
    const seen: Seen = { entry, at: [0,0,-originM], axes, own: axes, offset: item.place.offset, distM, originM };
    const { draw } = choose(kind, item.data, inPixels(distM, screen.focal, 1), () => true);
    const level = kind.levels[draw]!;
    const answer = thingLevel(seen, draw, screen.focal, 1, level.corners ?? 0);
    expect(answer).toMatchObject({ what: kind.id, level: draw + Number(!!kind.point), levels: kind.levels.length + Number(!!kind.point),
      why: 'error', bytes: level.bytes(item.data), errorPx: level.error(item.data).lengthM * screen.focal / Math.max(.02, distM) });
    if (draw) expect(thingLevel(seen, 0, screen.focal, 1, 0).why).toBe('not ready');
    const d = { seen, box: { x0: 300, x1: 500, y0: 140, y1: 340 }, level: 0, corners: 3, count: 2, first: 0, made: null } as Draw;
    const marks = thingMarks(screen, levelView(kind.id), [d], [], 1);
    expect(levelRows(marks)[0]).toMatchObject({ work: 6, count: 1 });
    expect(marks[0]!.answer.what).toBe(kind.id);
  }, 180000);
});
