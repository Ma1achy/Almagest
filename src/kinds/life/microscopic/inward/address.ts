import { childFrame, PC_PER_KM, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import { placeParts, WITHIN, type PlaceKey } from '../../../../universe/address/place-key';
import type { InwardStep } from '../gives';

export const INWARD_STEPS: readonly InwardStep[] = ['grain', 'fibre', 'cell', 'molecule', 'atom', 'nucleus'];
const INWARD_PREFIX = 'inward ';
const PC_PER_M = PC_PER_KM / 1000;

export interface InwardSegment {
  readonly step: InwardStep;
  readonly index: number;
}

export interface ParsedInwardAddress {
  readonly place: PlaceKey;
  readonly segments: readonly InwardSegment[];
}

export type InwardAddressFault = { readonly kind: 'not-an-inward-address'; readonly address: string };

const isInwardStep = (value: string): value is InwardStep =>
  value === 'grain' || value === 'fibre' || value === 'cell' || value === 'molecule' || value === 'atom' || value === 'nucleus';

export function formatInwardAddress(place: PlaceKey, segments: readonly InwardSegment[]): string {
  if (!segments.length) return place;
  const tail = segments.map(({ step, index }) => `${step}:${index}`).join('/');
  return place ? `${place}${WITHIN}${INWARD_PREFIX}${tail}` : `${INWARD_PREFIX}${tail}`;
}

export function splitInwardAddress(address: string): Result<ParsedInwardAddress, InwardAddressFault> {
  const marker = WITHIN + INWARD_PREFIX;
  const cut = address.indexOf(marker);
  if (cut < 0) {
    if (address.startsWith(INWARD_PREFIX)) {
      const parsed = parseSegments(address.slice(INWARD_PREFIX.length), address);
      return parsed.ok ? succeeded({ place: '', segments: parsed.value }) : parsed;
    }
    const base = placeParts(address);
    return base.ok ? succeeded({ place: address, segments: [] }) : failed({ kind: 'not-an-inward-address', address });
  }
  const place = address.slice(0, cut);
  const base = placeParts(place);
  if (!base.ok) return failed({ kind: 'not-an-inward-address', address });
  const parsed = parseSegments(address.slice(cut + marker.length), address);
  return parsed.ok ? succeeded({ place, segments: parsed.value }) : parsed;
}

function parseSegments(raw: string, address: string): Result<readonly InwardSegment[], InwardAddressFault> {
  if (!raw) return failed({ kind: 'not-an-inward-address', address });
  const out: InwardSegment[] = [];
  for (const token of raw.split('/')) {
    const colon = token.indexOf(':');
    if (colon <= 0) return failed({ kind: 'not-an-inward-address', address });
    const step = token.slice(0, colon);
    const rawIndex = token.slice(colon + 1);
    if (!isInwardStep(step) || !/^\d+$/.test(rawIndex)) return failed({ kind: 'not-an-inward-address', address });
    const index = Number(rawIndex);
    if (!Number.isSafeInteger(index)) return failed({ kind: 'not-an-inward-address', address });
    out.push({ step, index });
  }
  return succeeded(out);
}

export const seedForInward = (universeSeed: number, address: string): number =>
  byName(universeSeed, 'part', address);

export interface InwardFrameSpec {
  readonly segment: InwardSegment;
  readonly offsetM: Vec3;
  readonly sizeM: number;
}

export function inwardFrameChain(baseFrame: Frame, place: PlaceKey, chain: readonly InwardFrameSpec[]): Frame {
  let parent = baseFrame;
  const walked: InwardSegment[] = [];
  for (const entry of chain) {
    walked.push(entry.segment);
    const id = formatInwardAddress(place, walked);
    const parentMetresPerUnit = parent.unitPc / PC_PER_M;
    const offset: Vec3 = [
      entry.offsetM[0] / parentMetresPerUnit,
      entry.offsetM[1] / parentMetresPerUnit,
      entry.offsetM[2] / parentMetresPerUnit,
    ];
    const unitM = Math.max(entry.sizeM, 1e-18);
    parent = childFrame(parent, {
      id,
      kind: 'body',
      unitPc: unitM * PC_PER_M,
      offset,
      radius: 4,
    });
  }
  return parent;
}
