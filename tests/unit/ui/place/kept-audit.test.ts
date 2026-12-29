import { describe, expect, it } from 'vitest';
import { auditKeptPlaces, keptPlaceCounts } from '../../../../src/ui/place/kept-audit';
import { LANDINGS, PLACES, WILD_LANDINGS } from '../../../../src/ui/place/index';
import { placeParts } from '../../../../src/universe/address/place-key';

describe('kept place address audit', () => {
  it('assigns every kept place a valid address key and status', () => {
    const records = auditKeptPlaces();
    expect(records).toHaveLength(PLACES.length);
    const addresses = new Set(records.map(r => r.address));
    expect(addresses.size).toBe(records.length);
    for (const record of records) {
      expect(placeParts(record.address).ok, record.id).toBe(true);
      if (record.status === 'needs-maker') expect(record.whyNot).toBeTruthy();
    }
    const counts = keptPlaceCounts(records);
    expect(counts.fits).toBe(LANDINGS.length + WILD_LANDINGS.length);
    expect(counts.laid).toBeGreaterThan(40);
  });
});
