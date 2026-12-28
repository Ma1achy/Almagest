import { inspectSound, sceneInRoom, type SoundAsk } from '../../engine/sound/inspect.dev';
import { steps, type Moment } from '../../universe/time/clock';
import { base64Of } from '../picture/png.dev';
import { usage, type Request } from '../verbs.mjs';

function pairs(text: string | undefined, flag: string): [string, string][] {
  return (text ?? '').split(',').filter(Boolean).map(pair => {
    const [name, value, ...rest] = pair.split('=');
    if (!name || !value || rest.length) usage(`Use --${flag} NAME=VALUE[,NAME=VALUE]`);
    return [name, value];
  });
}
function number(text: string | undefined, flag: string, otherwise: number, least: number, most: number): number {
  const value = text === undefined ? otherwise : Number(text);
  if (!(value >= least && value <= most)) usage(`Give --${flag} from ${least} to ${most}`);
  return value;
}

const MOST_SECONDS = 20, MOST_TOGETHER = 1e6;
const told = ({ kind, ...facts }: { readonly kind: string }): never => usage(`${kind.replaceAll('-', ' ')}: ${JSON.stringify(facts)}`);
function asked([action = 'list', ...names]: Request['args'], flags: Request['flags'], now: Moment): SoundAsk {
  const text = (flag: string) => flags[flag] === undefined ? undefined : String(flags[flag]);
  return { action, names, start: text('at') === undefined ? now : steps(number(text('at'), 'at', 0, -1e15, 1e15)), seconds: number(text('seconds'), 'seconds', 2, 0.01, MOST_SECONDS),
    seed: number(text('number'), 'number', 1, 0, 2 ** 32 - 1), causes: Object.fromEntries(pairs(text('change'), 'change').map(([name, value]) => [name, Number(value)])), stuffs: Object.fromEntries(pairs(text('stuff'), 'stuff')),
    wet: number(text('wet'), 'wet', 0, 0, 1), medium: text('medium'), gravityMs2: text('pull') === undefined ? undefined : number(text('pull'), 'pull', 0, 0.001, 1000), many: number(text('many'), 'many', 24, 1, MOST_TOGETHER) };
}
export function soundFor(args: Request['args'], flags: Request['flags'], now: Moment) {
  const answer = inspectSound(asked(args, flags, now));
  if (!answer.ok) return told(answer.error);
  if (!('wavBytes' in answer.value)) return answer.value;
  const { wavBytes, ...rest } = answer.value;
  return { ...rest, wav: base64Of(wavBytes) };
}
export async function soundAsked(args: Request['args'], flags: Request['flags'], now: Moment) {
  const [action] = args;
  if (action !== 'live' && action !== 'now' && action !== 'quiet') return soundFor(args, flags, now);
  const live = await import('./live.dev');
  if (action !== 'live') return action === 'now' ? live.soundNow() : live.quiet();
  const scene = sceneInRoom(asked(args, flags, now));
  return scene.ok ? live.soundLive(scene.value, now) : told(scene.error);
}
