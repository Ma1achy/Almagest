/** Lizards, snakes, frogs and their kin, and four imagined ones, lying as their makers posed them (src/fauna/reptiles). No place holds them yet: who lives where is for the layers of a world to say. */
import { laidKind } from '../../craft/laid/kind';
import { crawlerMaker } from '../../fauna/reptiles/reptiles';

export const reptile = laidKind('reptile', crawlerMaker, { under: ['body'], imagined: true, sceneMs: 90000, wanted: () => null, layers: [{ cellM: 6000, reachM: 20000 }], *items() {} });
