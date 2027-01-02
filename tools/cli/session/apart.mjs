import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encode } from '../artifacts.mjs';
import { devices } from '../../../src/ui/verbs.mjs';
import { handPage } from './hand-page.mjs';
import { endWithCaller } from '../owner.mjs';
import { start } from './driver.mjs';

const CHILD = 'visit-apart';
// source: OURS, a healthy visit has a turn between two pieces of work within seconds, and a caller waits two minutes at most
const BEAT_MS = 1000, SILENT_MS = 90_000;

// source: MEASURED on Node (1 January 2027), a twin opened and closed in the server left 1.2 GB of modules behind, which Node never lets go
export const startVisit = ask => (ask.flags.on ?? (!handPage(ask.flags.page) && devices(ask).includes('twin') ? 'twin' : '')) === 'twin' ? apart(ask) : start(ask);

async function apart(asked) {
  const child = fork(fileURLToPath(import.meta.url), [CHILD], { serialization: 'advanced', execArgv: [], stdio: ['ignore', 2, 2, 'ipc'] });
  const waiting = new Map(), ended = new Promise(resolve => { child.once('exit', resolve); });
  let serial = 0, register, over = '';
  const gone = why => Object.assign(Error(why), { status: 3, code: 'VISIT_ENDED' });
  const end = how => {
    if (over) return;
    const doing = [...waiting.values()].map(one => one.name);
    over = `The twin visit in process ${child.pid} ${how}${doing.length ? ' while it answered ' + doing.join(', ') : ''}. Open another`;
    for (const { reject } of waiting.values()) reject(gone(over));
    waiting.clear();
  };
  child.once('error', error => { end('could not be started: ' + error.message); });
  child.once('exit', (code, signal) => { end(closing ? 'is closed' : `ended by itself with ${signal ?? 'exit code ' + code}`); });
  let heardMs = Date.now();
  const watch = setInterval(() => {
    if (!waiting.size || Date.now() - heardMs < SILENT_MS) return;
    for (const [id, { name, reject }] of waiting) { waiting.delete(id); reject(Object.assign(Error(`The twin visit in process ${child.pid} has been at one piece of work for ${Math.round((Date.now() - heardMs) / 1000)} s and could not answer ${name}. Ask again later, or close it`), { code: 'VISIT_BUSY' })); }
  }, BEAT_MS).unref();
  void ended.then(() => { clearInterval(watch); });
  child.on('message', ({ beat, id, file, raw, page, error, value }) => {
    heardMs = Date.now();
    if (beat) return;
    if (file !== undefined) { register?.(file, raw); return; }
    const one = waiting.get(id);
    if (!one) return;
    if (page !== undefined) { one.progress?.(page); return; }
    waiting.delete(id);
    if (error) one.reject(Object.assign(Error(error.message), error)); else one.resolve(value);
  });
  const call = (what, ask, progress) => new Promise((resolve, reject) => {
    if (over) { reject(gone(over)); return; }
    if (!waiting.size) heardMs = Math.max(heardMs, Date.now() - SILENT_MS / 3);
    waiting.set(++serial, { name: ask?.name ?? what, resolve, reject, progress });
    child.send({ id: serial, what, ask });
  });
  let closing = false;
  const close = async () => {
    closing = true;
    if (!over) await call('close').catch(error => { if (!over) throw error; });
    if (child.connected) child.disconnect();
    await ended;
  };
  try {
    const { on, info, at } = await call('open', asked);
    return { on, info, pid: child.pid, close, setRegister(next) { register = next; }, run: (ask, progress) => call('run', ask, progress), ...at && { context: () => call('context') } };
  } catch (error) { await close(); throw error; }
}

function serve() {
  let visit;
  const answers = {
    async open(ask) {
      visit = await start(ask);
      visit.setRegister?.((file, raw) => { process.send({ file, raw }); });
      return { on: visit.on, info: visit.info, at: !!visit.context };
    },
    run: (ask, progress) => visit.run(ask, progress),
    context: () => visit.context(),
    close: () => visit?.close(),
  };
  setInterval(() => { if (process.connected) process.send({ beat: true }); }, BEAT_MS).unref();
  process.on('message', async ({ id, what, ask }) => {
    try {
      const value = await answers[what](ask, page => { process.send({ id, page }); });
      try { process.send({ id, value }); }
      catch (error) { if (error.name !== 'DataCloneError') throw error; process.send({ id, value: JSON.parse(encode(value)) }); }
    } catch (error) { process.send({ id, error: { message: error?.message ?? String(error), status: error?.status, code: error?.code } }); }
  });
  process.once('disconnect', endWithCaller(() => visit?.close()));
}

if (process.argv[2] === CHILD && process.send) serve();
