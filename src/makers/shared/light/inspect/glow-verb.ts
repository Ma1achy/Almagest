import { add, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { TWELVE_BANDS } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Take } from '../../../../universe/address/faces';
import { WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { sayLightFault } from '../face';
import { askGlowVerb, compareNightAcrossViews, doctorGlow } from '../feeds';
import { LAMP_FEEDS, type LampFeed } from '../gives';
import { parseBandFlag, type SpectrumAsk, type SpectrumFault } from '../inspect';
import { validateGivesReading, validateTakesReading } from '../reading';
import { lightAnswer } from '../sources/answer';

export interface GlowDoctorAsk {
  readonly address: string | null;
  readonly moment: Moment;
}

export interface GlowDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

function parseDirection(text?: string): Vector3 | undefined {
  if (!text) return [1, 0, 0];
  const parts = text.split(',');
  if (parts.length !== 3 || parts.some(part => !part.trim())) return undefined;
  const vector: Vector3 = [Number(parts[0]), Number(parts[1]), Number(parts[2])];
  const size = len(vector);
  if (size > 0 && Number.isFinite(size)) return unit(vector);
  return undefined;
}

function parseBoolFlag(text?: string): boolean {
  if (!text) return false;
  const low = text.trim().toLowerCase();
  return low === '1' || low === 'true' || low === 'yes';
}

export async function askLiveGlowVerb(ask: SpectrumAsk): Promise<Result<unknown, SpectrumFault>> {
  const [action, key] = ask.args;
  if (!action || !['at', 'why', 'overlay', 'doctor'].includes(action)) {
    return failed({ kind: 'usage', say: 'Choose at, why, overlay or doctor for glow.' });
  }
  const address = key ?? ask.address;
  if (!address || address.startsWith('sample:')) {
    return failed({ kind: 'usage', say: 'Give a canonical world address for glow.' });
  }
  const direction = parseDirection(ask.flags.direction);
  const cellM = ask.flags.cell !== undefined ? Number(ask.flags.cell) : 1000;
  const heightM = ask.flags.height !== undefined ? Number(ask.flags.height) : undefined;
  const disturbance = ask.flags.disturbance !== undefined ? Number(ask.flags.disturbance) : undefined;
  if (!direction || !(cellM > 0 && Number.isFinite(cellM))) {
    return failed({ kind: 'usage', say: 'Give a nonzero --direction x,y,z and positive --cell in metres.' });
  }
  if (heightM !== undefined && !Number.isFinite(heightM)) {
    return failed({ kind: 'usage', say: 'Give a finite --height in metres.' });
  }
  if (disturbance !== undefined && !(disturbance >= 0 && disturbance <= 1)) {
    return failed({ kind: 'usage', say: 'Give --disturbance between 0 and 1.' });
  }

  let feeds: LampFeed[] | undefined;
  if (ask.flags.from !== undefined) {
    feeds = [];
    for (const raw of ask.flags.from.split(',')) {
      const feed = LAMP_FEEDS.find(id => id === raw.trim());
      if (!feed) return failed({ kind: 'usage', say: 'Choose glow feeds from ' + LAMP_FEEDS.join(', ') + '.' });
      feeds.push(feed);
    }
  }

  const bandParsed = parseBandFlag(ask.flags.band ?? 'visible');
  if (!bandParsed.ok) return failed({ kind: 'usage', say: sayLightFault(bandParsed.error) });
  const band = bandParsed.value[0] ?? TWELVE_BANDS[5]!;

  const face = await ask.take('light');
  if (!face.ok) return face;
  const opened = await face.value.of({ address, moment: ask.moment });
  if (!opened.ok) return opened;
  if (!opened.value.glowAt) {
    return failed({ kind: 'part-not-in-yet', what: 'local glow sources at ' + address });
  }

  const spot = { direction, cellM, ...(heightM !== undefined && { heightM }) };
  const gathered = await opened.value.glowAt(spot, {
    feeds,
    includeSpace: parseBoolFlag(ask.flags.space),
    inCave: parseBoolFlag(ask.flags.cave),
    swimmerDisturbance01: disturbance,
  });
  if (!gathered.ok) return gathered;

  const allEmitters = [...gathered.value.emitters, ...gathered.value.systemEmitters];
  if (action === 'doctor') {
    const audit = doctorGlow({ things: gathered.value.hotThings, emitters: allEmitters, moment: ask.moment });
    if (!audit.ok) {
      return succeeded({
        action: 'doctor',
        address,
        momentTicks: String(ask.moment),
        state: 'fault',
        fault: audit.error,
        notes: gathered.value.notes,
      });
    }
    return succeeded({
      action: 'doctor',
      address,
      momentTicks: String(ask.moment),
      report: audit.value,
      notes: gathered.value.notes,
    });
  }

  const reply = askGlowVerb(action, {
    address,
    moment: ask.moment,
    cellAreaM2: cellM * cellM,
    emitters: allEmitters,
    hotThings: gathered.value.hotThings,
    band,
  });
  if (!reply.ok) {
    return reply.error.kind === 'usage'
      ? failed(reply.error)
      : failed({ kind: 'outside-law', law: 'Light', says: sayLightFault(reply.error.fault) });
  }

  if (action === 'at' && gathered.value.emitters.length > 0) {
    const basePos = gathered.value.emitters[0]!.positionAt;
    const baseDir = unit(basePos);
    const down: Vector3 = [-baseDir[0], -baseDir[1], -baseDir[2]];
    const views = compareNightAcrossViews(
      address,
      gathered.value.emitters,
      [
        {
          name: 'near-ground',
          observerPositionM: add(basePos, baseDir, Math.max(50, cellM)),
          observerNormal: down,
          sample: { pixelRad: 0.001, normal: down, toEye: baseDir, asymmetryG: 0.3 },
        },
        {
          name: 'low-orbit',
          observerPositionM: scale(baseDir, len(basePos) + 200000),
          observerNormal: down,
          sample: { pixelRad: 0.001, normal: down, toEye: baseDir, asymmetryG: 0.3 },
        },
      ],
      ask.moment,
      band,
    );
    if (views.ok) {
      return succeeded({
        ...reply.value,
        spot,
        views: views.value.views.map(v => ({
          name: v.name,
          irradianceWm2: v.reading.totalIrradianceWm2,
          beamCount: v.beamCount,
          restCount: v.restCount,
          relativePacketError: v.relativePacketError,
        })),
        notes: gathered.value.notes,
      });
    }
  }

  return succeeded({
    ...reply.value,
    spot,
    notes: gathered.value.notes,
    ...(action === 'why' && { hotThings: gathered.value.hotThings }),
  });
}

export async function lightDoctor(ask: GlowDoctorAsk, take: Take): Promise<GlowDoctorLine> {
  if (ask.address === null) {
    return { of: 'light target', state: 'late', says: 'No place selected for the spectrum.', next: 'spectrum at sky' };
  }
  const address = ask.address || WHOLE_UNIVERSE;
  const face = await take('light');
  if (!face.ok) {
    return { of: 'light target', state: 'late', says: 'Light face did not open: ' + face.error.kind, next: 'spectrum at sky' };
  }
  const opened = await face.value.of({ address, moment: ask.moment });
  if (!opened.ok) {
    return { of: 'light target', state: 'late', says: 'No light reading at ' + address + ' (' + opened.error.kind + ').', next: 'spectrum at sky' };
  }
  const visible = TWELVE_BANDS[5]!;
  const emission = opened.value.gives(visible);
  if (!emission.ok) {
    return { of: 'light target', state: 'fails', says: 'Visible emission failed at ' + address, next: 'spectrum doctor ' + address };
  }
  const validGives = lightAnswer(validateGivesReading(emission.value));
  if (!validGives.ok) {
    return { of: 'light target', state: 'fails', says: 'Unattributed visible watts at ' + address, next: 'spectrum doctor ' + address };
  }
  const shares = opened.value.takes(visible);
  if (shares.ok) {
    const validTakes = lightAnswer(validateTakesReading(shares.value));
    if (!validTakes.ok) {
      return { of: 'light target', state: 'fails', says: 'Absorption partition broken at ' + address, next: 'spectrum doctor ' + address };
    }
  }
  if (opened.value.glowAt) {
    const glow = await opened.value.glowAt({ direction: [1, 0, 0], cellM: 1000 }, { includeSpace: true });
    if (glow.ok) {
      const audit = doctorGlow({
        things: glow.value.hotThings,
        emitters: [...glow.value.emitters, ...glow.value.systemEmitters],
        moment: ask.moment,
      });
      if (!audit.ok) {
        const says = audit.error.kind === 'unlit-hot-things'
          ? audit.error.missing[0]?.says ?? 'Hot thing above 700 K lacks a lamp record.'
          : audit.error.faults[0]?.why ?? 'Emitter validation failed.';
        return { of: 'light glow', state: 'fails', says, next: 'glow doctor ' + address };
      }
      return { of: 'light target', state: 'healthy', says: audit.value.says, next: 'glow why ' + address };
    }
  }
  return { of: 'light target', state: 'healthy', says: 'Spectrum target is ' + (ask.address || 'the sky'), next: 'spectrum doctor ' + (ask.address || 'sky') };
}
