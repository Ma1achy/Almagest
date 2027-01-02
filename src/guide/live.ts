import type { Peoples } from '../makers/built/settlements/gives';
import type { Life } from '../makers/life/biospheres/gives';
import type { Facts, FactPreview } from '../session/inquiry/gives';
import type { PlaceAsked } from '../universe/address/faces';
import { nameOf } from './designed';
import { VERSION, type Guide, type Line, type Page } from './record';

const unitText = (value: number, unit: string): string => {
  const shown = Math.abs(value) >= 1e5 || (value !== 0 && Math.abs(value) < 1e-3) ? value.toExponential(2) : Number(value.toPrecision(3));
  return `${shown}${unit ? ` ${unit}` : ''}`;
};

function linesFromNumbers(name: string, numbers: readonly { readonly what: string; readonly value: number; readonly unit: string }[]): Line[] {
  if (!numbers.length) return [{ needs: 'plain', text: `${name}.` }];
  const summary = numbers.slice(0, 4).map(r => `${r.what} ${unitText(r.value, r.unit)}`).join(', ');
  const out: Line[] = [{ needs: 'plain', text: `${name}: ${summary}.` }];
  for (const reading of numbers.slice(4)) {
    out.push({ needs: 'measure', text: `${reading.what}: ${unitText(reading.value, reading.unit)}.` });
  }
  return out;
}

function previewPage(preview: FactPreview, layer: 'system' | 'world'): Page {
  const kind = preview.tags[1] ?? preview.tags[0] ?? 'place';
  const group = preview.tags[0] === 'star' ? 'Suns' : preview.tags[0] === 'planet' ? 'Planets' : preview.tags[0] === 'moon' ? 'Moons' : 'Places';
  return {
    id: preview.address,
    layer,
    kind,
    group,
    name: preview.name.name,
    truth: 'made',
    facts: [],
    lines: linesFromNumbers(preview.name.full, preview.numbers),
    rule: { across: 0.03 },
    hints: [`At ${preview.address}.`],
    seed: nameOf(preview.address),
  };
}

export function guidesFromFacts(facts: Facts): Guide[] {
  const layer: 'system' | 'world' = facts.tags.includes('ground') || facts.tags.includes('thing') ? 'world' : 'system';
  const seen = new Set<string>();
  const pages: Page[] = [];
  const pushUnique = (page: Page) => {
    if (seen.has(page.id) || pages.some(existing => existing.name === page.name)) return;
    seen.add(page.id);
    pages.push(page);
  };
  pushUnique(previewPage(facts, layer));
  for (const near of facts.nearby) pushUnique(previewPage(near, layer));
  return [{
    id: `facts:${facts.address || 'universe'}`,
    layer,
    title: facts.name.name,
    version: VERSION,
    seed: nameOf(`facts:${facts.address}`),
    pages,
  }];
}

export function guideFromLife(life: Life, asked: PlaceAsked): Guide | null {
  const web = life.web({ direction: [1, 0, 0], cellM: 1000 });
  if (!web.ok || !web.value.species.length) return null;
  const used = new Set<string>();
  const pages: Page[] = [];
  for (const item of web.value.species) {
    const title = used.has(item.record.name) ? `${item.record.name} (${item.record.id})` : item.record.name;
    used.add(title);
    const lines: Line[] = [
      { needs: 'plain', text: `${title} is a ${item.record.role} (${item.record.body.massKg.value.toPrecision(3)} kg, ${item.record.body.heightM.value.toPrecision(3)} m).` },
      { needs: 'measure', text: `Density ${item.densityPerKm2.toPrecision(3)} per km², trophic level ${item.trophicLevel.toFixed(1)}.` },
    ];
    if (item.speedMS > 0.05) lines.push({ needs: 'motion', text: `Moves at ${item.speedMS.toPrecision(2)} m/s in groups of ${Math.round(item.groupSize)}.` });
    pages.push({
      id: `${asked.address}/life/${item.record.id}`,
      layer: 'life',
      kind: item.record.role,
      group: item.record.role === 'producer' ? 'What grows' : item.record.role === 'hunter' ? 'Hunters' : 'On the ground',
      name: title,
      truth: 'made',
      facts: [],
      lines,
      rule: { across: 0.05 },
      hints: [`Observed on ${asked.address}.`],
      size: Math.max(0.01, item.record.body.heightM.value),
      seed: nameOf(`${asked.address}/life/${item.record.id}`),
    });
  }
  return {
    id: `life:${asked.address}`,
    layer: 'life',
    title: `Life at ${asked.address}`,
    version: VERSION,
    seed: nameOf(`life:${asked.address}`),
    pages,
  };
}

export function guideFromPeoples(peoples: Peoples, asked: PlaceAsked): Guide | null {
  const record = peoples.people;
  const latest = record.milestones.at(-1);
  const pages: Page[] = [{
    id: `${asked.address}/people/${record.peopleSeed}`,
    layer: 'people',
    kind: record.origin,
    group: 'Peoples',
    name: `${record.baseRecord.id} (${record.origin})`,
    truth: 'made',
    facts: [],
    lines: [
      { needs: 'plain', text: `${record.originReason}. Arable land ${Math.round(record.arableLandHa)} ha of ${Math.round(record.totalLandHa)} ha.` },
      ...latest ? [{ needs: 'measure' as const, text: `Latest milestone: ${latest.id} (${latest.cause}).` }] : [],
    ],
    rule: { across: 0.08 },
    hints: ['Look for roads, fields or roofs.'],
    seed: nameOf(`${asked.address}/people/${record.peopleSeed}`),
  }];
  return {
    id: `people:${asked.address}`,
    layer: 'people',
    title: `Peoples at ${asked.address}`,
    version: VERSION,
    seed: nameOf(`people:${asked.address}`),
    pages,
  };
}
