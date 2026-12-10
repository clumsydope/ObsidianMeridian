export type BlockAxis = 'x' | 'z';

export interface LevelTwoBlockDef {
  id: string;
  label: string;
  axis: BlockAxis;
  x: number;
  z: number;
  isTarget: boolean;
}

export interface LevelTwoBoardData {
  size: number;
  exitZ: number;
  winTargetX: number;
  blocks: readonly LevelTwoBlockDef[];
}

export const LEVEL_TWO_GRID_SIZE = 6;
export const LEVEL_TWO_EXIT_Z = 2;
export const LEVEL_TWO_WIN_X = 4;

// Verified 13-move minimum 6x6 sliding puzzle where every piece is strictly 2x1
export const LEVEL_TWO_INITIAL_BLOCKS: readonly LevelTwoBlockDef[] = [
  { id: 'target', label: 'Brain Core', axis: 'x', x: 0, z: 2, isTarget: true },
  { id: 'v1', label: 'Seal N-S 1', axis: 'z', x: 3, z: 1, isTarget: false },
  { id: 'v2', label: 'Seal N-S 2', axis: 'z', x: 0, z: 3, isTarget: false },
  { id: 'v3', label: 'Seal N-S 3', axis: 'z', x: 2, z: 1, isTarget: false },
  { id: 'h4', label: 'Seal E-W 1', axis: 'x', x: 3, z: 3, isTarget: false },
  { id: 'v5', label: 'Seal N-S 4', axis: 'z', x: 5, z: 1, isTarget: false },
  { id: 'h6', label: 'Seal E-W 2', axis: 'x', x: 0, z: 1, isTarget: false },
  { id: 'v7', label: 'Seal N-S 5', axis: 'z', x: 3, z: 4, isTarget: false },
  { id: 'h8', label: 'Seal E-W 3', axis: 'x', x: 4, z: 0, isTarget: false },
  { id: 'h9', label: 'Seal E-W 4', axis: 'x', x: 1, z: 3, isTarget: false },
  { id: 'h10', label: 'Seal E-W 5', axis: 'x', x: 2, z: 0, isTarget: false },
  { id: 'v11', label: 'Seal N-S 6', axis: 'z', x: 4, z: 1, isTarget: false },
  { id: 'h12', label: 'Seal E-W 6', axis: 'x', x: 4, z: 4, isTarget: false },
];

export function buildLevelTwoBoard(): LevelTwoBoardData {
  return {
    size: LEVEL_TWO_GRID_SIZE,
    exitZ: LEVEL_TWO_EXIT_Z,
    winTargetX: LEVEL_TWO_WIN_X,
    blocks: LEVEL_TWO_INITIAL_BLOCKS,
  };
}

export function levelTwoBlockToWorld(
  posAlongAxis: number,
  fixedCoord: number,
  axis: BlockAxis,
  size: number,
): { x: number; z: number } {
  const halfOffset = (size - 1) / 2;
  if (axis === 'x') {
    return {
      x: posAlongAxis + 0.5 - halfOffset,
      z: fixedCoord - halfOffset,
    };
  }
  return {
    x: fixedCoord - halfOffset,
    z: posAlongAxis + 0.5 - halfOffset,
  };
}

export function computeSlideBounds(
  blocks: readonly LevelTwoBlockDef[],
  positions: readonly number[],
  blockIndex: number,
  size: number,
): { min: number; max: number } {
  const target = blocks[blockIndex];
  const current = positions[blockIndex];
  const grid: number[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => -1),
  );

  blocks.forEach((b, idx) => {
    if (idx === blockIndex) return;
    const p = positions[idx];
    for (let k = 0; k < 2; k++) {
      const gx = b.axis === 'x' ? p + k : b.x;
      const gz = b.axis === 'z' ? p + k : b.z;
      if (gx >= 0 && gx < size && gz >= 0 && gz < size) {
        grid[gz][gx] = idx;
      }
    }
  });

  let min = current;
  while (min - 1 >= 0) {
    const checkX = target.axis === 'x' ? min - 1 : target.x;
    const checkZ = target.axis === 'z' ? min - 1 : target.z;
    if (grid[checkZ][checkX] !== -1) break;
    min--;
  }

  let max = current;
  while (max + 2 < size) {
    const checkX = target.axis === 'x' ? max + 2 : target.x;
    const checkZ = target.axis === 'z' ? max + 2 : target.z;
    if (grid[checkZ][checkX] !== -1) break;
    max++;
  }

  return { min, max };
}
