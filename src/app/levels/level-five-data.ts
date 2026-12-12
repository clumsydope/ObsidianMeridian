export type LevelFiveTileKind = 'void' | 'spire' | 'spawn' | 'goal';

export interface LevelFiveBoardData {
  size: number;
  tiles: LevelFiveTileKind[][];
  elevations: number[][];
  spawn: { x: number; z: number };
  goal: { x: number; z: number };
  maxElevation: number;
}

// Verified 11x11 Spiral Ziggurat (0u spawn at (5,9) -> 6u Zenith Gate at (5,5))
// Optimal route requires climbing every +1u step (0->1->2->3->4->5->6); unsolvable without Climb ability.
const LEVEL_FIVE_HEIGHT_ROWS: readonly (readonly number[])[] = [
  [-1,  2,  2,  3,  3,  3,  3, -1, -1, -1, -1], // z=0
  [ 2,  2, -1, -1, -1, -1,  3,  4, -1, -1, -1], // z=1
  [ 2,  1, -1,  5,  5,  5, -1,  4,  4, -1, -1], // z=2
  [ 1,  1, -1,  6, -1,  5,  5, -1,  4,  4, -1], // z=3
  [ 1,  0, -1,  6, -1, -1,  5,  5,  4,  4, -1], // z=4
  [ 0,  0, -1,  6,  6,  6, -1, -1, -1, -1, -1], // z=5  Goal at (5,5)=6u
  [ 0,  0, -1, -1, -1, -1, -1, -1, -1, -1, -1], // z=6
  [ 0,  0,  0, -1, -1, -1, -1, -1, -1, -1, -1], // z=7
  [-1,  0,  0,  0,  0,  0, -1, -1, -1, -1, -1], // z=8
  [-1, -1,  0,  0,  0,  0, -1, -1, -1, -1, -1], // z=9  Spawn at (5,9)=0u
  [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1], // z=10
];

export function levelFiveGridToWorld(
  gridX: number,
  gridZ: number,
  size = 11,
): { x: number; z: number } {
  const half = (size - 1) / 2;
  return {
    x: gridX - half,
    z: gridZ - half,
  };
}

export function buildLevelFiveBoard(): LevelFiveBoardData {
  const size = LEVEL_FIVE_HEIGHT_ROWS.length;
  const spawn = { x: 5, z: 9 };
  const goal = { x: 5, z: 5 };

  const tiles: LevelFiveTileKind[][] = [];
  const elevations: number[][] = [];
  let maxElevation = 0;

  for (let z = 0; z < size; z++) {
    const tileRow: LevelFiveTileKind[] = [];
    const elevRow: number[] = [];
    for (let x = 0; x < size; x++) {
      const h = LEVEL_FIVE_HEIGHT_ROWS[z][x];
      elevRow.push(h);
      if (h < 0) {
        tileRow.push('void');
      } else {
        if (h > maxElevation) maxElevation = h;
        if (x === spawn.x && z === spawn.z) {
          tileRow.push('spawn');
        } else if (x === goal.x && z === goal.z) {
          tileRow.push('goal');
        } else {
          tileRow.push('spire');
        }
      }
    }
    tiles.push(tileRow);
    elevations.push(elevRow);
  }

  return {
    size,
    tiles,
    elevations,
    spawn,
    goal,
    maxElevation,
  };
}
