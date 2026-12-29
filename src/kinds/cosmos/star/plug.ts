import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'stellar',
  name: 'Stars',
  ticket: '141',
  reads: ['ages', 'magnetism', 'changes', 'stars'],
  gives: {
    stars: {
      from: ['ages', 'magnetism', 'changes'],
      open: async take => (await import('./surface-reading')).stellarSurfaces(take),
    },
  },
  fields: { science: 'physics', open: async () => (await import('./sampled/fields')).starFields },
  doctor: async ({ address, moment }, take) => (await import('./sampled/health')).checkStar(address, moment, take),
  views: [{ id: 'accretion', label: 'Accretion and nova', sentence: 'Trace the gas stream, disc and expanding nova shell.', flat: true }],
  world: { under: ['stars'], open: async () => (await import('./accretion-view')).accretionView() },
  verbs: [{
    name: 'stellar', words: 'surface [ADDRESS]|eclipse [ADDRESS]|pair [ADDRESS]|kept PAIR', inputs: 'action target?',
    actions: { surface: [0, 1], eclipse: [0, 1], pair: [0, 1], kept: [1, 1] }, example: 'stellar kept dwarf-nova',
    options: ['height', 'distance'],
    flags: { observer: 'three comma-separated coordinates in system metres for eclipse', spot: 'latitude,longitude in degrees on the star', cell: 'width of the sampled cell in metres' },
    help: 'Read stellar activity, the surface at --spot latitude,longitude over a cell of --cell metres at --height metres, the wind at --distance metres, visible stellar area during an eclipse, or the flow, nova dates and shell of a feeding pair.',
    answer: async ask => {
      const address = ask.args[1] ?? ask.address;
      if (ask.args[0] === 'surface') return (await import('./surface-inspect')).inspectStellarSurface(ask.take, address, ask.moment, ask.flags);
      if (ask.args[0] === 'eclipse') return (await import('./eclipse-inspect')).inspectEclipse(ask.take, address, ask.moment, ask.flags.observer);
      return (await import('./feeding/inspect')).inspectFeeding(ask);
    },
  }],
} satisfies Plug;
