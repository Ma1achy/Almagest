import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'star-life',
  name: 'Star life',
  ticket: 'star-life',
  onlyWith: 'imagined',
  reads: ['ages', 'magnetism', 'star-tree', 'changes', 'star-life'],
  finders: [
    { names: ['star-life', 'bloom'], read: async ask => (await import('./find')).findBlooms(ask) },
  ],
  gives: {
    'star-life': {
      from: ['ages', 'magnetism', 'star-tree', 'changes'],
      open: async (take, universe) => (await import('./catalogue-face')).catalogueStarLife(take, universe),
    },
  },
  world: {
    under: ['stars', 'systems'],
    open: async host => (await import('../../../engine/render/star-life/world')).starLifeWorld(host),
  },
  picture: {
    host: 'body',
    open: async lease => (await import('../../../engine/render/star-life/host.gpu')).openStarLifeHost(lease),
  },
  views: [
    {
      id: 'petrova',
      label: 'Petrova line (25.984 um)',
      sentence: 'Narrow 25.984 micrometre filter on the Astrophage drive line in pink-red, with veils and sparks near the stream.',
      bare: true,
    },
    {
      id: 'petrova-line-only',
      label: 'Petrova line only',
      sentence: 'Narrow 25.984 micrometre filter with off-band thermal continuum subtracted.',
      bare: true,
    },
  ],
  fields: { science: 'life', open: async () => (await import('./fields')).starLifeFields },
  doctor: async () => (await import('./health')).checkStarLife(),
  verbs: [{
    name: 'star-life',
    words: 'star|particle|inspect|history|light|petrova [ADDRESS]',
    inputs: 'action address?',
    actions: { star: [0, 0], particle: [0, 0], inspect: [0, 1], history: [0, 0], light: [0, 0], petrova: [0, 1] },
    needs: 'imagined life in this universe (open --change imagined=1)', example: 'star-life particle',
    flags: {
      years: 'years from the first landing',
      points: 'how many dates to tell',
      um: 'wavelength in micrometres',
      radii: 'distance from the Petrova stream in star radii',
      lineOnly: 'subtract off-band thermal continuum (1 or true)',
    },
    help: 'Read the cell design, check whether Astrophage could live here, inspect an outbreak or its 25.984 um Petrova filter at the clock date, tell what one landed cell would do to the star and its wet worlds over --years, or how a cell takes in and gives off light at --um. Outbreaks require imagined life.',
    answer: async ({ args: [action, target], flags, system, how, take, address, moment }) => {
      if (action === 'light') {
        const um = Number(flags.um ?? 25.984);
        if (!(um > 0)) return { ok: false, error: { kind: 'usage', say: 'Give --um as a wavelength above nothing' } };
        const { takenShare, warmthRadiance } = await import('./cell/light');
        return { ok: true, value: { wavelengthUm: um, takenShare: takenShare(um), warmthRadianceWm2SrM: warmthRadiance(um, 1) } };
      }
      if (action === 'particle') return { ok: true, value: (await import('./flight/particles')).ASTROPHAGE_PARTICLE };
      if (action === 'inspect') {
        const at = target ?? address;
        if (!at) return { ok: false, error: { kind: 'usage', say: 'Give a star address or use go star' } };
        return (await import('./inspect')).inspectStarLife(take, at, moment);
      }
      if (action === 'petrova') {
        const at = target ?? address;
        if (!at) return { ok: false, error: { kind: 'usage', say: 'Give a star address or use go star' } };
        const nearRadii = flags.radii !== undefined ? Number(flags.radii) : undefined;
        if (nearRadii !== undefined && !(nearRadii >= 0 && Number.isFinite(nearRadii))) {
          return { ok: false, error: { kind: 'usage', say: 'Give --radii as a non-negative number of star radii' } };
        }
        const lineOnly = flags.lineOnly === '1' || flags.lineOnly === 'true';
        return (await import('./petrova-verb')).petrovaReport(take, at, moment, { lineOnly, nearRadii });
      }
      if (!system) return { ok: false, error: { kind: 'usage', say: 'No star here. Use go star' } };
      const [{ starHostFromSystem }, { starLifeOfStar }] = await Promise.all([import('./spread/host'), import('./verb')]), star = starHostFromSystem(system);
      if (!star) return { ok: false, error: { kind: 'usage', say: 'The main star here is dead or is a black hole' } };
      if (action !== 'history') return { ok: true, value: starLifeOfStar(star, how) };
      const years = Number(flags.years ?? 1000), points = Number(flags.points ?? 21);
      if (!(years > 0 && Number.isFinite(years) && points >= 2)) return { ok: false, error: { kind: 'usage', say: 'Give --years above nothing and --points of 2 or more' } };
      const told = (await import('./growth/history')).infectedHistory(star, how, years, points);
      if (told.ok) return { ok: true, value: { star: star.starId, landing: 'one cell at year 0, no hunter', dates: told.value } };
      return { ok: false, error: { kind: 'usage', say: told.error.kind === 'imagined-life-off' ? 'Imagined life is off in this universe' : 'This star cannot have it. Ask star-life star why' } };
    },
  }],
} satisfies Plug;
