import { CardinalDirection } from '../world/world-types';

export type DieFace = '7ball' | 2 | 3 | 4 | 5 | 6;

export interface DieOrientation {
  top: DieFace;
  bottom: DieFace;
  north: DieFace;
  south: DieFace;
  east: DieFace;
  west: DieFace;
}

export type LevelOneTileType = 'basalt' | 'void' | 'pillar' | 'goal' | 'spawn';

export interface LevelOneGoal {
  id: string;
  label: string;
  gridX: number;
  gridZ: number;
  patternDirection: CardinalDirection;
}

export interface LevelOneBoardData {
  size: number;
  spawn: { x: number; z: number };
  tiles: LevelOneTileType[][];
  goals: LevelOneGoal[];
  pillars: { x: number; z: number; height: number }[];
}

export const INITIAL_DIE_ORIENTATION: DieOrientation = {
  top: '7ball',
  bottom: 6,
  north: 2,
  south: 5,
  east: 3,
  west: 4,
};

export function rollDieOrientation(
  current: DieOrientation,
  dir: CardinalDirection,
): DieOrientation {
  switch (dir) {
    case 'north':
      return {
        top: current.south,
        bottom: current.north,
        north: current.top,
        south: current.bottom,
        east: current.east,
        west: current.west,
      };
    case 'south':
      return {
        top: current.north,
        bottom: current.south,
        north: current.bottom,
        south: current.top,
        east: current.east,
        west: current.west,
      };
    case 'east':
      return {
        top: current.west,
        bottom: current.east,
        north: current.north,
        south: current.south,
        east: current.top,
        west: current.bottom,
      };
    case 'west':
      return {
        top: current.east,
        bottom: current.west,
        north: current.north,
        south: current.south,
        east: current.bottom,
        west: current.top,
      };
  }
}

export function formatDieFaceLabel(face: DieFace): string {
  return face === '7ball' ? '7-Ball' : String(face);
}

// 11x11 twilight basalt puzzle island
// Legend: '.' = basalt, '_' = void chasm, '#' = basalt pillar, 'S' = spawn, 'G' = 7-Ball goal
const BOARD_LAYOUT: string[] = [
  '__......___',
  '_..#..#..__',
  '.........._',
  '..G..#.....',
  '.......#...',
  '.S.#.G...#.',
  '....#......',
  '_....._..G.',
  '__#..._....',
  '___.....#._',
  '____....___',
];

export function buildLevelOneBoard(): LevelOneBoardData {
  const size = BOARD_LAYOUT.length;
  const tiles: LevelOneTileType[][] = [];
  const goals: LevelOneGoal[] = [];
  const pillars: { x: number; z: number; height: number }[] = [];
  let spawn = { x: 1, z: 5 };

  for (let z = 0; z < size; z++) {
    const row: LevelOneTileType[] = [];
    const line = BOARD_LAYOUT[z];
    for (let x = 0; x < size; x++) {
      const ch = line[x] ?? '_';
      if (ch === '_') {
        row.push('void');
      } else if (ch === '#') {
        row.push('pillar');
        pillars.push({
          x,
          z,
          height: 1.25 + ((x * 5 + z * 3) % 4) * 0.14,
        });
      } else if (ch === 'S') {
        row.push('spawn');
        spawn = { x, z };
      } else if (ch === 'G') {
        row.push('goal');
        goals.push({
          id: `goal-${goals.length + 1}`,
          label: `Seal 0${goals.length + 1}`,
          gridX: x,
          gridZ: z,
          patternDirection:
            goals.length === 0 ? 'east' : goals.length === 1 ? 'south' : 'north',
        });
      } else {
        row.push('basalt');
      }
    }
    tiles.push(row);
  }

  return { size, spawn, tiles, goals, pillars };
}

export function levelOneGridToWorld(
  gridX: number,
  gridZ: number,
  size: number,
): { x: number; z: number } {
  const half = (size - 1) / 2;
  return {
    x: gridX - half,
    z: gridZ - half,
  };
}
