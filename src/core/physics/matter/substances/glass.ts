// source: towns/architecture/buildings/matter.ts glass design transmission, here specified for a 4 mm pane, Beer-Lambert loss
export const PANE_M = .004;
export const windowLight = {
  wavelengthUm: [.38, .46, .55, .61, 5, 8],
  sent: [.004, .004, .004, .004, .004, 0],
  lossPerM: [.87, .87, .90, .86, .86, .86].map(transmitted => -Math.log(transmitted) / PANE_M),
  opticsSource: 'Soda-lime index. Visible transmission from the town glass design at 4 mm, unmeasured.',
};
