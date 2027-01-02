import { attempt, attemptAsync, failed, type Result } from '../../core/result';
import type { UniverseChanges } from '../../names/change/updates';
import type { BareSession } from '../../session/index';
import type { ToolPlug } from '../../session/plug/cards';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import type { facesFor } from '../../session/plug/faces';
import { verbNamed } from '../../session/plug/register';
import { pageRequest } from '../agent/verbs.dev.mjs';

export type ProbeFault = VerbFault | { readonly kind: 'question-failed'; readonly say: string };
export type Probe = (words: string[], address: string) => Promise<Result<unknown, ProbeFault>>;
type InspectionAnswer = (ask: VerbAsk) => Promise<Result<unknown, VerbFault>>;
interface InspectionTools {
  joined: InspectionAnswer;
  census: InspectionAnswer;
  late: InspectionAnswer;
  beside: InspectionAnswer;
}

declare module '../../session/plug/contract' {
  interface Visit { readonly inspection?: InspectionTools }
}

export interface InspectionAsk extends VerbAsk {
  readonly inspection?: {
    readonly visit: BareSession;
    readonly cards: readonly ToolPlug[];
    readonly probe: (seed: number) => Promise<{
      readonly ask: Probe;
      readonly take: ReturnType<typeof facesFor>;
      readonly changes: UniverseChanges;
    }>;
  };
}

export function inspectVisit(session: BareSession, faces: Awaited<ReturnType<BareSession['faces']>>, request: VerbAsk): InspectionTools {
  const inspection: NonNullable<InspectionAsk['inspection']> = { visit: session, cards: faces.cards, async probe(seed) {
    const { how, moment } = request;
    const changes = seed === request.seed ? session.changes : new (await import('../../names/change/updates')).UniverseChanges({ seed, recipe: how });
    const take = seed === request.seed ? faces.take : (await import('../../session/plug/visit-faces')).visitFaces()({ seed, how }, changes).take;
    return { take, changes, ask: async (words, address): Promise<Result<unknown, ProbeFault>> => {
      const parsed = attempt(() => pageRequest(words.map(word => word.replaceAll('{world}', address))),
        cause => ({ kind: 'usage', say: cause instanceof Error ? cause.message : String(cause) } as const));
      if (!parsed.ok) return parsed;
      const { name, args, flags } = parsed.value, found = verbNamed(name, faces.cards);
      if (!found || found.card.byTool || name === 'census') return failed({ kind: 'usage', say: `Choose an addressed engine question. ${name} needs its own command.` });
      const read = await attemptAsync(() => found.card.answer({ seed, how, moment, address, take: take(found.plug), args, flags }),
        cause => ({ kind: 'question-failed', say: cause instanceof Error ? cause.message : String(cause) } as const));
      return read.ok ? read.value : read;
    } };
  } };
  return {
    joined: async ask => (await import('../agent/subjects/joined.dev')).joined({ ...ask, inspection }),
    census: async ask => (await import('../agent/subjects/census.dev')).census({ ...ask, inspection }),
    late: async ask => (await import('../agent/subjects/late.dev')).late({ ...ask, inspection }),
    beside: async ask => (await import('./beside-album.dev')).besideAlbum(ask),
  };
}
