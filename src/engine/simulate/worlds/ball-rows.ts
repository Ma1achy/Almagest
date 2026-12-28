import { Table } from '../../../core/memory/table';

export const BallRows = new Table('BALL', {
  dir: ['x', 'y', 'z', 'dist'], disc: ['sin', 'cos', 'radius', 'power'], plane: ['x', 'y', 'ahead', 'id:u32'], glow: ['r', 'g', 'b', 'star'], albedo: ['r', 'g', 'b', 'land'],
  pole: ['x', 'y', 'z', 'warm'], noon: ['x', 'y', 'z'], side: ['x', 'y', 'z'],
} as const);
export const SourceRows = new Table('SOURCE', { flux: ['r', 'g', 'b', 'ball:u32'], limb: ['r', 'g', 'b', 'strips:u32'] } as const);
export const BALL_FLOATS = 4 * BallRows.rows, SOURCE_FLOATS = 4 * SourceRows.rows, PAIR_FLOATS = 4;
