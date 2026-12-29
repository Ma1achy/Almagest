import { capture } from '../body/capture.mjs';
import { flightJob } from './frames.mjs';

const [out, ...options] = process.argv.slice(2);
if (!out || out.startsWith('--')) throw Error('Usage: node tools/proof/flight.mjs OUTPUT_DIR [--width=1920] [--height=1080] [--fps=30]');
await capture(out, [flightJob(options)]);
