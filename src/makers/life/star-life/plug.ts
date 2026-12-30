import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'star-life',
  name: 'Star life',
  ticket: 'star-life',
  onlyWith: 'imagined',
  reads: ['ages', 'magnetism', 'star-tree', 'changes', 'star-life'],
  gives: {
    'star-life': {
      from: ['ages', 'magnetism', 'star-tree', 'changes'],
      open: async (take, universe) => (await import('./catalogue-face')).catalogueStarLife(take, universe),
    },
  },
  fields: { science: 'life', open: async () => (await import('./fields')).starLifeFields },
  doctor: async () => (await import('./health')).checkStarLife(),
  verbs: [{
    name: 'star-life', words: 'star|particle|inspect|history|light [ADDRESS]', inputs: 'action address?', actions: { star: [0, 0], particle: [0, 0], inspect: [0, 1], history: [0, 0], light: [0, 0] }, needs: 'imagined life in this universe (open --change imagined=1)', example: 'star-life particle',
    flags: { years: 'years from the first landing', points: 'how many dates to tell', um: 'wavelength in micrometres' },
    help: 'Read the cell design, check whether Astrophage could live here, inspect an outbreak at the clock date, tell what one landed cell would do to the star and its wet worlds over --years, or how a cell takes in and gives off light at --um. Outbreaks require imagined life.',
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
