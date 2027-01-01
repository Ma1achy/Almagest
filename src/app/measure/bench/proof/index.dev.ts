import { drawsNothing } from '../../../../engine/render/gpu/processor';
import { profileMs } from '../../../../core/tape/profile';
import { attempt, attemptAsync, broken, succeeded } from '../../../../core/result';
import { USUAL_UNIVERSE } from '../../../../core/random/universe';
import { STAND } from '../../../../engine/simulate/solid/visitor';
import { along, len, unit } from '../../../../engine/simulate/solid/geometry/vec';
import { unusable, type Answer } from '../../../../session/agent-tools/answer';
import { turnOf } from '../../../../ui/agent/settled';
import type { MeasureAsk } from '../../visit.dev';
import { downloadBlob } from '../../../../ui/picture/download';
import { acrossSeam } from './feet.dev';
import { opening, picture } from './page.dev';

const visits = ['HOME', 'east', 'R1', 'CONE'];
const names = ['seam', 'catalogue', ...visits, 'tables', 'page', 'picture'];
interface Row { name: string; verdict: 'holds' | 'fails' | 'not in yet'; elapsedMs: number; evidence: object }

function seam() {
  // source: tests/unit/app/measure/bench/proof/index.test.ts, a two metre step over the cottage seam
  const radiusM = 6e6;
  const step = acrossSeam(unit([.11, 1, -.32]), { radiusM, height: () => 0, version: () => 0, gravity: 10 });
  const from = step.page(step.start), to = step.page(along(step.start, step.ahead, 2));
  const heightM = len(step.start) - radiusM;
  if (to.i - from.i !== 1 || Math.abs(heightM - STAND) >= .005) broken('Expected one page crossing from standing height');
  return { from, to, heightM, distanceM: 2 };
}

const failure = (cause: unknown) => ({ kind: 'proof', reason: cause instanceof Error ? cause.message : String(cause) } as const);

export async function proof(ask: MeasureAsk): Answer {
  const { args, flags, live } = ask.request, [which] = args;
  if (which === 'list' && args.length === 1) return succeeded({ names, bones: Object.keys((await import('./bones/index.dev')).bones), lines: [names.join(', ')] });
  if (which === 'bones') return (await import('./bones/index.dev')).boneProof(ask, args.slice(1));
  const chosen = names.filter(name => !which || name.toLowerCase() === which.toLowerCase());
  if (args.length > 1 || !chosen.length) return unusable('Choose one check from proof list');
  const rows: Row[] = [], began = profileMs();
  async function check(name: string, run: () => Promise<object>) {
    const start = profileMs(), result = await attemptAsync(run, failure);
    rows.push({ name, verdict: result.ok ? 'holds' : 'fails', elapsedMs: profileMs() - start,
      evidence: result.ok ? result.value : { reason: result.error.reason } });
  }
  if (chosen.includes('seam')) await check('seam', async () => seam());
  if (chosen.includes('page')) await check('page', () => opening(ask));
  if (chosen.includes('picture')) {
    if (drawsNothing(ask.session.gpu.adapter?.info)) rows.push({ name: 'picture', verdict: 'not in yet', elapsedMs: 0, evidence: { reason: 'The twin draws no pixels' } });
    else await check('picture', () => picture(ask));
  }
  if (chosen.includes('catalogue')) await check('catalogue', async () => (await import('./tour.dev')).catalogue());
  const targets = visits.filter(name => chosen.includes(name) || chosen.includes('tables') && ['HOME', 'CONE'].includes(name));
  if (targets.length) {
    const setup = await attemptAsync(async () => (await import('./tour.dev')).tour(), failure);
    if (!setup.ok) {
      for (const name of chosen.filter(n => targets.includes(n) || n === 'tables')) {
        rows.push({ name, verdict: 'fails', elapsedMs: profileMs() - began, evidence: { reason: setup.error.reason } });
      }
    } else {
      const tour = setup.value;
      for (const name of targets) {
        await turnOf(ask.waits);
        tour.initial(name);
      }
      for (const name of targets.reverse()) {
        await turnOf(ask.waits);
        await check(name, () => tour.reopen(name));
      }
      if (chosen.includes('tables')) await check('tables', async () => tour.evidence());
    }
  }
  const count = (v: Row['verdict']) => rows.filter(row => row.verdict === v).length;
  const summary = { holds: count('holds'), fails: count('fails'), unavailable: count('not in yet'), elapsedMs: profileMs() - began };
  const lines = rows.map(({ name, verdict, evidence }, i) => name + ' ' + verdict + '  rows[' + i + '].evidence'
    + ('reason' in evidence ? '  ' + String(evidence.reason) : ''));
  const result = { rows, lines, summary, build: live?.build, catalogueSeed: USUAL_UNIVERSE, units: { heightM: 'm', distanceM: 'm', distanceLy: 'ly', elapsedMs: 'ms' } };
  if (flags.out) {
    const saved = attempt(() => downloadBlob(JSON.stringify(result), flags.out!, 'application/json'),
      cause => ({ kind: 'usage', say: 'Cannot save proof. ' + String(cause) } as const));
    if (!saved.ok) return saved;
  }
  return succeeded(result);
}
