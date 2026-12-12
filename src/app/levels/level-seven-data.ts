export type LevelSevenTileKind =
  | 'grass'
  | 'river'
  | 'bridge'
  | 'switch'
  | 'entrance'
  | 'goal'
  | 'terrace'
  | 'wall';

export interface LevelSevenCell {
  x: number;
  z: number;
  kind: LevelSevenTileKind;
  elevation: number;
}

export interface LevelSevenBoardData {
  size: number;
  riverCols: readonly [number, number];
  riverBedDepth: number;
  waterSurfaceY: number;
  spawn: { x: number; z: number };
  switchCoord: { x: number; z: number };
  goalCoord: { x: number; z: number };
  bridgeCoords: readonly { x: number; z: number }[];
  tiles: LevelSevenTileKind[][];
  elevations: number[][];
}

export const LEVEL_SEVEN_GRID_SIZE = 15;
export const RIVER_BED_DEPTH = -0.65; // 0.65 units recessed below grass surface (0.5–0.75 unit spec)
export const RIVER_WATER_SURFACE_Y = -0.18;

// 15x15 blueprint matching reference PNG (columns B..P => x=0..14, rows 2..16 => z=0..14):
// G = Goal (B2), S = Blue Switch (H3), P = Portal Entrance (P15)
// ~ = Recessed river (cols D..E => x=2..3), B = Red Retractable Bridge (D15:E15 => x=2..3, z=13)
// 1 = 1-unit climbable terrace, 2 = 2-unit terrace, # = Blocked limestone wall
const LEVEL_SEVEN_BLUEPRINT: readonly string[] = [
  //012345678901234
  'G.~~.1#...1#...', // z=0  (row 2)  B2 goal at (0,0)
  '#1~~..S.#121.#.', // z=1  (row 3)  H3 blue switch at (6,1)
  '.2~~#1#.#.#..1.', // z=2  (row 4)
  '.1~~.1.11..#121', // z=3  (row 5)
  '1#~~#2###1##1#.', // z=4  (row 6)  drop shortcut (5,4)->(5,5); east climb at (12,4)
  '21~~..........1', // z=5  (row 7)
  '#1~~.##121##1#.', // z=6  (row 8)
  '..~~.1..#...21.', // z=7  (row 9)
  '1#~~.21###12#..', // z=8  (row 10)
  '.1~~..#####1.#.', // z=9  (row 11)
  '.#~~#..121#..1.', // z=10 (row 12)
  '12~~...#..#121.', // z=11 (row 13)
  '.1~~.##..121#..', // z=12 (row 14)  climb (11,12)[1]->(10,12)[2]->(9,12)[1]->(9,13)[0]
  '..BB....1.#..1P', // z=13 (row 15)  D15:E15 red bridge, P15 spawn (14,13)
  '#.~~.1..#.#....', // z=14 (row 16)
];

export function levelSevenGridToWorld(
  gridX: number,
  gridZ: number,
  size = LEVEL_SEVEN_GRID_SIZE,
): { x: number; z: number } {
  const half = (size - 1) / 2;
  return {
    x: gridX - half,
    z: gridZ - half,
  };
}

export function buildLevelSevenBoard(): LevelSevenBoardData {
  const size = LEVEL_SEVEN_GRID_SIZE;
  const tiles: LevelSevenTileKind[][] = [];
  const elevations: number[][] = [];

  let spawn = { x: 14, z: 13 };
  let switchCoord = { x: 6, z: 1 };
  let goalCoord = { x: 0, z: 0 };
  const bridgeCoords: { x: number; z: number }[] = [];

  for (let z = 0; z < size; z++) {
    const row = LEVEL_SEVEN_BLUEPRINT[z];
    const tileRow: LevelSevenTileKind[] = [];
    const elevRow: number[] = [];

    for (let x = 0; x < size; x++) {
      const ch = row[x];
      if (ch === 'G') {
        tileRow.push('goal');
        elevRow.push(0);
        goalCoord = { x, z };
      } else if (ch === 'S') {
        tileRow.push('switch');
        elevRow.push(0);
        switchCoord = { x, z };
      } else if (ch === 'P') {
        tileRow.push('entrance');
        elevRow.push(0);
        spawn = { x, z };
      } else if (ch === 'B') {
        tileRow.push('bridge');
        elevRow.push(0);
        bridgeCoords.push({ x, z });
      } else if (ch === '~') {
        tileRow.push('river');
        elevRow.push(RIVER_BED_DEPTH);
      } else if (ch === '1') {
        tileRow.push('terrace');
        elevRow.push(1.0);
      } else if (ch === '2') {
        tileRow.push('terrace');
        elevRow.push(2.0);
      } else if (ch === '#') {
        tileRow.push('wall');
        elevRow.push(2.6);
      } else {
        tileRow.push('grass');
        elevRow.push(0);
      }
    }

    tiles.push(tileRow);
    elevations.push(elevRow);
  }

  return {
    size,
    riverCols: [2, 3],
    riverBedDepth: RIVER_BED_DEPTH,
    waterSurfaceY: RIVER_WATER_SURFACE_Y,
    spawn,
    switchCoord,
    goalCoord,
    bridgeCoords,
    tiles,
    elevations,
  };
}
