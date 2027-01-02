import type { ToolPlug as Plug } from '../../session/plug/cards';

export default {
  id: 'world-sound',
  name: 'Physical sound',
  ticket: 'sound',
  reads: ['sound', 'contact', 'weather', 'waters', 'happenings', 'substances', 'ground', 'life', 'peoples', 'vehicles', 'planet', 'changes'],
  gives: { sound: {
    from: ['contact', 'weather', 'waters', 'happenings', 'substances', 'ground', 'life', 'peoples', 'vehicles', 'planet', 'changes'],
    open: async (take, universe) => (await import('./addressed')).openSound(take, universe),
  } },
  jobs: async takeFor => (await import('./around/jobs')).soundJobs(takeFor),
  fields: { open: async () => (await import('./field')).soundFields },
  doctor: async (ask, take) => (await import('./doctor')).soundDoctor(ask, take),
  verbs: [{
    order: 38, name: 'sound', words: 'studio [NAME or LATITUDE LONGITUDE SPEED]|list|explain NAME|hear NAME|far CROWD|vary NAME|blend NAME NAME|room|ears NAME|live NAME|now|quiet|sources ADDRESS DX DY DZ HEIGHT CELL AREA RADIUS REACH|about LATITUDE LONGITUDE [SPEED]',
    actions: { studio: [0, 3], list: [0, 0], explain: [1, 1], hear: [1, 1], far: [1, 1], vary: [1, 1], blend: [2, 2], room: [0, 0], ears: [1, 1], live: [1, 1], now: [0, 0], quiet: [0, 0], sources: [9, 9], about: [2, 3] },
    help: 'Use sound studio for records, or add a record name or latitude and longitude to export WAV. Edit causes with --change name=value and materials with --stuff slot=name. What things sound like, by their causes and materials: numbers, loudness by band and a WAV file; ears, live: two ears in the room; about: what a walker hears at a latitude and longitude of the world at --address, in dB, with why, m/s for speed. Add --seconds 0.2 to 20 for levels by ear, slope in dB per octave, modulation and mixer operations per block',
    example: 'sound hear footstep --stuff ground=snow', photographExample: 'sound hear footstep --stuff ground=snow --change weightKg=80',
    options: ['at', 'seconds', 'change', 'medium', 'pull', 'stuff', 'wet', 'number', 'many'],
    answer: async ask => {
      const [action] = ask.args;
      if (action === 'sources') return (await import('./source-verb')).soundSourceVerb(ask);
      if (action === 'about') return (await import('./about-verb')).aboutVerb(ask);
      if (action === 'live' || action === 'now' || action === 'quiet') {
        return ask.page ? ask.page('sound') : { ok: false, error: { kind: 'part-not-in-yet', what: 'live playback without a page' } };
      }
      return (await import('./studio.dev')).studioVerb(ask);
    },
  }],
} satisfies Plug;
