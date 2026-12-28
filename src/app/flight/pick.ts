import { failed, succeeded, type Result } from '../../core/result';
import type { GalaxyAxes, Inquiry } from '../../engine/render/frame/choice';
import type { PictureFault } from '../../engine/render/frame/questions';
import { inquired } from '../../session/agent-tools/answer';
import type { BareSession } from '../../session/index';
import type { BareTravel } from '../../session/flight/travel';

type PickFault = { kind: 'usage'; say: string } | PictureFault;
type Pick = { travel: BareTravel } & ({ star: NonNullable<ReturnType<BareTravel['find']>> } | { axes: GalaxyAxes });

async function pickGalaxy(session: BareSession, at: readonly [number, number] | undefined, turn?: () => Promise<void>): Promise<Result<GalaxyAxes | null, PickFault>> {
  const { flat } = session;
  if (!flat) return failed({ kind: 'picture failed', say: 'Waiting for the picture' });
  const question: Inquiry = { of: 'galaxy', at };
  if (turn) return inquired<GalaxyAxes | null>({ inquire: ask => flat.inquire(ask), failure: () => flat.numbers.error, turn }, question);
  return flat.inquire(question) as Promise<Result<GalaxyAxes | null, PictureFault>>;
}

export async function findFlight(session: BareSession, at: readonly [number, number] | undefined, kind?: 'star' | 'galaxy', turn?: () => Promise<void>): Promise<Result<Pick | undefined, PickFault>> {
  const travel = await session.survey();
  if (at && kind !== 'galaxy') {
    const star = travel.find(...at);
    if (star) return succeeded({ travel, star });
    if (kind === 'star') return succeeded(undefined);
  }
  const galaxy = await pickGalaxy(session, at, turn);
  if (!galaxy.ok) return galaxy;
  return succeeded(galaxy.value ? { travel, axes: galaxy.value } : undefined);
}
