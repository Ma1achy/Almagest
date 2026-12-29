import { failed, type Result } from '../../../../core/result';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { gives, sayLightFault, takes } from '../face';
import type { LightOf } from '../gives';
import type { PhysicalLightRecord } from '../records';

export function lightAnswer<T>(reading: Result<T, LightFault>): Result<T, AnswerFault> {
  if (reading.ok) return reading;
  const fault = reading.error;
  if (fault.kind === 'unknown-target') return failed({ kind: 'nothing-there', address: fault.address, what: fault.missing });
  return failed({ kind: 'outside-law', law: 'Light', says: sayLightFault(fault) });
}

export function recordLight(record: PhysicalLightRecord, asked: PlaceAsked): LightOf {
  return {
    incident: (): Result<never, AnswerFault> => failed({ kind: 'part-not-in-yet', what: 'incident light at ' + asked.address }),
    gives: band => lightAnswer(gives(record, asked.moment, band)),
    takes: band => lightAnswer(takes(record, asked.moment, band)),
    sources: (): Result<never, AnswerFault> => failed({ kind: 'part-not-in-yet', what: 'incident sources at ' + asked.address }),
    at: (): Result<never, AnswerFault> => failed({ kind: 'part-not-in-yet', what: 'local light at ' + asked.address }),
  };
}
