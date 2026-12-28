import { broken, failed, succeeded, unhandled, type Result } from '../result';

type MakerFault =
  | { kind: 'unknown-design'; request: string }
  | { kind: 'missing-input'; request: string }
  | { kind: 'invalid-index'; request: string }
  | { kind: 'missing-formation'; request: string }
  | { kind: 'invalid-record'; request: string };

export function makerRequest(status: number, request: string): Result<number, MakerFault> {
  if (status >= 0) return succeeded(status);
  switch (status) {
    case -1: return failed({ kind: 'unknown-design', request });
    case -2: return failed({ kind: 'missing-input', request });
    case -3: return failed({ kind: 'invalid-index', request });
    case -5: return failed({ kind: 'missing-formation', request });
    case -4: return failed({ kind: 'invalid-record', request });
    default: return broken(`Unknown status ${status} for ${request}`);
  }
}

export function madeRecord(status: number, request: string): number {
  const result = makerRequest(status, request);
  if (result.ok) return result.value;
  const fault = result.error;
  switch (fault.kind) {
    case 'unknown-design': return broken(`Register the design for ${fault.request}`);
    case 'missing-input': return broken(`Prepare the input for ${fault.request} first`);
    case 'invalid-index': return broken(`Choose a valid index for ${fault.request}`);
    case 'missing-formation': return broken(`Check the terrain required for ${fault.request}`);
    case 'invalid-record': return broken(`Send a complete record for ${fault.request}`);
    default: return unhandled(fault);
  }
}
