import { parentPort, workerData } from 'node:worker_threads';
import { fetchWithFiles } from './files.mjs';

globalThis.fetch = fetchWithFiles(globalThis.fetch);
globalThis.self = globalThis;
globalThis.postMessage = (data, options) => parentPort.postMessage(data, options);
globalThis.reportError = error => { throw error; };
await import('data:text/javascript;base64,' + Buffer.from(workerData).toString('base64'));
parentPort.on('message', data => self.onmessage({ data }));
