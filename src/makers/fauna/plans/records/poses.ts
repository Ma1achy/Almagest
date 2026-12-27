import type { Stance } from '../stance';
const f = 'fore<body';
export const POSES: Record<string, Record<string, Stance>> = { dabble: { stand: {} },
  threestep: {
    stand: { trunk: { yaw: 3 }, step: { [f + '+']: [0.10, 0.02, 0], [f + '-']: [-0.10, -0.01, 0] }, bend: { neck: [4, -22, 1.6], tail: [6, 14, 1.4], head: [2, -14], quill: [-10, 0] } },
      alert: { trunk: { yaw: -2, pitch: 2 }, step: { [f + '+']: [0.02, 0.01, 0], [f + '-']: [0.13, -0.01, 0] }, bend: { neck: [15, 26, 1.5], head: [-16, 22], tail: [22, -10, 1.4], quill: [26, 0], crown: [18, 0] } },
      graze: { trunk: { pitch: -5, move: [0, 0, -0.06] }, step: { [f + '+']: [0.22, 0.03, 0], [f + '-']: [-0.16, -0.02, 0] }, bend: { neck: [-128, 8, 0.7], head: [-6, 0], tail: [-4, -10] } },
      push: { trunk: { pitch: 13, move: [0.42, 0, 0.12] }, step: { mast: [-0.62, 0, 0] }, lift: ['fore'], bend: { [f + '+']: [66, 0, 0.5], [f + '-']: [48, 0, 0.5], neck: [-30, 0, 1], head: [16, 0], tail: [18, 0], quill: [-26, 0] } },
      draw: { trunk: { pitch: -10, move: [0, 0, 0.10] }, step: { [f + '+']: [-0.42, 0, 0], [f + '-']: [-0.20, 0, 0] }, lift: ['mast'], bend: { mast: [38, 0, 0.6], neck: [-22, 0, 1], head: [20, 0], tail: [30, 0], quill: [-26, 0] } } },
  glazier: { stand: { bend: { head: [4, -18], tail: [0, 12] } },   watch: { trunk: { pitch: 6 }, bend: { head: [-4, 30], tail: [2, -14], quill: [24, 0], squill: [24, 0] }, aim: { arm: [[-78, 24], [-66, -8], [-70, -10]] } },   set: { trunk: { pitch: -10 }, bend: { head: [-20, 4], arm: [20, -12, 0.8], palm: [40, 0], tail: [6, 10] } }, dig: { trunk: { pitch: -34, move: [0.03, 0, -0.01] }, bend: { head: [4, -10], arm: [-42, 0, 0.7], tail: [22, 0] } } },
  lampfisher: { stand: { step: { 'hind<body+': [-0.16, 0, 0], 'fore<body-': [0.14, 0, 0] }, bend: { neck: [0, -16, 1.4] } },   fish: { trunk: { pitch: -6 }, step: { 'hind<body+': [-0.20, 0.05, 0], 'fore<body-': [0.22, 0, 0], 'fore<body+': [-0.06, 0, 0] }, bend: { neck: [-10, 10, 1.3], head: [-14, 6] } } },
  twain: { stand: {} }, moorling: { stand: { free: true, bend: { line: [6, 4] } }, bank: { free: true, trunk: { roll: 14, pitch: 5 }, bend: { line: [10, -8], head: [-4, 10], spar: [6, 0], stream: [-4, 6] } } }, weir: { stand: {},   comb: { step: { 'hind<back+': [0.5, 0, 0], 'fore<back-': [-0.5, 0, 0] }, bend: { neck: [-4, 36, 1.25], head: [4, 16] } } } };
