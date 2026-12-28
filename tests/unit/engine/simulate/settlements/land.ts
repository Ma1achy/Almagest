import { plainGround, wayFinderOn } from '../../../makers/built/settlements/settlement-ground';

export const ground = plainGround(), LAND = { surfaceFactory: () => ground, waysFactory: () => wayFinderOn(ground) };
