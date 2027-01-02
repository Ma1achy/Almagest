import type { BareSteer } from '../../app/flight/steer';
import { failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../../session/index';
import { catalogueAddress } from '../../universe/catalogue/address';
import type { Visit } from '../../session/plug/contract';
import type { AnswerFault } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import type { Waits } from './settled';
import { picturePort } from '../picture/port';
import { visitTools } from './visit-tools.dev';
import { changeWorldView } from '../../session/inquiry/world-view.dev';

export function commandVisit(s: BareSession, waits: Waits, steer: () => Promise<BareSteer>,
  show: (name: string, withinS?: number) => Promise<unknown>, faces: Awaited<ReturnType<BareSession['faces']>>): Visit {
  const tools = visitTools(s, waits, steer, show);
  const nothing = (address: string): Result<never, Extract<AnswerFault, { kind: 'nothing-there' }>> => failed({ kind: 'nothing-there', address, what: 'catalogue place' });
  return {
    tools,
    pictures: picturePort.get(s),
    worldView: args => changeWorldView(s.worldView, args),
    camera: () => structuredClone(s.camera),
    seenThrough: () => s.flat?.host.instrument?.reading,
    look(camera) { Object.assign(s.camera, camera); s.markDirty(); },
    setMoment(moment) { s.clock.now = moment; s.markDirty(); },
    async go(address): Promise<Result<void, AnswerFault>> {
      const went = await (await import('../flight/address')).goAddress(s, await steer(), waits, address, {}, 60);
      if (went.ok) return succeeded(undefined);
      return went.error.kind === 'usage' ? failed({ kind: 'outside-law', law: 'Travel', says: went.error.say }) : failed(went.error);
    },
    async change(address, key, value) {
      const parsed = placeParts(address);
      if (!parsed.ok) return nothing(address);
      const galaxy = catalogueAddress(parsed.value.galaxy);
      if (!galaxy.ok) return nothing(address);
      const { body, ground, thing, star: at } = parsed.value, star = s.travel?.stars.star;
      if (at && (!star?.in || !at.every((part, index) => part === star.in?.[index]))) return nothing(address);
      const changed = await faces.change({ galaxy: galaxy.value, star: at ? star : undefined, body, ground, thing }, key, value);
      if (changed.ok) s.changesMoved();
      return changed;
    },
  };
}
