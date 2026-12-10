import { FloatingCageBoardData, FloatingBlockSpec } from './rapier-cage-physics';

export interface LevelSixBoardData extends FloatingCageBoardData {
  size: number;
}

export const LEVEL_SIX_GRID_SIZE = 6;
export const LEVEL_SIX_EXIT_Y = 2;
export const LEVEL_SIX_EXIT_Z = 2;
export const LEVEL_SIX_WIN_X = 4;

// Verified 11-move 3D floating puzzle (impossible in <= 8 moves) spanning X, Y, and Z axes
export const LEVEL_SIX_INITIAL_BLOCKS: readonly FloatingBlockSpec[] = [
  {
    id: 'target',
    label: 'Golden Honeycomb',
    axis: 'x',
    x: 0,
    y: 2,
    z: 2,
    isTarget: true,
  },
  { id: 'v1', label: 'Jade Lift 1', axis: 'y', x: 2, y: 1, z: 2 },
  { id: 'x1', label: 'Bronze Beam 1', axis: 'x', x: 1, y: 0, z: 2 },
  { id: 'x2', label: 'Bronze Beam 2', axis: 'x', x: 2, y: 3, z: 2 },
  { id: 'v2', label: 'Jade Lift 2', axis: 'y', x: 0, y: 0, z: 2 },
  { id: 'v3', label: 'Jade Lift 3', axis: 'y', x: 3, y: 0, z: 2 },
  { id: 'z1', label: 'Sky Rail 1', axis: 'z', x: 3, y: 2, z: 1 },
  { id: 'v4', label: 'Jade Lift 4', axis: 'y', x: 3, y: 1, z: 0 },
  { id: 'x3', label: 'Bronze Beam 3', axis: 'x', x: 3, y: 2, z: 3 },
  { id: 'v5', label: 'Jade Lift 5', axis: 'y', x: 4, y: 2, z: 2 },
  { id: 'z2', label: 'Sky Rail 2', axis: 'z', x: 4, y: 4, z: 1 },
  { id: 'x4', label: 'Bronze Beam 4', axis: 'x', x: 4, y: 1, z: 2 },
  { id: 'z3', label: 'Sky Rail 3', axis: 'z', x: 5, y: 2, z: 1 },
  { id: 'x5', label: 'Bronze Beam 5', axis: 'x', x: 4, y: 2, z: 0 },
  { id: 'v6', label: 'Jade Lift 6', axis: 'y', x: 5, y: 2, z: 3 },
];

export function buildLevelSixBoard(): LevelSixBoardData {
  return {
    size: LEVEL_SIX_GRID_SIZE,
    dimensions: { x: LEVEL_SIX_GRID_SIZE, y: LEVEL_SIX_GRID_SIZE, z: LEVEL_SIX_GRID_SIZE },
    exitY: LEVEL_SIX_EXIT_Y,
    exitZ: LEVEL_SIX_EXIT_Z,
    winTargetX: LEVEL_SIX_WIN_X,
    blocks: LEVEL_SIX_INITIAL_BLOCKS,
  };
}
