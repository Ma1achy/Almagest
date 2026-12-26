import { Worker } from 'node:worker_threads';

// source: OURS, the time given to close a browser and hand back the chip's lock before the process is ended
const GRACE_MS = 4000;

export function endWithCaller(leave, parent = process.ppid) {
  let leaving = false;
  const gone = () => {
    if (leaving) return;
    leaving = true;
    watch.postMessage('leaving');
    Promise.resolve().then(leave).catch(e => console.error(e.message))
      .then(() => new Promise(done => { process.stdout.write('', done); }))
      .finally(() => process.exit());
  };
  const watch = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    let end;
    const last = () => { end ??= setTimeout(() => process.kill(process.pid, 'SIGKILL'), workerData.graceMs); };
    parentPort.on('message', last);
    setInterval(() => { if (process.ppid !== workerData.parent) { parentPort.postMessage('gone'); last(); } }, 250);
  `, { eval: true, workerData: { parent, graceMs: GRACE_MS } });
  watch.on('message', gone);
  watch.unref();
  for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.once(signal, gone);
  return gone;
}
