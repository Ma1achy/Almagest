import { profileMs } from '../../../core/tape/profile';
import { existingWork } from '../../../engine/run/jobs/index';
import { selectedView } from '../../../engine/render/views/view-choice.dev';
import type { Survey } from '../../../session/inquiry/survey/index';
import type { DoctorLine } from '../../../session/plug/cards';
import type { BareSession } from '../../../session/index';
import { liveLines } from './live.dev';

export async function liveChecks(session: BareSession): Promise<DoctorLine[]> {
  const { flat } = session;
  if (!flat?.answer) return [];
  const { host, numbers, answer } = flat, asked = await flat.askAside({ of: 'survey' }), survey = asked.ok ? asked.value as Survey | null : null;
  const silent: DoctorLine[] = survey ? [] : [{ of: 'the frame worker', state: 'fails', says: asked.ok ? 'It has not chosen a picture yet' : asked.error.say, next: 'passes' }];
  const draws = session.gpu.adapter?.info.vendor !== 'twin', scan = draws ? await host.scanLight() : undefined;
  const lines = [...silent, ...liveLines({ survey, nowMs: profileMs(), without: session.debug.without ?? [], refusals: existingWork()?.refusals.list ?? [], hosts: host.picture.states(), lit: draws && !!host.lightMode, view: selectedView(session) ?? 'light',
    soils: [...new Set(answer.reading.soil?.batches.map(({ address }) => address) ?? [])], ...scan?.ok && { scan: scan.value }, counts: Object.fromEntries(Object.entries(numbers).filter((entry): entry is [string, number] => typeof entry[1] === 'number')), layers: session.debug.layers })];
  return scan && !scan.ok ? [...lines, { of: 'no number', state: 'fails', says: scan.error.message, next: 'passes' }] : lines;
}
