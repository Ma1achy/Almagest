import { parentPort, workerData } from 'node:worker_threads';
import { fetchWithFiles } from './files.mjs';
import { importCode } from './import-code.mjs';

globalThis.fetch = fetchWithFiles(globalThis.fetch);
globalThis.self = globalThis;
globalThis.postMessage = (data, options) => parentPort.postMessage(data, options);
globalThis.reportError = error => { throw error; };
await importCode(workerData);
parentPort.on('message', data => self.onmessage({ data }));
