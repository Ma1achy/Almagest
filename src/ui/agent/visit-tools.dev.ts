import type { BareSession } from '../../session/index';
import type { BareSteer } from '../../app/flight/steer';
import { isLayer, kinds } from '../../engine/render/debug-picture/draws';
import { unusable } from '../../session/agent-tools/answer';
import { succeeded } from '../../core/result';
import type { VisitTools } from '../../session/agent-tools/controls';
import * as more from './more.dev';
import { turnOf, type Waits } from './settled';

const apart = () => import('./frames/data.gpu');

export function visitTools(s: BareSession, waits: Waits, steer: () => Promise<BareSteer>,
  show: (name: string, withinS?: number) => Promise<unknown>): VisitTools {
  return {
    view: async (name, withinS) => succeeded(await show(name, withinS)),
    async layers(layers) {
      const before = s.debug.layers;
      if (layers === undefined) return succeeded({ layers: before ?? null });
      if (!layers.every(isLayer)) return unusable('Choose layers from ' + kinds.map(([name]) => name.toLowerCase()).join(', '));
      s.debug.layers = [...new Set(layers)];
      s.markDirty();
      return succeeded({ before: before ?? null, after: s.debug.layers });
    },
    debug: async state => succeeded(more.debug(s, state)),
    levels: async level => succeeded(more.lod(s, level)),
    without: async levels => succeeded(more.without(s, levels)),
    doctor: async (address, quick) => succeeded(await (await import('./doctor.dev')).doctor(s, address, quick, waits)),
    hold: async withinS => succeeded(await (await apart()).stop(s, waits, withinS)),
    step: async (unit, pass) => succeeded(await (await apart()).step(s, waits, unit, pass)),
    resume: async () => succeeded((await apart()).resume(s)),
    passes: async () => succeeded((await apart()).passes(s)),
    buffer: async (action, name, flags) => succeeded((await apart()).buffer(s, action, name, flags)),
    texture: async (action, name, flags) => succeeded(await (await apart()).texture(s, action, name, flags)),
    async travel(args, withinS, settle, flags) {
      return succeeded(await (await import('../flight/moves.dev')).goToPlace(s, await steer(), waits, [...args], withinS, settle, flags));
    },
    picture: async withinS => succeeded(await (await apart()).look(s, waits, withinS * 1000)),
    pixel: async (args, flags) => (await import('../inspect/pixel.dev')).inspectPixel(s, waits, args, flags),
    follow: async where => (await import('../inspect/follow/why.dev')).followVisit(s, where),
    async capture([name = 'capture'], flags) {
      const turn = () => turnOf(waits);
      const { captureEnd, captureHeld, capturePiece, captureSaved } = await import('../inspect/capture/hold.gpu');
      return flags.end ? captureEnd(s) : flags.part ? capturePiece(s, flags.part) : flags.zip ? captureSaved(s, name, turn) : captureHeld(s, name, turn);
    },
    ground: async (args, flags) => (await import('../inspect/ground.dev')).inspectGround(s, waits, steer, args, flags),
    kinds: async () => (await import('../inspect/kinds.dev')).inspectKinds(s, waits),
    dump: async (args, flags) => (await import('../field/dump.dev')).dumpAsked(s, args, flags),
  };
}
