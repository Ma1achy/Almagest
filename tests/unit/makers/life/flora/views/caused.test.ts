import { matchesOld } from './places';
import old from './caused.reference.json';

matchesOld('l-alpine-1m', old['l-alpine-1m']);
matchesOld('l-mangrove', old['l-mangrove']);
matchesOld('l-rainforest', old['l-rainforest']);
matchesOld('l-steppe', old['l-steppe']);
matchesOld('l-tundra', old['l-tundra'], { evenly: 'sward' });
