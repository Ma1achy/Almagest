import type { ToolPlug as Plug } from '../../../session/plug/cards';

export default {
  id: 'space-works',
  name: 'Space works',
  ticket: 'space-works',
  world: { under: ['stars'], async open(host) {
    const { openSpaceWorks } = await import('../../../engine/render/space-works/open');
    const { orbitAxesInScene, orbitFrame, outward } = await import('../../../session/star-systems/placement');
    return openSpaceWorks(host, (frame, system) => orbitFrame(frame, orbitAxesInScene(outward(system))));
  } },
  onlyWith: 'peoples',
  reads: ['births', 'peoples', 'journeys', 'works'],
  gives: {
    works: {
      from: ['births', 'peoples', 'journeys'],
      open: (take, universe) => import('../../../engine/simulate/space-works/face').then(module => module.openWorks(take, universe)),
    },
  },
  views: [{ id: 'swarm', label: 'Swarm orbits', sentence: 'Show collector shells and sampled collector positions.', flat: true, bare: true }],
  fields: { open: () => import('../../../engine/simulate/space-works/fields').then(module => module.worksFields) },
  doctor: (ask, take) => import('../../../engine/simulate/space-works/asked').then(module => module.worksDoctor(ask, take)),
  verbs: [{
    name: 'space-works', calculates: true, words: 'summary|stations|apart [WORK]|timeline [WORK]|swarm [COLLECTOR]|ground|light STAR|shade [BODY]|flight DESTINATION|bases [DESIGN]|audit [DESIGN]',
    inputs: 'action?:string target?:string', actions: { summary: [0, 0], stations: [0, 0], apart: [0, 1], timeline: [0, 1], swarm: [0, 1], ground: [0, 0], light: [1, 1], shade: [0, 1], flight: [1, 1], bases: [0, 1], audit: [0, 1] },
    help: 'Read dated space works, their material budgets and their effects on light. Mass is in kilograms and power is in watts.',
    flags: { address: 'star or body address', distance: 'metres from the star', band: 'spectral band', payload: 'payload in kilograms', crew: 'number of passengers and crew' }, example: 'space-works bases',
    answer: ask => import('../../../engine/simulate/space-works/asked').then(module => module.worksAsked(ask)),
  }],
} satisfies Plug;
