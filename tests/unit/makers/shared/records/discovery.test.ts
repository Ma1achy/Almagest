import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';

describe('designs are found by file and answered through the records face', () => {
  it('discovers all families from files without importing them by name in designs.ts', () => {
    const source = readFileSync(join(import.meta.dirname, '../../../../../src/makers/shared/records/design/designs.ts'), 'utf8');
    expect(source).toContain('import.meta.glob');
    expect(source).not.toContain('../families/building');
    const bases = designs();
    const families = new Set(bases.originals.map(record => record.family));
    for (const expected of ['way of building', 'body', 'plant', 'creature', 'land', 'mover', 'people', 'rock world', 'naked ancestor', 'life in a shell', 'drum engine', 'shell', 'hunter']) {
      expect(families.has(expected), expected).toBe(true);
    }
    expect([...families].some(name => name.startsWith('space work:'))).toBe(true);
  });

  it('gives the records face from the design-records plug', async () => {
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['records'] };
    const opened = await facesFor([...plugs, reader], { seed: 1, how: NONE })(reader)('records');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const face = await opened.value.of({ address: 'home', moment: 0n });
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const loft = face.value.design('building:alpine-loft');
    expect(loft.ok && loft.value.id).toBe('building:alpine-loft');
    const missing = face.value.design('building:does-not-exist');
    expect(missing).toEqual({ ok: false, error: { kind: 'nothing-there', address: 'building:does-not-exist', what: 'design' } });
    expect(face.value.family('way of building').length).toBeGreaterThan(10);
  });
});
