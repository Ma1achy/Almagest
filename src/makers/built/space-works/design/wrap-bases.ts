import { provisionsFor, resident, remote, travelling } from './provisions';
import type {
  ChoiceHandle,
  NumberHandle,
  PartSlotSpec,
  SpaceDesignBase,
  SpaceWantTag,
} from './bases';
import {
  asNumber,
  asRecord,
  asString,
  collectNumericHandles,
  deepFreezeClone,
  wantsForBaseRecord,
} from './body-path';

export function wrapBaseJsonRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const kind = asString(raw.kind, 'station');
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 11);
  const craft = asRecord(raw.craft);
  const need = asRecord(raw.need);
  const strength = asNumber(craft.strength, 1.5e8);
  const radius = asNumber(need.radius, 0);
  const isGreat = radius > 1e5;
  const imagined = strength > 3e9;
  const brokenRule = imagined
    ? 'structural working stress exceeds 3 GPa macroscopic chemical bond limit (invented hoopstuff)'
    : undefined;
  const numbers = collectNumericHandles(raw, ['craft', 'need', 'place']);
  const joinVal = craft.join;
  const choices: Record<string, ChoiceHandle> =
    typeof joinVal === 'string'
      ? { 'craft.join': { from: ['bolt', 'weld', 'spun', 'grown'] } }
      : {};
  const parts: Record<string, PartSlotSpec> = {
    craft: { fits: ['base.craft'] },
    need: { fits: ['base.need'] },
    place: { fits: ['base.place'] },
  };
  const techMin = imagined ? 0.9 : strength > 8e8 ? 0.52 : 0.36;
  return {
    id,
    name: id,
    summary,
    family: isGreat ? 'great-work' : 'station',
    provisions: provisionsFor([kind]),
    sourceGroup: 'base',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices,
    parts,
    causes: {
      techLevel: [techMin, 1.0],
      crew: [Math.max(1, asNumber(need.crew, 6) * 0.2), Math.max(20, asNumber(need.crew, 6) * 5)],
    },
    wants: wantsForBaseRecord(id, kind, summary),
    imagined,
    brokenRule,
  };
}

export function wrapBaseKindEntry(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const stuffTier = asString(raw.stuff, 'known');
  const imagined = stuffTier === 'none';
  const span = asNumber(raw.span, 120);
  const spin = asRecord(raw.spin);
  const numbers: Record<string, NumberHandle> = {
    span: { range: [span * 0.65, span * 1.55], scale: 'linear', unit: 'm' },
  };
  if (typeof spin.r === 'number' && spin.r > 0) {
    numbers['spin.r'] = { range: [spin.r * 0.7, spin.r * 1.4], scale: 'linear', unit: 'm' };
  }
  if (typeof spin.g === 'number' && spin.g > 0) {
    numbers['spin.g'] = { range: [Math.max(0.5, spin.g * 0.5), spin.g * 1.3], scale: 'linear', unit: 'm/s2' };
  }
  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const parts: Record<string, PartSlotSpec> = {};
  rawParts.forEach((entry, idx) => {
    const pObj = asRecord(entry);
    const pKind = asString(pObj.p, 'part');
    parts[`parts.${idx}`] = { fits: [`kind-part.${pKind}`, 'kind-part.any'] };
  });
  const usesShell = rawParts.some(entry => asString(asRecord(entry).k, '') === 'SHELL');
  const lowSpinGravity = typeof spin.g === 'number' && spin.g > 0 && spin.g < 3.5;
  const peopleId = usesShell && lowSpinGravity ? 'wing-folk' : stuffTier === 'near' ? 'people-2130' : 'harbour-city-now';
  return {
    id,
    name: id,
    summary,
    family: 'station',
    provisions: provisionsFor([raw.whole, ...rawParts.map(part => asRecord(part).p)]),
    sourceGroup: 'base-kind',
    author: 'hand',
    peopleId,
    seed: id.length * 37 + Math.round(span),
    body: deepFreezeClone({ id, ...raw }),
    numbers,
    choices: { stuff: { from: ['known', 'near'] } },
    parts,
    causes: {
      techLevel: [stuffTier === 'near' ? 0.54 : 0.36, 1.0],
      spanM: [span * 0.4, span * 2.5],
    },
    wants: wantsForBaseRecord(id, 'station-kind', summary),
    imagined,
    brokenRule: imagined ? 'requires stuff tier marked none in kinds.json' : undefined,
  };
}

function clampStepToTech(step: number, imagined: boolean): number {
  if (imagined) return 0.92;
  if (step <= 1) return 0.24;
  if (step === 2) return 0.36;
  if (step === 3) return 0.5;
  if (step === 4) return 0.66;
  return 0.8;
}

export function wrapCraftRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 17);
  const step = asNumber(raw.step, 2);
  const craft = asRecord(raw.craft);
  const need = asRecord(raw.need);
  const fuels = Array.isArray(craft.fuel) ? craft.fuel.map(String) : [];
  const driveTag = typeof craft.drive === 'string' ? craft.drive : '';
  const ruleText = typeof raw.rule === 'string' ? raw.rule : undefined;
  const bent =
    step >= 7 ||
    driveTag === 'bent' ||
    typeof craft.bend === 'string' ||
    Boolean(craft.bent) ||
    Boolean(ruleText) ||
    fuels.some(f => f === 'antimatter-beam' || f === 'bent' || f === 'field');
  const brokenText = typeof craft.broken === 'string' ? craft.broken : ruleText;
  const imagined = bent || Boolean(brokenText);
  const far = asNumber(need.far, 0);
  const to = asString(need.to, 'orbit');
  const wants: SpaceWantTag[] =
    step >= 5 || far > 1e5
      ? ['go-to-the-stars', 'carry']
      : to === 'watch' || summary.includes('telescope') || summary.includes('probe')
        ? ['watch', 'relay']
        : summary.includes('ore') || summary.includes('mine') || summary.includes('ice')
          ? ['mine', 'carry']
          : ['carry'];
  const numbers = collectNumericHandles(raw, ['craft', 'need']);
  const techMin = clampStepToTech(step, imagined);
  return {
    id,
    name: id,
    summary,
    family: 'ship',
    provisions: travelling,
    sourceGroup: 'craft',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices:
      typeof craft.join === 'string'
        ? { 'craft.join': { from: ['bolt', 'weld', 'spun', 'grown'] } }
        : {},
    parts: {
      craft: { fits: ['craft.drive'] },
      need: { fits: ['craft.need'] },
      look: { fits: ['craft.look'] },
    },
    causes: {
      techLevel: [techMin, 1.0],
      step: [Math.max(1, step - 0.5), step + 1.5],
    },
    wants,
    imagined,
    brokenRule: brokenText ?? (imagined ? 'reactionless or field-bent propulsion rule' : undefined),
  };
}

export function wrapInstrumentRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const summary = asString(raw.base, id);
  const peopleId = asString(raw.people, 'harbour-city-now');
  const seed = asNumber(raw.seed, 101);
  const stepText = asString(raw.step, 'today');
  const need = asRecord(raw.need);
  const place = asRecord(raw.place);
  const where = asString(place.where, 'ground');
  const signal = asString(need.signal, 'light');
  const imagined = stepText === 'far' && (signal === 'gravity-lens' || Boolean(raw.bent));
  const techMin =
    stepText === 'stone'
      ? 0.05
      : stepText === 'brass'
        ? 0.16
        : stepText === 'domes'
          ? 0.26
          : stepText === 'today'
            ? 0.38
            : 0.62;
  const wants: SpaceWantTag[] = signal === 'radio' ? ['watch', 'relay'] : ['watch'];
  return {
    id,
    name: id,
    summary,
    family: 'instrument',
    provisions: remote,
    sourceGroup: 'instrument',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers: collectNumericHandles(raw, ['need', 'place', 'state']),
    choices: {
      'place.where': { from: [where, 'ground', 'low', 'far', 'moon'] },
    },
    parts: {
      need: { fits: ['instrument.need'] },
      place: { fits: ['instrument.place'] },
    },
    causes: {
      techLevel: [techMin, 1.0],
      where: [where],
    },
    wants,
    imagined,
    brokenRule: typeof raw.bent === 'string' ? raw.bent : undefined,
  };
}

export function wrapAlienMachineRecord(id: string, raw: Readonly<Record<string, unknown>>): SpaceDesignBase {
  const name = asString(raw.name, id);
  const summary = asString(raw.what, name);
  const peopleId = asString(raw.people, 'latch');
  const seed = asNumber(raw.seed, 11);
  const level = asNumber(raw.level, 1);
  const bent = typeof raw.bent === 'string' ? raw.bent : undefined;
  const imagined = level >= 4 || Boolean(bent);
  const varsObj = asRecord(raw.vars);
  const numbers: Record<string, NumberHandle> = {};
  for (const [varKey, specVal] of Object.entries(varsObj)) {
    const spec = asRecord(specVal);
    const lo = asNumber(spec.lo, 0);
    const hi = asNumber(spec.hi, 0);
    if (hi > lo) {
      numbers[`vars.${varKey}.v`] = {
        range: [lo, hi],
        scale: hi / Math.max(lo, 1e-6) > 10 ? 'log' : 'linear',
      };
    }
  }
  const partsObj = asRecord(raw.parts);
  const parts: Record<string, PartSlotSpec> = {};
  for (const [partName, partVal] of Object.entries(partsObj)) {
    const pRec = asRecord(partVal);
    const kind = asString(pRec.kind, 'lump');
    parts[`parts.${partName}`] = { fits: [`alien.${kind}`] };
  }
  const needStr = asString(raw.need, 'make');
  const wants: SpaceWantTag[] =
    needStr === 'mine' || needStr === 'dig'
      ? ['mine']
      : needStr === 'speak'
        ? ['relay']
        : needStr === 'count' || needStr === 'know'
          ? ['watch']
          : needStr === 'light'
            ? ['gather-light']
            : needStr === 'reach'
              ? ['carry']
              : ['live'];
  return {
    id,
    name,
    summary,
    family: 'alien-machine',
    provisions: { ...resident, checkHands: true },
    sourceGroup: 'alien-machine',
    author: 'hand',
    peopleId,
    seed,
    body: deepFreezeClone(raw),
    numbers,
    choices: {},
    parts,
    causes: {
      techLevel: [(level - 1) * 0.25, Math.min(1, level * 0.28 + 0.15)],
      people: [peopleId],
    },
    wants,
    imagined,
    brokenRule: bent,
  };
}

export function parseFlightRocketText(
  id: string,
  text: string,
  sourceGroup: 'green' | 'little',
  flightPath: string,
): SpaceDesignBase {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const header = (lines[0] ?? 'rocket orbit 50000 28 3 0.9 11').split(/\s+/);
  const destination = header[1] ?? 'orbit';
  const startMassKg = asNumber(Number(header[2]), 50000);
  const heightM = asNumber(Number(header[3]), 28);
  const crew = Math.max(0, Math.round(asNumber(Number(header[4]), 2)));
  const seed = Math.max(1, Math.round(asNumber(Number(header[6]), 17)));
  const stages = lines.filter(l => l.startsWith('stage ')).length || 2;
  const body: Record<string, unknown> = {
    v: 1,
    id,
    kind: 'rocket',
    step: 2,
    flightPath,
    destination,
    stages,
    need: {
      crew,
      load: Math.max(250, startMassKg * 0.03),
      more: destination === 'orbit' ? 3800 : 6200,
    },
    craft: {
      heightM,
      startMassKg,
      join: 'bolt',
      trad: 315,
    },
  };
  return {
    id,
    name: id,
    summary: `${sourceGroup} multi-stage flight vehicle (${stages} stages, ${Math.round(heightM)} m tall)`,
    family: 'ship',
    provisions: travelling,
    sourceGroup,
    author: 'hand',
    peopleId: 'harbour-city-now',
    seed,
    body: deepFreezeClone(body),
    numbers: collectNumericHandles(body, ['need', 'craft']),
    choices: { 'craft.join': { from: ['bolt', 'weld'] } },
    parts: {
      need: { fits: ['craft.need'] },
      craft: { fits: ['craft.drive'] },
    },
    causes: {
      techLevel: [0.32, 0.78],
      crew: [Math.max(0, crew - 1), Math.max(4, crew + 4)],
    },
    wants: ['carry'],
    imagined: false,
  };
}
