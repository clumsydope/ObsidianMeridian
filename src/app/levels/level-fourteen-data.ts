import { CardinalDirection } from '../world/world-types';

export type WeimarThreadColor = 'ivory' | 'crimson' | 'charcoal';

export interface WeimarCubeOrientation {
  top: WeimarThreadColor;
  bottom: WeimarThreadColor;
  north: WeimarThreadColor;
  south: WeimarThreadColor;
  east: WeimarThreadColor;
  west: WeimarThreadColor;
}

export type LevelFourteenTileKind = 'linen' | 'spawn' | 'peg' | 'loom';

export interface LevelFourteenLoomTarget {
  id: string;
  label: string;
  gridX: number;
  gridZ: number;
  rule: WeimarThreadColor;
}

export interface LevelFourteenPeg {
  gridX: number;
  gridZ: number;
  variant: number;
}

export interface LevelFourteenBoardData {
  size: number;
  spawn: { x: number; z: number };
  tiles: LevelFourteenTileKind[][];
  ruleGrid: (WeimarThreadColor | null)[][];
  targets: LevelFourteenLoomTarget[];
  pegs: LevelFourteenPeg[];
}

export const WEIMAR_OPTIMAL_PAR = 41;

export const INITIAL_WEIMAR_ORIENTATION: WeimarCubeOrientation = {
  top: 'ivory',
  bottom: 'ivory',
  north: 'crimson',
  south: 'crimson',
  east: 'charcoal',
  west: 'charcoal',
};

export function rollWeimarOrientation(
  current: WeimarCubeOrientation,
  dir: CardinalDirection,
): WeimarCubeOrientation {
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

export function formatWeimarThreadLabel(color: WeimarThreadColor): string {
  if (color === 'ivory') return 'Ivory';
  if (color === 'crimson') return 'Crimson';
  return 'Charcoal';
}

// 7x7 Weimar Loom textile puzzle (verified solvable in 41 optimal moves)
// Legend:
//   'S' = shuttle spawn dock
//   '.' = raw linen walkway
//   '#' = timber heddle peg (impassable)
//   'I' = ivory loom target tile (4 total)
//   'R' = crimson loom target tile (4 total)
//   'C' = charcoal loom target tile (4 total)
const WEIMAR_LAYOUT: readonly string[] = [
  'I.R#C..',
  '..I.C..',
  '..#.#..',
  '.CR.R..',
  '..#S#..',
  '.I...C.',
  '..R..I.',
];

export function buildLevelFourteenBoard(): LevelFourteenBoardData {
  const size = WEIMAR_LAYOUT.length;
  const tiles: LevelFourteenTileKind[][] = [];
  const ruleGrid: (WeimarThreadColor | null)[][] = [];
  const targets: LevelFourteenLoomTarget[] = [];
  const pegs: LevelFourteenPeg[] = [];
  let spawn = { x: 3, z: 4 };

  for (let z = 0; z < size; z++) {
    const row: LevelFourteenTileKind[] = [];
    const ruleRow: (WeimarThreadColor | null)[] = [];
    const line = WEIMAR_LAYOUT[z];

    for (let x = 0; x < size; x++) {
      const ch = line[x] ?? '.';
      if (ch === '#') {
        row.push('peg');
        ruleRow.push(null);
        pegs.push({
          gridX: x,
          gridZ: z,
          variant: (x * 7 + z * 5) % 4,
        });
      } else if (ch === 'S') {
        row.push('spawn');
        ruleRow.push(null);
        spawn = { x, z };
      } else if (ch === 'I' || ch === 'R' || ch === 'C') {
        const rule: WeimarThreadColor =
          ch === 'I' ? 'ivory' : ch === 'R' ? 'crimson' : 'charcoal';
        row.push('loom');
        ruleRow.push(rule);
        targets.push({
          id: `loom-${x}-${z}`,
          label: `${formatWeimarThreadLabel(rule)} (${x + 1},${z + 1})`,
          gridX: x,
          gridZ: z,
          rule,
        });
      } else {
        row.push('linen');
        ruleRow.push(null);
      }
    }

    tiles.push(row);
    ruleGrid.push(ruleRow);
  }

  return { size, spawn, tiles, ruleGrid, targets, pegs };
}

export function levelFourteenGridToWorld(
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
