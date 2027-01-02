import { attemptAsync } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import { hasWorkers, work } from '../../engine/run/jobs';
import type { GroundSource } from '../../kinds/land/planet/land/page/addressed';
import type { PageMaker } from '../../kinds/land/planet/land/page/maker';
import { starNote, referenceAt, rememberStar } from '../../search/distance/notes';
import { sayFault } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { catalogueAddress } from '../../universe/catalogue/address';

export function withGroundStar<P>({ universe, asked }: Pick<GroundSource, 'universe' | 'asked'>, maker: PageMaker<P>): PageMaker<P> {
  if (!universe || !hasWorkers()) return maker;
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star || !catalogueAddress(parts.value.galaxy).ok) return maker;
  const { galaxy, star } = parts.value;
  const question = { ...universe, address: placeKey({ galaxy, star }), moment: referenceAt(star, asked.moment) };
  const open = async () => {
    const reader = await attemptAsync(() => import('../../search/distance/service'),
      why => ({ kind: 'not-loaded', face: 'ages', why: String(why) } as const));
    return reader.ok ? reader.value.readStar(question) : reader;
  };
  let pending: ReturnType<typeof open> | undefined;
  let stopped = false;
  return {
    ...maker,
    ask(job, done, refuse, reason, pixels) {
      if (!job.district) return maker.ask(job, done, refuse, reason, pixels);
      const known = starNote(question);
      if (known) {
        rememberStar(known, work());
        return maker.ask(job, done, refuse, reason, pixels);
      }
      let cancelled = false, drop: (() => void) | void;
      pending ??= open().finally(() => { pending = undefined; });
      heard(pending.then(reply => {
        if (stopped || cancelled) return;
        if (!reply.ok) return refuse(sayFault(reply.error));
        drop = maker.ask(job, done, refuse, reason, pixels);
      }), 'Reading the star above ' + asked.address);
      return () => { cancelled = true; drop?.(); };
    },
    stop() { stopped = true; maker.stop(); },
  };
}
