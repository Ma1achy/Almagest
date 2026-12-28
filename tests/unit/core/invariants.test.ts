import { expect, it } from 'vitest';
import { childFrame, universeFrame } from '../../../src/core/physics/frames/coordinates';
import { assertInDomain, SpectralDomainError } from '../../../src/core/physics/light/spectrum/domain';
import { streamId } from '../../../src/core/stream';
import { Table } from '../../../src/core/memory/table';
import { atlasDirection } from '../../../src/engine/render/matter/surface/impostor';
import { moment } from '../../../src/universe/time/clock';

it.each([
  () => streamId('bad'),
  () => childFrame(universeFrame(), { id: 'a', kind: 'body', unitPc: 0 }),
  () => new Table('BAD', { rows: ['a'] }),
  () => atlasDirection(9, 3),
  () => moment(1n << 95n),
])('names a broken internal promise', call => {
  expect(call).toThrow(/^Broken promise: /);
});

it('keeps the physical quantity and frequency on a broken spectral promise', () => {
  const call = () => assertInDomain(0, 'sample');
  expect(call).toThrow(SpectralDomainError);
  expect(call).toThrow(expect.objectContaining({ quantity: 'sample', nu: 0, message: expect.stringContaining('Broken promise:') }));
});
