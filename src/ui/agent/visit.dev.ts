import type { BareSteer } from '../../app/flight/steer';
import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import type { BareSession } from '../../session/index';
import { catalogueAddress } from '../../session/galaxy/scene';
import type { Visit } from '../../session/plug/contract';
import type { AnswerFault } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import { numberOf } from '../../names/number';
import type { Waits } from './settled.dev';
import { picturePort } from '../picture/port';
import { addressOfVisit } from '../../session/inquiry/visit-address';
import { visitTools } from './visit-tools.dev';

export function commandVisit(s: BareSession, waits: Waits, steer: () => Promise<BareSteer>,
  show: (name: string, withinS?: number) => Promise<unknown>, faces: Awaited<ReturnType<BareSession['faces']>>): Visit {
  const tools = visitTools(s, waits, steer, show);
  const nothing = (address: string): Result<never, Extract<AnswerFault, { kind: 'nothing-there' }>> => failed({ kind: 'nothing-there', address, what: 'catalogue place' });
  return {
    tools,
    pictures: picturePort.get(s),
    camera: () => structuredClone(s.camera),
    look(camera) { Object.assign(s.camera, camera); s.markDirty(); },
    setMoment(moment) { s.clock.now = moment; s.markDirty(); },
    async go(address): Promise<Result<void, AnswerFault>> {
      const place = placeParts(address);
      if (!place.ok) return nothing(address);
      const { galaxy, star, body, ground, thing } = place.value, known = catalogueAddress(galaxy);
      if (!known.ok) return nothing(address);
      if (ground || thing) return failed({ kind: 'part-not-in-yet', what: 'travel by a ground or thing address' });
      if (addressOfVisit(s) === address) return succeeded(undefined);
      const opened = await s.openAddress(galaxy);
      if (!opened.ok) return failed({ kind: 'outside-law', law: 'Travel', says: opened.error.message });
      if (!star) { s.leave(); return succeeded(undefined); }
      const number = numberOf({ galaxy: known.value, star: { in: star }, body });
      if (!number) return nothing(address);
      s.leave();
      const went = await attemptAsync(() => tools.travel([number], 60), cause => ({ kind: 'outside-law', law: 'Travel', says: String(cause) } as const));
      if (!went.ok) return went;
      return went.value.ok ? succeeded(undefined) : failed({ kind: 'outside-law', law: 'Travel', says: went.value.error.kind });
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
