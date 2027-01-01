import { profileMs } from '../../../../../core/tape/profile';
import { attemptAsync, succeeded, type Result } from '../../../../../core/result';
import { inquired } from '../../../../../session/agent-tools/answer';
import { asksTogether, type Asks } from '../../../../../engine/run/fields/asks';
import { commonIn, NONE } from '../../../../../universe/common';
import { wordsOf } from '../../../../../ui/verbs.mjs';
import type { MeasureAsk } from '../../../visit.dev';
import records from './records.json';
import { held, type Held, type Rule } from './holds.dev';

export interface BoneRecord {
  readonly name: string;
  readonly visit: { readonly seed: number; readonly settings: Readonly<Record<string, number>> };
  readonly go: readonly string[];
  readonly linked: readonly string[];
  readonly drawn?: readonly string[];
  readonly ask: Readonly<Record<string, string>>;
  readonly right: readonly Rule[];
  readonly seen: readonly string[];
  readonly held: { readonly test: string; readonly cut: { readonly file: string; readonly text: string; readonly instead: string } } | null;
}
const listed: Readonly<Record<string, unknown>> = records;
export const bones = listed as Readonly<Record<string, BoneRecord>>;

type Mark = 'holds' | 'waiting' | 'fails' | 'not run';
interface BoneRow { bone: string; linked: Mark; right: Mark; seen: readonly string[]; held: string | null; faults: string[]; evidence: object }

// source: OURS, ten times what a person waits for an answer, on a processor shared by many
const LONGEST_MS = 180_000;
const tooLong = () => new Promise<never>((_, refuse) => { AbortSignal.timeout(LONGEST_MS).addEventListener('abort', () => { refuse(Error(`No answer in ${LONGEST_MS / 1000} s`)); }); });
const elsewhere = ({ seed, settings }: BoneRecord['visit']) =>
  `Another universe. Use proof bones without --session, or open --seed ${seed}${Object.keys(settings).length ? ' --change ' + Object.entries(settings).map(pair => pair.join('=')).join(',') : ''}`;
const sameUniverse = (visit: BoneRecord['visit'], { seed, how }: MeasureAsk['request']) =>
  seed === visit.seed && JSON.stringify(commonIn({ ...NONE, ...visit.settings })) === JSON.stringify(commonIn(how));
const mark = (rows: readonly Held[]): Mark => rows.every(row => row.holds) ? 'holds' : rows.every(row => row.holds || row.waits) ? 'waiting' : 'fails';

export function links(wanted: readonly string[], asks: readonly Asks[]): Held[] {
  return wanted.map(want => {
    const [asker = '', face = ''] = want.split(' asks ');
    const rows = asks.filter(row => row.face === face && (asker === 'anyone' || row.asker === asker));
    const answered = rows.reduce((sum, row) => sum + row.answered, 0);
    const refused = rows.flatMap(row => Object.entries(row.refused).map(([kind, count]) => `${count} ${kind}`));
    const asked = rows.reduce((sum, row) => sum + row.asked, 0);
    return { law: want, holds: answered > 0, ...!answered && asked && !refused.length && { waits: true }, found: rows.length ? [`${asked} asked, ${answered} answered`, ...refused].join(', ') : 'never asked' };
  });
}

export async function proveBones(ask: MeasureAsk, names: readonly string[]): Promise<BoneRow[]> {
  const { askBare } = await import('../../../../../ui/agent/serve.dev');
  const { session, waits, request, steer } = ask;
  const command = (line: string): Promise<Result<unknown, { kind: 'refused'; say: string }>> =>
    attemptAsync(() => Promise.race([askBare(session, wordsOf(line), steer, waits).then(answer => answer.value), tooLong()]),
      cause => ({ kind: 'refused', say: cause instanceof Error ? cause.message : String(cause) } as const));
  const chosen = Object.entries(bones).filter(([id]) => !names.length || names.includes(id));
  const here = chosen.filter(([, bone]) => sameUniverse(bone.visit, request)), arrivals = new Map<string, { faults: string[]; frame: unknown; ms: number }>();
  for (const line of new Set(here.flatMap(([, bone]) => bone.go))) {
    const began = profileMs(), told = await command(line), frame = await command('frame');
    arrivals.set(line, { faults: told.ok ? [] : [`${line}: ${told.error.say}`], frame: frame.ok ? frame.value : {}, ms: profileMs() - began });
  }
  const live = request.live, picture = live ? await inquired<Asks[]>(live, { of: 'asks' }) : undefined;
  const asks = asksTogether([picture?.ok ? picture.value : []]);
  const rows: BoneRow[] = [];
  for (const [id, bone] of chosen) {
    if (!sameUniverse(bone.visit, request)) {
      rows.push({ bone: id, linked: 'not run', right: 'not run', seen: bone.seen, held: bone.held?.test ?? null, faults: [elsewhere(bone.visit)], evidence: {} });
      continue;
    }
    const last = arrivals.get(bone.go.at(-1) ?? ''), answers: Record<string, unknown> = {}, faults = bone.go.flatMap(line => arrivals.get(line)?.faults ?? []);
    const linked = [...links(bone.linked, asks), ...(bone.drawn ?? []).map(that => held(last?.frame as object, { law: 'Drawn: ' + that, that }))];
    for (const [name, line] of Object.entries(bone.ask)) {
      const told = await command(line);
      if (told.ok) answers[name] = told.value;
      else faults.push(`${line}: ${told.error.say}`);
    }
    const right = bone.right.map(rule => held(answers, rule));
    faults.push(...[...linked, ...right].filter(row => !row.holds).map(row => `${row.law}: ${row.found}`));
    rows.push({ bone: id, linked: linked.length ? mark(linked) : 'not run', right: right.length ? mark(right) : 'not run', seen: bone.seen, held: bone.held?.test ?? null, faults, evidence: { linked, right } });
  }
  return rows;
}

export async function boneProof(ask: MeasureAsk, names: readonly string[]) {
  const began = profileMs(), rows = await proveBones(ask, names);
  const count = (of: 'linked' | 'right', state: Mark) => rows.filter(row => row[of] === state).length;
  return succeeded({ rows, build: ask.request.live?.build,
    summary: { bones: rows.length, linked: count('linked', 'holds'), right: count('right', 'holds'), fails: rows.filter(row => row.linked === 'fails' || row.right === 'fails').length, elapsedMs: profileMs() - began },
    lines: rows.flatMap(row => [`${row.bone}  linked ${row.linked}  right ${row.right}  look at ${row.seen.join(', ') || 'no view yet'}  held by ${row.held ?? 'no test yet'}`, ...row.faults.map(fault => '  ' + fault)]),
    units: { elapsedMs: 'ms' } });
}
