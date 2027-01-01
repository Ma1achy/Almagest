import { afterEach, expect, it, vi } from 'vitest';
import { present } from '../../../names/present';
import { workerCrew, READY, type CrewCall, type CrewMessage, type CrewPort, type CrewStep } from '../../../../../src/engine/run/jobs/crew';
import { Until, type JobSource, type Slice } from '../../../../../src/engine/run/jobs/queue';
import { slices } from '../../../../../src/engine/run/memory/slices';

afterEach(() => { vi.restoreAllMocks(); });
const settled = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

// A hand that works by the real slices on this thread, and a clock that goes only when it is told
function bench() {
  let ms = 0, openFaces = (_why?: Error) => {}, ended = false;
  const limits = new Set<{ due: number; end: AbortController }>();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(wait => { const end = new AbortController(); limits.add({ due: ms + wait, end }); return end.signal; });
  const pass = (by: number) => { ms += by; for (const limit of [...limits]) if (limit.due <= ms) { limits.delete(limit); limit.end.abort(); } };
  const source: JobSource = { id: 'air', jobs: {
    opens: { estimateMs: 1, sliceMs: () => 5, run: () => ({}), steps: async function* () {
      const faces = new Promise<void>((yes, no) => { openFaces = why => { if (why) no(why); else yes(); }; });
      try { yield new Until(faces); await faces; } finally { ended = true; }
      return { made: 'air' };
    } },
    short: { estimateMs: 1, sliceMs: () => 5, run: () => ({ made: 'short' }) },
  } };
  const ports: CrewPort[] = [], told: CrewMessage[] = [], terminate = vi.fn();
  const crew = workerCrew(() => {
    const port: CrewPort = { terminate, postMessage(message) { if (!('topic' in message)) void work(message); } };
    const give = (data: CrewMessage) => { told.push(data); port.onmessage?.({ data } as MessageEvent<CrewMessage>); };
    const run = slices([source], undefined, () => ms, give), work = async (message: CrewCall | CrewStep) => { const result = await run(message); if (result) give(result.reply); };
    ports.push(port);
    queueMicrotask(() => { give(READY); });
    return port;
  }, 1, () => ms);
  const ask = (job: string, through?: (stop: () => void) => void) => crew.run('air', job, {}, 1, undefined, undefined, undefined, through ? undefined : (slice: Slice) => { slice.resume(); }, 30, undefined, undefined, through);
  return { crew, ask, pass, told, terminate, ports, open: (why?: Error) => { openFaces(why); }, hasEnded: () => ended };
}

it.each([false, true])('does not stop a hand whose job waits for longer than its deadline, and lets short work through meanwhile; put off by no one: %s', async mayNot => {
  const { crew, ask, pass, told, terminate, open } = bench(), air = ask('opens', mayNot ? () => {} : undefined);
  await settled();
  expect(told.at(-1)).toEqual({ id: 1, waits: true });
  expect(crew.available?.()).toBe(true);
  pass(1000);
  expect(await ask('short')).toEqual({ made: 'short' });
  pass(1000);
  expect(terminate).not.toHaveBeenCalled();
  open();
  expect(await air).toEqual({ made: 'air' });
  crew.stop();
});

it('still stops a hand whose job works for longer than its deadline once the wait is over, and tells it after the third', async () => {
  const { crew, ask, pass, terminate, open, ports } = bench(), air = ask('opens').catch(String);
  for (let lost = 0; lost < 3; lost++) {
    await settled();
    expect(ports).toHaveLength(lost + 1);
    const port = present(ports[lost] ?? null), hear = present(port.onmessage ?? null);
    port.onmessage = (event: MessageEvent<CrewMessage>) => { if ('waits' in event.data) hear.call(port, event); };
    pass(1000);
    await settled();
    expect(terminate).toHaveBeenCalledTimes(lost);
    open();
    await settled();
    pass(31);
    await settled();
    expect(terminate).toHaveBeenCalledTimes(lost + 1);
  }
  expect(await air).toContain('no answer after 30 ms');
  expect(ports).toHaveLength(3);
  crew.stop();
});

it('gives up a wait that never ends by name, and keeps the hand', async () => {
  const { crew, ask, pass, terminate, open, hasEnded } = bench(), air = ask('opens').catch(String);
  await settled();
  pass(120_001);
  expect(await air).toContain('air opens: what it waits for did not come in 120000 ms');
  expect(await ask('short')).toEqual({ made: 'short' });
  expect(terminate).not.toHaveBeenCalled();
  open();
  await settled();
  expect(hasEnded()).toBe(true);
  crew.stop();
});

it('tells the fault of what it waited for as its own', async () => {
  const { crew, ask, open } = bench(), air = ask('opens').catch(String);
  await settled();
  open(new Error('no such world'));
  expect(await air).toContain('no such world');
  crew.stop();
});

it('drops a job that waits when it is no longer wanted', async () => {
  let drop = () => {};
  const { crew, ask, open, hasEnded } = bench(), air = ask('opens', stop => { drop = stop; }).catch(String);
  await settled();
  drop();
  open();
  expect(await air).toContain('Work cancelled');
  expect(hasEnded()).toBe(true);
  crew.stop();
});

it('gives a job that waits to another hand when its own is lost, and refuses it when the crew stops', async () => {
  const { crew, ask, told, open, ports } = bench(), air = ask('opens');
  await settled();
  present(present(ports[0] ?? null).onerror ?? null)({ message: 'gone', preventDefault() {} } as ErrorEvent);
  await settled();
  expect(ports).toHaveLength(2);
  expect(told.filter(one => 'waits' in one && one.waits)).toHaveLength(2);
  open();
  expect(await air).toEqual({ made: 'air' });
  const other = ask('opens').catch(String);
  await settled();
  crew.stop();
  expect(await other).toContain('Crew stopped');
});

it('refuses a job by name whose wait has brought down three hands', async () => {
  const { crew, ask, ports } = bench(), air = ask('opens').catch(String);
  for (let lost = 0; lost < 3; lost++) {
    await settled();
    expect(ports).toHaveLength(lost + 1);
    present(present(ports[lost] ?? null).onerror ?? null)({ message: 'gone', preventDefault() {} } as ErrorEvent);
  }
  expect(await air).toContain('gone');
  expect(ports).toHaveLength(3);
  crew.stop();
});
