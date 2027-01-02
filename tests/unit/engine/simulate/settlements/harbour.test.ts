import { expect, it } from 'vitest';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { momentAtElapsedYears } from '../../../../../src/makers/built/settlements/units';
import { valueOf } from '../../../names/value';
import { settlementReaders } from './catalogue';

const samples = process.env.TOWN_COASTS?.split(',') ?? [];

it.runIf(samples.length)('surveys the navigable coasts of dated peoples and lays each qualified quay', async () => {
  for (const sample of samples) {
    const [seed, address] = sample.split(' ');
    const take = settlementReaders(Number(seed), 1);
    const record = valueOf(await atPlace(take, 'native-peoples', { address: address!, moment: 0n }));
    const ships = record.milestones.find(m => m.id === 'steam-industry') ??
      record.milestones.find(m => m.id === 'navigation');
    expect(ships).toBeDefined();
    const moment = momentAtElapsedYears(record.originMoment, ships!.elapsedYears + 100);
    const people = valueOf(await atPlace(take, 'peoples', { address: address!, moment }));
    const radiusM = record.causes.radiusM;
    const sites = valueOf(people.sites({ direction: [1, 0, 0], cellM: radiusM }, Math.PI * radiusM, Number.MAX_SAFE_INTEGER));
    const coasts = sites.filter(site => site.isHarbour);
    const quays = coasts.filter(site => site.quay);
    console.log(JSON.stringify({ seed, address, ticks: String(moment), sites: sites.length, coasts: coasts.length, quays: quays.length }));
    for (const site of quays) {
      const survey = valueOf(await people.town!(site.address));
      const quay = survey.town.works.find(work => work.kind === 'quay');
      expect(quay).toBeDefined();
      const works = valueOf(await atPlace(take, 'town-works', { address: quay!.id, moment }));
      expect(works.berths).toHaveLength(site.quay!.berths.length);
      const mesh = valueOf(works.at({ direction: [...survey.centreDir], cellM: 0.25 }));
      const triangles = mesh.meshes.reduce((sum, part) => sum + part.triangles, 0);
      expect(triangles).toBeGreaterThan(0);
      console.log(JSON.stringify({ quay: quay!.id, placement: works.placement, berths: works.berths, triangles }));
    }
  }
}, 1800000);
