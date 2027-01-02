import { matchesOld } from './places';
import old from './gentle.reference.json';

matchesOld('wood', old.wood);
matchesOld('meadow', old.meadow, { shadeMoved: true });
matchesOld('edge', old.edge, { shadeMoved: true });
matchesOld('c-flowers', old['c-flowers']);
matchesOld('p-meadow', old['p-meadow'], { shadeMoved: true });
matchesOld('p-reeds', old['p-reeds']);
matchesOld('p-hedgerow', old['p-hedgerow'], { shadeMoved: true });
