import type { UniverseChanges } from '../../names/change/updates';
import type { DebugOverlayConfig } from '../../makers/cosmos/galaxy/types';
import type { LayerChoice } from '../../engine/render/debug-picture/draws';
import type { Common } from '../../universe/common';

export interface FieldState {
  readonly revision: number;
  readonly how: Common;
  readonly edits: ReturnType<UniverseChanges['visible']>;
}

export type FieldDebug = DebugOverlayConfig & LayerChoice & { fieldState?: FieldState };

interface FieldReceiver {
  readonly numbers: { requests: number };
  look: boolean;
}

export function fieldWire(debug: FieldDebug) {
  let sent: { to: FieldReceiver; store: UniverseChanges; revision: number; recipe: string; firstRequest: number } | undefined;
  return {
    get active() { return sent !== undefined; },
    prepare(to: FieldReceiver, store: UniverseChanges | undefined, recipe: Common) {
      if (!debug.fields || !store) {
        sent = undefined;
        delete debug.fieldState;
        return;
      }
      const { version } = store, settings = JSON.stringify(recipe);
      if (sent?.to !== to || sent.store !== store || sent.revision !== version || sent.recipe !== settings) {
        debug.fieldState = { revision: version, how: recipe, edits: store.visible() };
        sent = { to, store, revision: version, recipe: settings, firstRequest: to.numbers.requests };
        to.look = true;
      }
    },
    sent() {
      if (sent && sent.to.numbers.requests !== sent.firstRequest) delete debug.fieldState;
    },
  };
}
