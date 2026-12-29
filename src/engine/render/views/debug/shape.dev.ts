import type { OnBare } from '../view-forms.dev';

const white = ['#000000', '#ffffff'];
const directions = ['#8080ff', '#808080', '#808000'];
const axes = 'Right red, up green, toward the eye blue. Read the angle to the eye';

export const shapeViews = [
  { id: 'wireframe', unit: 'px', range: [0, 1], colours: [...white].reverse(), scale: 'White at the edge, black one pixel inside' },
  { id: 'vertices', unit: 'px', range: [0, 2], colours: [...white].reverse(), scale: 'White at a corner, black two pixels away' },
  { id: 'triangle-size', unit: 'px²', logarithmic: true, colours: ['#000000', '#d03579', '#ffec53'], scale: 'Small black to large yellow by powers of ten' },
  { id: 'face-normals', unit: '°', range: [0, 180], colours: directions, scale: axes },
  { id: 'smooth-normals', unit: '°', range: [0, 180], colours: directions, scale: axes },
  { id: 'facing', unit: 'side', range: [0, 1], colours: ['#ff693d', '#48dcff'], scale: 'Back 0 orange, front 1 blue' },
  { id: 'normal-lines', unit: '°', range: [0, 180], colours: directions, scale: axes },
] as const;

export function triangle(id: typeof shapeViews[number]['id']): OnBare {
  const i = shapeViews.findIndex(view => view.id === id);
  const { scale, id: _id, ...key } = shapeViews[i]!;
  return { scale, look: { what: 'shape', channel: [i, 0, 0, 0], ...key } };
}
