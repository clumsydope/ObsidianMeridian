export type LevelNineTileKind = 'grass' | 'water' | 'entrance' | 'goal';

export interface LevelNineBoardData {
  cols: number;
  rows: number;
  waterSurfaceY: number;
  spawn: { x: number; z: number };
  goalCoord: { x: number; z: number };
  tiles: LevelNineTileKind[][];
  elevations: number[][];
}

export const LEVEL_NINE_COLS = 9; // Excel columns B..J
export const LEVEL_NINE_ROWS = 17; // Excel rows 2..18
export const LEVEL_NINE_WATER_SURFACE_Y = -0.25;

// Exact 9x17 height map matching level_9_ab665589.png:
// Columns B..J (x = 0..8), Rows 2..18 (z = 0..16)
// Negative values (-1, -2) = recessed azure lagoon shelves on the floating island
// Positive values (1..4) = stepped meadow grass island tiers
// Target tile = D3 (x=2, z=1, elev=1) | Portal entry = H16 (x=6, z=14, elev=2)
const LEVEL_NINE_HEIGHT_ROWS: readonly (readonly number[])[] = [
  // B   C   D   E  F  G  H  I  J
  [-1, -1, -1, -1, 1, 1, 1, 1, 1], // Row 2  (z=0)
  [-1, -1,  1,  2, 2, 2, 1, 1, 1], // Row 3  (z=1)  D3 target tile (2,1)
  [-1,  1,  2,  3, 3, 2, 1, 1, 1], // Row 4  (z=2)
  [-2,  1,  3,  3, 3, 3, 2, 1, 1], // Row 5  (z=3)
  [-2,  1,  3,  2, 3, 3, 3, 1, 1], // Row 6  (z=4)
  [-2,  1,  2,  4, 4, 4, 3, 1, 1], // Row 7  (z=5)  4-unit summit ridge E7:G7
  [-2,  1,  2,  3, 3, 3, 2, 1, 1], // Row 8  (z=6)
  [-1,  1,  2,  2, 2, 2, 2, 1, 1], // Row 9  (z=7)
  [-1,  1,  1,  1, 1, 1, 1, 1, 1], // Row 10 (z=8)
  [-2,  1,  1,  1, 1, 2, 1, 1, 1], // Row 11 (z=9)
  [-2,  1,  1,  1, 1, 1, 1, 1, 1], // Row 12 (z=10)
  [-1,  1,  1,  1, 1, 1, 1, 1, 1], // Row 13 (z=11)
  [-1,  1,  1,  1, 1, 1, 1, 1, 1], // Row 14 (z=12)
  [-2,  1,  1,  1, 1, 1, 1, 1, 1], // Row 15 (z=13)
  [-2,  1,  1,  1, 1, 1, 2, 1, 1], // Row 16 (z=14) H16 portal entry (6,14)
  [-2,  1,  1,  1, 1, 1, 1, 1, 1], // Row 17 (z=15)
  [-2,  1,  1,  1, 1, 1, 1, 1, 1], // Row 18 (z=16)
];

export const LEVEL_NINE_SPAWN = { x: 6, z: 14 } as const; // H16
export const LEVEL_NINE_GOAL = { x: 2, z: 1 } as const; // D3

export function levelNineGridToWorld(
  gridX: number,
  gridZ: number,
  cols = LEVEL_NINE_COLS,
  rows = LEVEL_NINE_ROWS,
): { x: number; z: number } {
  return {
    x: gridX - (cols - 1) / 2,
    z: gridZ - (rows - 1) / 2,
  };
}

export function buildLevelNineBoard(): LevelNineBoardData {
  const tiles: LevelNineTileKind[][] = [];
  const elevations: number[][] = [];

  for (let z = 0; z < LEVEL_NINE_ROWS; z++) {
    const srcRow = LEVEL_NINE_HEIGHT_ROWS[z];
    const tileRow: LevelNineTileKind[] = [];
    const elevRow: number[] = [];

    for (let x = 0; x < LEVEL_NINE_COLS; x++) {
      const h = srcRow[x];
      elevRow.push(h);
      if (x === LEVEL_NINE_SPAWN.x && z === LEVEL_NINE_SPAWN.z) {
        tileRow.push('entrance');
      } else if (x === LEVEL_NINE_GOAL.x && z === LEVEL_NINE_GOAL.z) {
        tileRow.push('goal');
      } else if (h < 0) {
        tileRow.push('water');
      } else {
        tileRow.push('grass');
      }
    }

    tiles.push(tileRow);
    elevations.push(elevRow);
  }

  return {
    cols: LEVEL_NINE_COLS,
    rows: LEVEL_NINE_ROWS,
    waterSurfaceY: LEVEL_NINE_WATER_SURFACE_Y,
    spawn: { ...LEVEL_NINE_SPAWN },
    goalCoord: { ...LEVEL_NINE_GOAL },
    tiles,
    elevations,
  };
}
