import { FloatingBlockSpec } from './rapier-cage-physics';

export interface LevelEightBoardData {
  size: number;
  exitY: number;
  exitZ: number;
  winTargetX: number;
  blocks: readonly FloatingBlockSpec[];
}

export const LEVEL_EIGHT_GRID_SIZE = 6;
export const LEVEL_EIGHT_EXIT_Y = 2;
export const LEVEL_EIGHT_EXIT_Z = 2;
export const LEVEL_EIGHT_WIN_X = 4;

/**
 * Verified 7-move interlocking 3D floating cage puzzle:
 * - 1× 2-long Butterfly Core target cube (X axis, y=2, z=2)
 * - 2× 3-long obstacle beams (Y and X axes)
 * - 3× 2-long obstacle beams (Y and Z axes)
 * Every block must move (with the Butterfly Core moving forward first to let Y2 drop) before escaping East at x=4.
 */
export const LEVEL_EIGHT_INITIAL_BLOCKS: readonly FloatingBlockSpec[] = [
  {
    id: 'target',
    label: 'Butterfly Core (2×1)',
    axis: 'x',
    x: 0,
    y: 2,
    z: 2,
    length: 2,
    isTarget: true,
  },
  {
    id: 'v3_a',
    label: 'Canopy Pillar (3×1)',
    axis: 'y',
    x: 4,
    y: 0,
    z: 2,
    length: 3,
  },
  {
    id: 'x3_b',
    label: 'Monarch Span (3×1)',
    axis: 'x',
    x: 2,
    y: 4,
    z: 2,
    length: 3,
  },
  {
    id: 'y2_c',
    label: 'Azure Lift (2×1)',
    axis: 'y',
    x: 1,
    y: 4,
    z: 2,
    length: 2,
  },
  {
    id: 'z2_d',
    label: 'Petal Rail East (2×1)',
    axis: 'z',
    x: 3,
    y: 2,
    z: 2,
    length: 2,
  },
  {
    id: 'z2_e',
    label: 'Petal Rail West (2×1)',
    axis: 'z',
    x: 1,
    y: 3,
    z: 2,
    length: 2,
  },
];

export function buildLevelEightBoard(): LevelEightBoardData {
  return {
    size: LEVEL_EIGHT_GRID_SIZE,
    exitY: LEVEL_EIGHT_EXIT_Y,
    exitZ: LEVEL_EIGHT_EXIT_Z,
    winTargetX: LEVEL_EIGHT_WIN_X,
    blocks: LEVEL_EIGHT_INITIAL_BLOCKS,
  };
}
