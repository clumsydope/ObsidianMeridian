import { CardinalDirection } from '../world/world-types';

export type LevelThreeTileKind =
  | 'basalt'
  | 'cliff'
  | 'pit-prism'
  | 'pit-lens'
  | 'emitter'
  | 'receptor'
  | 'dial'
  | 'spawn'
  | 'goal';

export interface QuarryPrismConfig {
  id: string;
  label: string;
  gridX: number;
  gridZ: number;
  initialDir: CardinalDirection;
  dialX: number;
  dialZ: number;
  dialLabel: string;
}

export interface QuarryReceptorConfig {
  id: string;
  label: string;
  gridX: number;
  gridZ: number;
  passThrough: boolean;
}

export interface BeamSegment {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  dir: CardinalDirection;
}

export interface BeamTraceResult {
  segments: BeamSegment[];
  litReceptorIds: string[];
  allLit: boolean;
}

export interface LevelThreeBoardData {
  size: number;
  spawn: { x: number; z: number };
  goal: { x: number; z: number };
  emitter: { x: number; z: number; dir: CardinalDirection };
  tiles: LevelThreeTileKind[][];
  cliffHeights: number[][];
  prisms: QuarryPrismConfig[];
  receptors: QuarryReceptorConfig[];
}

const DIR_ORDER: readonly CardinalDirection[] = ['north', 'east', 'south', 'west'];
const DIR_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  east: { dx: 1, dz: 0 },
  south: { dx: 0, dz: 1 },
  west: { dx: -1, dz: 0 },
};

export function rotateDirectionClockwise(dir: CardinalDirection): CardinalDirection {
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + 1) % DIR_ORDER.length];
}

export function directionToYawRadians(dir: CardinalDirection): number {
  // Local +Z points South (yaw = 0); East = +PI/2; North = PI; West = -PI/2
  if (dir === 'south') return 0;
  if (dir === 'east') return Math.PI / 2;
  if (dir === 'north') return Math.PI;
  return -Math.PI / 2;
}

const CLIFF_COORDS = new Set<string>([
  // Perimeter quarry walls (except Emitter at 0,2 and Final Receptor at 10,2)
  '0,0','1,0','2,0','3,0','4,0','5,0','6,0','7,0','8,0','9,0','10,0',
  '0,10','1,10','2,10','3,10','4,10','5,10','6,10','7,10','8,10','9,10','10,10',
  '0,1','0,3','0,4','0,5','0,6','0,7','0,8','0,9',
  '10,1','10,3','10,4','10,5','10,6','10,7','10,8','10,9',
  // Stepped inner basalt quarry ridges (keep sunbeam lanes unobstructed!)
  '5,1','5,2','5,3','5,4','5,5',
  '1,4','2,4','2,6','1,6','6,4','7,4','9,5','9,6',
]);

export const QUARRY_PRISMS: readonly QuarryPrismConfig[] = [
  {
    id: 'prism-1',
    label: 'North-West Prism',
    gridX: 3,
    gridZ: 2,
    initialDir: 'east',
    dialX: 2,
    dialZ: 1,
    dialLabel: 'Dial I',
  },
  {
    id: 'prism-2',
    label: 'South-West Prism',
    gridX: 3,
    gridZ: 7,
    initialDir: 'north',
    dialX: 2,
    dialZ: 8,
    dialLabel: 'Dial II',
  },
  {
    id: 'prism-3',
    label: 'South-East Prism',
    gridX: 8,
    gridZ: 7,
    initialDir: 'west',
    dialX: 9,
    dialZ: 8,
    dialLabel: 'Dial III',
  },
  {
    id: 'prism-4',
    label: 'North-East Prism',
    gridX: 8,
    gridZ: 2,
    initialDir: 'south',
    dialX: 7,
    dialZ: 1,
    dialLabel: 'Dial IV',
  },
];

export const QUARRY_RECEPTORS: readonly QuarryReceptorConfig[] = [
  { id: 'lens-1', label: 'West Pit Lens', gridX: 3, gridZ: 5, passThrough: true },
  { id: 'lens-2', label: 'South Pit Lens', gridX: 6, gridZ: 7, passThrough: true },
  { id: 'collector-3', label: 'East Sun Collector', gridX: 10, gridZ: 2, passThrough: false },
];

export function buildLevelThreeBoard(): LevelThreeBoardData {
  const size = 11;
  const spawn = { x: 1, z: 1 };
  const goal = { x: 9, z: 9 };
  const emitter = { x: 0, z: 2, dir: 'east' as CardinalDirection };

  const tiles: LevelThreeTileKind[][] = [];
  const cliffHeights: number[][] = [];

  for (let z = 0; z < size; z++) {
    const row: LevelThreeTileKind[] = [];
    const hRow: number[] = [];
    for (let x = 0; x < size; x++) {
      const key = `${x},${z}`;
      if (x === emitter.x && z === emitter.z) {
        row.push('emitter');
        hRow.push(1.4);
      } else if (x === goal.x && z === goal.z) {
        row.push('goal');
        hRow.push(0);
      } else if (x === spawn.x && z === spawn.z) {
        row.push('spawn');
        hRow.push(0);
      } else if (QUARRY_PRISMS.some((p) => p.gridX === x && p.gridZ === z)) {
        row.push('pit-prism');
        hRow.push(-1);
      } else if (QUARRY_RECEPTORS.some((r) => r.gridX === x && r.gridZ === z && r.passThrough)) {
        row.push('pit-lens');
        hRow.push(-1);
      } else if (QUARRY_RECEPTORS.some((r) => r.gridX === x && r.gridZ === z && !r.passThrough)) {
        row.push('receptor');
        hRow.push(1.4);
      } else if (QUARRY_PRISMS.some((p) => p.dialX === x && p.dialZ === z)) {
        row.push('dial');
        hRow.push(0);
      } else if (CLIFF_COORDS.has(key)) {
        row.push('cliff');
        const onOuter = x === 0 || x === size - 1 || z === 0 || z === size - 1;
        hRow.push(onOuter ? 1.55 + ((x * 3 + z * 5) % 3) * 0.28 : 1.15 + ((x + z) % 2) * 0.3);
      } else {
        row.push('basalt');
        hRow.push(0);
      }
    }
    tiles.push(row);
    cliffHeights.push(hRow);
  }

  return {
    size,
    spawn,
    goal,
    emitter,
    tiles,
    cliffHeights,
    prisms: QUARRY_PRISMS.map((p) => ({ ...p })),
    receptors: QUARRY_RECEPTORS.map((r) => ({ ...r })),
  };
}

export function levelThreeGridToWorld(
  gridX: number,
  gridZ: number,
  size = 11,
): { x: number; z: number } {
  const half = (size - 1) / 2;
  return { x: gridX - half, z: gridZ - half };
}

export function traceAmberQuarryBeams(
  board: LevelThreeBoardData,
  prismDirs: ReadonlyMap<string, CardinalDirection>,
): BeamTraceResult {
  const segments: BeamSegment[] = [];
  const litReceptorIds: string[] = [];
  const visitedStates = new Set<string>();

  let curX = board.emitter.x;
  let curZ = board.emitter.z;
  let dir = board.emitter.dir;
  let segStartX = curX;
  let segStartZ = curZ;

  for (let step = 0; step < 64; step++) {
    const stateKey = `${curX},${curZ},${dir}`;
    if (visitedStates.has(stateKey)) break;
    visitedStates.add(stateKey);

    const { dx, dz } = DIR_DELTAS[dir];
    const nx = curX + dx;
    const nz = curZ + dz;

    if (nx < 0 || nx >= board.size || nz < 0 || nz >= board.size) {
      if (segStartX !== curX || segStartZ !== curZ) {
        segments.push({ fromX: segStartX, fromZ: segStartZ, toX: curX, toZ: curZ, dir });
      }
      break;
    }

    curX = nx;
    curZ = nz;

    const receptor = board.receptors.find((r) => r.gridX === curX && r.gridZ === curZ);
    if (receptor) {
      if (!litReceptorIds.includes(receptor.id)) {
        litReceptorIds.push(receptor.id);
      }
      if (!receptor.passThrough) {
        segments.push({ fromX: segStartX, fromZ: segStartZ, toX: curX, toZ: curZ, dir });
        break;
      }
    }

    const prism = board.prisms.find((p) => p.gridX === curX && p.gridZ === curZ);
    if (prism) {
      segments.push({ fromX: segStartX, fromZ: segStartZ, toX: curX, toZ: curZ, dir });
      dir = prismDirs.get(prism.id) ?? prism.initialDir;
      segStartX = curX;
      segStartZ = curZ;
      continue;
    }

    if (board.tiles[curZ][curX] === 'cliff' || board.tiles[curZ][curX] === 'emitter') {
      segments.push({ fromX: segStartX, fromZ: segStartZ, toX: curX - dx * 0.42, toZ: curZ - dz * 0.42, dir });
      break;
    }
  }

  return {
    segments,
    litReceptorIds,
    allLit: litReceptorIds.length === board.receptors.length,
  };
}
