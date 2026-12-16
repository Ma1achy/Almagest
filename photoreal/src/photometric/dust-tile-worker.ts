// Builds the GAMER filter LUT (physics/dust/gamer.ts) off the main thread.
import { gamerLutF16 } from './physics/dust/field';

const data = gamerLutF16();
(self as unknown as Worker).postMessage(data, [data.buffer]);
