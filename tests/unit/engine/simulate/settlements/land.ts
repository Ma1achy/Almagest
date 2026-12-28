import { plainGround, wayFinderOn } from '../../../makers/settlements/settlement-ground';

export const ground = plainGround(), LAND = { surfaceFactory: () => ground, waysFactory: () => wayFinderOn(ground) };
