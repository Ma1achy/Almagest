import { Table } from '../../../../../core/memory/table';

export const ThreadRows = new Table('THREADS', { right: ['x', 'y', 'z', 'focal'], up: ['x', 'y', 'z', 'points'], ahead: ['x', 'y', 'z', 'hot'], eye: ['x', 'y', 'z'], size: ['width', 'height', 'blur'], line: 5 } as const);
export const PIECES_A_PASS = 5e5;
