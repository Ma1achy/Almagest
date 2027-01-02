import { parentPort, workerData } from 'node:worker_threads';
import { stop } from 'esbuild';
import { built } from './bundle.mjs';

const { code, map, outside } = await built(...workerData);
parentPort.postMessage({ code, map, outside }, [code.buffer]);
await stop();
