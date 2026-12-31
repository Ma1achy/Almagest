import { failed, type Result } from '../../core/result';
import type { Answer, Face, FaceFault } from '../../universe/address/faces';
import type { JobSource } from '../../engine/run/jobs/queue';

export interface Asks {
  readonly asker: string;
  readonly face: string;
  asked: number;
  answered: number;
  readonly refused: Record<string, number>;
  address?: string;
}

const edges = new Map<string, Asks>();

function edgeOf(asker: string, face: string): Asks {
  const key = asker + ' ' + face, held = edges.get(key);
  if (held) return held;
  const edge: Asks = { asker, face, asked: 0, answered: 0, refused: {} };
  edges.set(key, edge);
  return edge;
}

function refuse(edge: Asks, kind: string) { edge.refused[kind] = (edge.refused[kind] ?? 0) + 1; }

export function heardBy(asker: string, name: string, found: Result<Face<unknown>, FaceFault>): Result<Face<unknown>, FaceFault> {
  const edge = edgeOf(asker, name);
  if (!found.ok) {
    refuse(edge, found.error.kind);
    return failed(found.error);
  }
  const face = found.value;
  return { ok: true, value: {
    async of(asked): Promise<Answer<unknown>> {
      edge.asked++;
      edge.address = asked.address;
      const answer = await face.of(asked);
      if (answer.ok) edge.answered++;
      else refuse(edge, answer.error.kind);
      return answer;
    },
    moved: face.moved && (hear => face.moved!(hear)),
  } };
}

export const asksHere = (): Asks[] => [...edges.values()].map(edge => ({ ...edge, refused: { ...edge.refused } }));

export function asksTogether(lists: readonly (readonly Asks[])[]): Asks[] {
  const sums = new Map<string, Asks>();
  for (const { asker, face, asked, answered, refused, address } of lists.flat()) {
    const key = asker + ' ' + face, sum = sums.get(key) ?? { asker, face, asked: 0, answered: 0, refused: {} };
    sums.set(key, sum);
    sum.asked += asked;
    sum.answered += answered;
    sum.address = address ?? sum.address;
    for (const [kind, count] of Object.entries(refused)) sum.refused[kind] = (sum.refused[kind] ?? 0) + count;
  }
  return [...sums.values()].sort((a, b) => a.face < b.face ? -1 : a.face > b.face ? 1 : a.asker < b.asker ? -1 : 1);
}

export const asksJobs = { id: 'face-asks', jobs: { list: { estimateMs: 0, run: () => ({ asks: asksHere() }) } } } satisfies JobSource;
