import { expect, it, vi } from 'vitest';
import { RowRoom } from '../../../../src/engine/render/debug-picture/rows/places';
import { FACES } from '../../../../src/kinds/land/planet/land/page/first';
import { FlatGround } from '../../../../src/session/things/ground';
import { key, over, patchFrom } from '../../kinds/land/planet/land/ground/under';

function setup() {
  const radiusM = 40_000, view = over([1, 0, 0], 500, radiusM), asked: string[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 5, oldestGyr: 1 }, radiusM, () => {}, {
    stop() {},
    ask(job, done) {
      const name = { ...job, ball: 0 };
      if (job.level === 0) done(patchFrom(() => 0, name), 0);
      else asked.push(key(name));
    },
  });
  ground.askRoots(view.focalPx);
  return { ground, asked, read: (most: number) => ground.select(view, false, 0, undefined, most) };
}

it('asks for missing pages when the cut can grow at a still eye', () => {
  const { ground, asked, read } = setup();
  try {
    for (let frame = 0; frame < 3; frame++) expect(read(FACES.length)).toHaveLength(FACES.length);
    expect(asked).toEqual([]);
    const missing = read(128).filter(({ slot }) => slot < 0);
    expect(missing.length).toBeGreaterThan(0);
    expect(asked).toContain(key(missing[0]!.name));
  } finally {
    ground.close();
  }
});

it('leaves the parent standing below the minimum page allowance and restores the cut when it fits', () => {
  const { ground, read } = setup();
  try {
    const roots = read(FACES.length).map(({ name }) => name);
    expect(roots).toHaveLength(FACES.length);
    const table = ground['table'], find = table.find.bind(table), guard = vi.spyOn(table, 'find');
    let calls = 0;
    guard.mockImplementation(name => {
      if (++calls > 1500) throw new Error('Ground fitting did not exit below the six root faces');
      return find(name);
    });
    try {
      expect(read(0)).toEqual([]);
      expect(read(FACES.length - 1)).toEqual([]);
    } finally {
      guard.mockRestore();
    }
    expect(read(FACES.length).map(({ name }) => name)).toEqual(roots);
  } finally {
    ground.close();
  }
});

it('reports refused row admission and renewal, but needs no room for unmade pages', () => {
  const radiusM = 40_000, view = over([1, 0, 0], 500, radiusM);
  const ground = new FlatGround({ seed: 1, gravity: 5, oldestGyr: 1 }, radiusM, () => {}, {
    stop() {},
    ask(job, done) { if (job.level <= 2) done(patchFrom(() => 0, { ...job, ball: 0 }), 0); },
  });
  let nowS = 0;
  const look = (room: RowRoom) => {
    const shown = ground.select(view, true, nowS += 1 / 60, room, 128);
    ground.end();
    return shown;
  };
  try {
    ground.askRoots(view.focalPx);
    look(new RowRoom(0));
    look(new RowRoom(0));
    look(new RowRoom(0));
    expect(ground.rowsHeld?.count).toBeGreaterThan(0);
    expect(ground.rowsHeld?.needBytes).toBeGreaterThan(0);
    for (let i = 0; i < 12; i++) look(new RowRoom());
    expect(ground.rowsHeld).toBe(undefined);
    expect(ground.late).toBeGreaterThan(0);
    const { name } = look(new RowRoom()).find(({ slot }) => slot >= 0)!;
    ground['answered']({ name, page: patchFrom(() => 1, name), ms: 0, ahead: false });
    look(new RowRoom(0));
    expect(ground.rowsHeld?.count).toBe(1);
    const terms = vi.spyOn(ground['terms'], 'prepare').mockReturnValue(false);
    ground.prepare(100, view, nowS);
    terms.mockRestore();
    expect(ground.rowsHeld, 'ground that is not chosen waits for no room').toBe(undefined);
    look(new RowRoom(0));
    expect(ground.rowsHeld?.count, 'and waits again once it is chosen').toBe(1);
    look(new RowRoom());
    expect(ground.rowsHeld).toBe(undefined);
  } finally {
    ground.close();
  }
});
