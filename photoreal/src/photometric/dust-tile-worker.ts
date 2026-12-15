// Bakes the dust_field tile (physics/dust/field.ts) off the main thread.
import { dustTileF16 } from './physics/dust/field';

const levels = dustTileF16();
(self as unknown as Worker).postMessage(levels, levels.map((l) => l.data.buffer));
