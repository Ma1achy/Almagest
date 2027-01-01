import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'stellar',
  name: 'Stars',
  ticket: '141',
  reads: ['ages', 'magnetism', 'changes', 'stars', 'light', 'galaxy', 'star-tree', 'star-life'],
  finders: [
    { names: ['pulsar', 'pulsars'], read: async ask => (await import('./find')).findPulsars(ask) },
  ],
  gives: {
    stars: {
      from: ['ages', 'magnetism', 'changes'],
      open: async take => (await import('./surface-reading')).stellarSurfaces(take),
    },
  },
  picture: {
    host: 'body',
    open: async (lease, take) => (await import('./picture/host.gpu')).openStars(lease, take),
  },
  fields: { science: 'physics', open: async () => (await import('./sampled/fields')).starFields },
  doctor: async ({ address, moment }, take) => (await import('./sampled/health')).checkStar(address, moment, take),
  views: [{ id: 'accretion', label: 'Accretion and nova', sentence: 'Trace the gas stream, disc and expanding nova shell.', flat: true }],
  jobs: async () => [(await import('./sun/light')).starLight],
  world: { under: ['stars'], open: async host => (await import('./levels')).starWorld(host) },
  verbs: [{
    name: 'stellar', words: 'surface [ADDRESS]|variable [ADDRESS]|look [ADDRESS]|eclipse [ADDRESS]|pair [ADDRESS]|kept PAIR|close PAIR|cooling SUNS', inputs: 'action target?',
    actions: { surface: [0, 1], variable: [0, 1], look: [0, 1], eclipse: [0, 1], pair: [0, 1], kept: [1, 1], close: [1, 1], cooling: [1, 1] }, example: 'stellar kept dwarf-nova',
    options: ['height', 'distance'],
    flags: { observer: 'three comma-separated coordinates in system metres for eclipse', spot: 'latitude,longitude in degrees on the star', cell: 'width of the sampled cell in metres', gyr: 'age of the pair or of the white dwarf in thousand million years' },
    help: 'Read stellar activity, variability class and pulsation state, active light-picture regimes, the surface at --spot latitude,longitude over a cell of --cell metres at --height metres, the wind at --distance metres, visible stellar area during an eclipse, the flow, nova dates and shell of a feeding pair, a close pair from two stars to one at --gyr, or a white dwarf of SUNS as it cools toward a black dwarf.',
    answer: async ask => {
      const address = ask.args[1] ?? ask.address;
      if (ask.args[0] === 'surface') return (await import('./surface-inspect')).inspectStellarSurface(ask.take, address, ask.moment, ask.flags);
      if (ask.args[0] === 'variable') return (await import('./inspect-look')).inspectStellarVariable(ask.take, address, ask.moment);
      if (ask.args[0] === 'look') return (await import('./inspect-look')).inspectStellarLook(ask.take, address, ask.moment);
      if (ask.args[0] === 'close') return (await import('./close/inspect')).inspectClosePair(ask.args[1], ask.moment, ask.flags.gyr);
      if (ask.args[0] === 'cooling') return (await import('./close/cooled')).inspectCooling(ask.args[1], ask.flags.gyr);
      if (ask.args[0] === 'eclipse') return (await import('./eclipse-inspect')).inspectEclipse(ask.take, address, ask.moment, ask.flags.observer);
      return (await import('./feeding/inspect')).inspectFeeding(ask);
    },
  }],
} satisfies Plug;
