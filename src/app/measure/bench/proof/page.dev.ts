import { broken } from '../../../../core/result';
import type { PageAsk } from '../../../../ui/page/verbs.dev';
import { frameCounts } from '../../../../ui/agent/serve.dev';
import { settled } from '../../../../ui/agent/settled.dev';

export async function opening(ask: PageAsk) {
  const { session, waits, request } = ask;
  if (!session.held) {
    const ready = await settled(session, waits, Number(request.flags.within ?? 60) * 1000);
    if (!ready.ok) broken('Opening still needs ' + ready.error.late.slice(0, 4).join(', '));
  }
  const { host, chosen, errors } = frameCounts(session);
  if (errors.length) broken(errors.join(', '));
  const evidence = { frame: host.frame, marks: host.marks, web: chosen.web, stars: chosen.stars };
  if (!Object.values(evidence).every(n => n && n > 0)) broken('Expected marks, web and stars in the opening view. Got ' + JSON.stringify(evidence));
  return evidence;
}

export async function picture({ session, waits, request }: PageAsk) {
  const { look, resume, stop } = await import('../../../../ui/agent/frames/data.gpu');
  const already = session.held;
  try {
    if (!already) await stop(session, waits, Number(request.flags.within ?? 60));
    const shot = await look(session, waits);
    if (!shot.held || shot.late.length || !(shot.litPixels > 0 && shot.litPixels < shot.width * shot.height)
      || !shot.png.startsWith('iVBORw0KGgo')) broken('Expected a complete held PNG with both lit and dark pixels');
    if (shot.width !== session.camera.width || shot.height !== session.camera.height) broken('Picture dimensions changed');
    if ((await look(session, waits)).png !== shot.png) broken('Two reads of the held picture differ');
    return { widthPx: shot.width, heightPx: shot.height, litPixels: shot.litPixels, png: shot.png };
  } finally {
    if (!already && session.held) resume(session);
  }
}
