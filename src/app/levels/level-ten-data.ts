export type LevelTenTileKind =
  | 'grass'
  | 'water'
  | 'channel'
  | 'platform-dock'
  | 'press-tile'
  | 'entrance'
  | 'goal';

export interface LevelTenBoardData {
  cols: number;
  rows: number;
  waterSurfaceY: number;
  channelSurfaceY: number;
  spawn: { x: number; z: number };
  goalCoord: { x: number; z: number };
  platformStartNorth: { x: number; z: number };
  platformStartSouth: { x: number; z: number };
  platformDockNorth: { x: number; z: number };
  platformDockSouth: { x: number; z: number };
  disembarkCoord: { x: number; z: number };
  tiles: LevelTenTileKind[][];
  elevations: number[][];
}

export const LEVEL_TEN_COLS = 8; // Excel columns B..I
export const LEVEL_TEN_ROWS = 17; // Excel rows 2..18
export const LEVEL_TEN_WATER_SURFACE_Y = -0.25;
export const LEVEL_TEN_CHANNEL_SURFACE_Y = -0.32;

// Exact 8x17 height map matching Screenshot_2026-12-12_202223_e2ff003d.png:
// Columns B..I (x = 0..7), Rows 2..18 (z = 0..16)
// -1 / -2 = outer lagoon water shelves
// -9      = recessed water channel (C4:C16 & D3:D4) blocking direct crossing
// 1..4    = stepped meadow courtyard grass tiers
// Spawn = H16 (6, 14, elev=2)
// Platform = C17:C18 (x=1, z=15..16, elev=1) with press tile at C18 (1, 16)
// Isolated Island = B2:C3 (x=0..1, z=0..1, elev=1) with directional target tile at C3 (1, 1)
const LEVEL_TEN_HEIGHT_ROWS: readonly (readonly number[])[] = [
  // B   C   D   E  F  G  H  I
  [  1,  1, -1, -1, 1, 1, 1, 1], // Row 2  (z=0)  B2:C2 top of 2x2 island
  [  1,  1, -9,  2, 2, 2, 1, 1], // Row 3  (z=1)  B3 landing, C3 target tile, D3 channel
  [ -1, -9, -9,  3, 3, 2, 1, 1], // Row 4  (z=2)  C4:D4 channel
  [ -2, -9,  3,  3, 3, 3, 2, 1], // Row 5  (z=3)
  [ -2, -9,  3,  2, 3, 3, 3, 1], // Row 6  (z=4)
  [ -2, -9,  2,  4, 4, 4, 3, 1], // Row 7  (z=5)  4-unit summit ridge E7:G7
  [ -2, -9,  2,  3, 3, 3, 2, 1], // Row 8  (z=6)
  [ -1, -9,  2,  2, 2, 2, 2, 1], // Row 9  (z=7)
  [ -1, -9,  1,  1, 1, 1, 1, 1], // Row 10 (z=8)
  [ -2, -9,  1,  1, 1, 2, 1, 1], // Row 11 (z=9)
  [ -2, -9,  1,  1, 1, 1, 1, 1], // Row 12 (z=10)
  [ -1, -9,  1,  1, 1, 1, 1, 1], // Row 13 (z=11)
  [ -1, -9,  1,  1, 1, 1, 1, 1], // Row 14 (z=12)
  [ -2, -9,  1,  1, 1, 1, 1, 1], // Row 15 (z=13)
  [ -2, -9,  1,  1, 1, 1, 2, 1], // Row 16 (z=14) H16 portal entry (6, 14)
  [ -2,  1,  1,  1, 1, 1, 1, 1], // Row 17 (z=15) C17 red platform deck (1, 15)
  [ -2,  1,  1,  1, 1, 1, 1, 1], // Row 18 (z=16) C18 red press tile (1, 16)
];

export const LEVEL_TEN_SPAWN = { x: 6, z: 14 } as const; // H16
export const LEVEL_TEN_GOAL = { x: 1, z: 1 } as const; // C3
export const LEVEL_TEN_PLATFORM_START_NORTH = { x: 1, z: 15 } as const; // C17
export const LEVEL_TEN_PLATFORM_START_SOUTH = { x: 1, z: 16 } as const; // C18
export const LEVEL_TEN_PLATFORM_DOCK_NORTH = { x: 0, z: 2 } as const; // B4
export const LEVEL_TEN_PLATFORM_DOCK_SOUTH = { x: 0, z: 3 } as const; // B5
export const LEVEL_TEN_DISEMBARK = { x: 0, z: 1 } as const; // B3

export function levelTenGridToWorld(
  gridX: number,
  gridZ: number,
  cols = LEVEL_TEN_COLS,
  rows = LEVEL_TEN_ROWS,
): { x: number; z: number } {
  return {
    x: gridX - (cols - 1) / 2,
    z: gridZ - (rows - 1) / 2,
  };
}

export function buildLevelTenBoard(): LevelTenBoardData {
  const tiles: LevelTenTileKind[][] = [];
  const elevations: number[][] = [];

  for (let z = 0; z < LEVEL_TEN_ROWS; z++) {
    const srcRow = LEVEL_TEN_HEIGHT_ROWS[z];
    const tileRow: LevelTenTileKind[] = [];
    const elevRow: number[] = [];

    for (let x = 0; x < LEVEL_TEN_COLS; x++) {
      const h = srcRow[x];
      if (x === LEVEL_TEN_SPAWN.x && z === LEVEL_TEN_SPAWN.z) {
        tileRow.push('entrance');
        elevRow.push(h);
      } else if (x === LEVEL_TEN_GOAL.x && z === LEVEL_TEN_GOAL.z) {
        tileRow.push('goal');
        elevRow.push(h);
      } else if (
        x === LEVEL_TEN_PLATFORM_START_NORTH.x &&
        z === LEVEL_TEN_PLATFORM_START_NORTH.z
      ) {
        tileRow.push('platform-dock');
        elevRow.push(h);
      } else if (
        x === LEVEL_TEN_PLATFORM_START_SOUTH.x &&
        z === LEVEL_TEN_PLATFORM_START_SOUTH.z
      ) {
        tileRow.push('press-tile');
        elevRow.push(h);
      } else if (h === -9) {
        tileRow.push('channel');
        elevRow.push(-1);
      } else if (h < 0) {
        tileRow.push('water');
        elevRow.push(h);
      } else {
        tileRow.push('grass');
        elevRow.push(h);
      }
    }

    tiles.push(tileRow);
    elevations.push(elevRow);
  }

  return {
    cols: LEVEL_TEN_COLS,
    rows: LEVEL_TEN_ROWS,
    waterSurfaceY: LEVEL_TEN_WATER_SURFACE_Y,
    channelSurfaceY: LEVEL_TEN_CHANNEL_SURFACE_Y,
    spawn: { ...LEVEL_TEN_SPAWN },
    goalCoord: { ...LEVEL_TEN_GOAL },
    platformStartNorth: { ...LEVEL_TEN_PLATFORM_START_NORTH },
    platformStartSouth: { ...LEVEL_TEN_PLATFORM_START_SOUTH },
    platformDockNorth: { ...LEVEL_TEN_PLATFORM_DOCK_NORTH },
    platformDockSouth: { ...LEVEL_TEN_PLATFORM_DOCK_SOUTH },
    disembarkCoord: { ...LEVEL_TEN_DISEMBARK },
    tiles,
    elevations,
  };
}
