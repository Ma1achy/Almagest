import type { Land } from '../land/ground/relief';
import type { MapNote } from './ground/relief';
import type { Asked, InWater } from '../../../makers/sea/plan';
import type { CloudJob } from './air/weather';
import type { Planet } from '../../../engine/worlds/living/record';
import type { Maker } from '../../../makers/ground/core';

export interface MarkJob { id: number; marks: { land: Land; radiusM: number; map: MapNote | null } }
export interface GroundJob { id: number; ground: { land: Land; radiusM: number; map: MapNote | null } }
export type LifeJob = { id: number; planet: Planet; radiusM: number; pages?: CloudJob; lumps?: true; sea?: Asked; sheet?: true; light?: { water: InWater; shares: number[][] }; river?: { maker: Maker; n: number; sideM: number } };
