import { parentPort, workerData } from 'node:worker_threads';
import { stop } from 'esbuild';
import { built } from './bundle.mjs';

const { code, map } = await built(...workerData);
parentPort.postMessage({ code, map }, [code.buffer]);
await stop();
