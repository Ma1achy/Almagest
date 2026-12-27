/** The changes as verbs: what an agent asks, on the engine with the interface. */
import { expect, it } from 'vitest';
import { inspect } from '../../src/ui/inspect';
import { rig } from './interface/rig';

const ask = async (e: unknown, name: string, ...args: string[]) => await inspect({ name, args, flags: {} }, { engine: e, console: {} } as never) as {
  changes: { n: number; field: string; value: unknown; since: string }[]; looking: string | null;
};

it('lists with the date each holds from, takes back, steps, and keeps or drops what is looked at', async () => {
  const { engine, session } = rig();
  engine.loadScene('system:3');
  const p = engine.record!.bodies.find(b => b.kind === 'planet')!, seeded = p.name;
  session.clock.now = 5000n as typeof session.clock.now;
  engine.setValue(engine.valuesOf(p.id)[0]!, 'Home');
  expect((await ask(engine, 'changes')).changes).toMatchObject([{ n: 0, field: 'name', value: 'Home', since: '5000' }]);
  const carried = session.changes.folded().changes;
  expect((await ask(engine, 'undo')).changes).toEqual([]);
  expect(engine.called(p.id)).not.toBe('Home');
  expect((await ask(engine, 'redo')).changes).toHaveLength(1);
  expect((await ask(engine, 'changes', 'undo', '0')).changes).toEqual([]);
  session.changes.look('Link', carried);
  session.changesMoved();
  expect((await ask(engine, 'changes')).looking).toBe('Link');
  expect(engine.record!.bodies.find(b => b.id === p.id)!.name).toBe('Home');
  expect((await ask(engine, 'changes', 'drop')).looking).toBeNull();
  expect(engine.record!.bodies.find(b => b.id === p.id)!.name).toBe(seeded);
  session.changes.look('Link', carried);
  session.clock.now = 9000n as typeof session.clock.now;
  // What is kept holds from the date it was made with, not from today.
  expect((await ask(engine, 'changes', 'keep')).changes).toMatchObject([{ since: '5000' }]);
});
