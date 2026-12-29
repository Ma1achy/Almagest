import type { DebugOverlayConfig } from '../../../makers/cosmos/galaxy/types';

export const DEBUG: DebugOverlayConfig = {
  "showAxesAndDustBox": false,
  "showOctree": false,
  "octreeChannel": "dust",
  "showCriticalCaustics": false
};

export function anyVectorOverlayActive(cfg: DebugOverlayConfig): boolean {
  return (
    cfg.showAxesAndDustBox ||
    cfg.showOctree
  );
}
