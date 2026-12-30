import { entries, withScience } from '../../../search/field';

const ring = entries('planet', 'body', 'one ring', 'two numbers of the record', 'ringOf → the distance that tore the moon, or the Roche limit');

export const ringEdgeFields = withScience([
  ring('physics', 'ringEdge', 'Outer edge of its ring, from the middle of the world', 'planet radii', s => {
    const body = s.body();
    return body?.ring ? body.ring.outer / body.radius : null;
  }, ['planet.ring']),
], { physics: 'ringEdge' });
