export type LevelFourTileKind =
  | 'mist'
  | 'basalt'
  | 'spawn'
  | 'goal'
  | 'ring'
  | 'chime'
  | 'bridge';

export interface EchoRingPair {
  id: string;
  label: string;
  accentHex: string;
  accentNum: number;
  a: { x: number; z: number };
  b: { x: number; z: number };
}

export interface EchoChimeBridge {
  id: string;
  label: string;
  switchCoord: { x: number; z: number };
  spans: { x: number; z: number }[];
}

export interface LevelFourBoardData {
  cols: number;
  rows: number;
  spawn: { x: number; z: number };
  goal: { x: number; z: number };
  tiles: LevelFourTileKind[][];
  rings: EchoRingPair[];
  bridges: EchoChimeBridge[];
}

export const ECHO_RINGS: readonly EchoRingPair[] = [
  {
    id: 'ring-amber',
    label: 'Solar Resonance Ring',
    accentHex: '#FCD34D',
    accentNum: 0xfcd34d,
    a: { x: 4, z: 10 },
    b: { x: 1, z: 2 },
  },
  {
    id: 'ring-azure',
    label: 'Mist Resonance Ring',
    accentHex: '#38BDF8',
    accentNum: 0x38bdf8,
    a: { x: 11, z: 3 },
    b: { x: 9, z: 10 },
  },
];

export const ECHO_BRIDGES: readonly EchoChimeBridge[] = [
  {
    id: 'bridge-north',
    label: 'North Mist Causeway',
    switchCoord: { x: 2, z: 1 },
    spans: [
      { x: 5, z: 2 },
      { x: 6, z: 2 },
      { x: 7, z: 2 },
    ],
  },
  {
    id: 'bridge-sanctum',
    label: 'Sanctum Ascent Span',
    switchCoord: { x: 10, z: 1 },
    spans: [
      { x: 6, z: 8 },
      { x: 6, z: 7 },
      { x: 6, z: 6 },
    ],
  },
  {
    id: 'bridge-south',
    label: 'South Basin Causeway',
    switchCoord: { x: 11, z: 10 },
    spans: [
      { x: 5, z: 9 },
      { x: 6, z: 9 },
      { x: 7, z: 9 },
    ],
  },
];

function isBasaltIslandCell(x: number, z: number): boolean {
  // SW Island: 1..4, 8..10
  if (x >= 1 && x <= 4 && z >= 8 && z <= 10) return true;
  // NW Island: 1..4, 1..3
  if (x >= 1 && x <= 4 && z >= 1 && z <= 3) return true;
  // NE Island: 8..11, 1..3
  if (x >= 8 && x <= 11 && z >= 1 && z <= 3) return true;
  // SE Island: 8..11, 8..10
  if (x >= 8 && x <= 11 && z >= 8 && z <= 10) return true;
  // Central Echo Altar Island: 5..7, 4..5
  if (x >= 5 && x <= 7 && z >= 4 && z <= 5) return true;
  return false;
}

export function buildLevelFourBoard(): LevelFourBoardData {
  const cols = 13;
  const rows = 12;
  const spawn = { x: 1, z: 10 };
  const goal = { x: 6, z: 4 };

  const tiles: LevelFourTileKind[][] = [];
  for (let z = 0; z < rows; z++) {
    const row: LevelFourTileKind[] = [];
    for (let x = 0; x < cols; x++) {
      if (x === spawn.x && z === spawn.z) {
        row.push('spawn');
      } else if (x === goal.x && z === goal.z) {
        row.push('goal');
      } else if (
        ECHO_RINGS.some(
          (r) => (r.a.x === x && r.a.z === z) || (r.b.x === x && r.b.z === z),
        )
      ) {
        row.push('ring');
      } else if (
        ECHO_BRIDGES.some((b) => b.switchCoord.x === x && b.switchCoord.z === z)
      ) {
        row.push('chime');
      } else if (
        ECHO_BRIDGES.some((b) => b.spans.some((s) => s.x === x && s.z === z))
      ) {
        row.push('bridge');
      } else if (isBasaltIslandCell(x, z)) {
        row.push('basalt');
      } else {
        row.push('mist');
      }
    }
    tiles.push(row);
  }

  return {
    cols,
    rows,
    spawn,
    goal,
    tiles,
    rings: ECHO_RINGS.map((r) => ({ ...r, a: { ...r.a }, b: { ...r.b } })),
    bridges: ECHO_BRIDGES.map((b) => ({
      ...b,
      switchCoord: { ...b.switchCoord },
      spans: b.spans.map((s) => ({ ...s })),
    })),
  };
}

export function levelFourGridToWorld(
  gridX: number,
  gridZ: number,
  cols = 13,
  rows = 12,
): { x: number; z: number } {
  return {
    x: gridX - (cols - 1) / 2,
    z: gridZ - (rows - 1) / 2,
  };
}
