import {
  BiomeId,
  GRID_SIZE,
  GridCoord,
  LevelPortalDefinition,
  LilyPatchPlacement,
  ObstaclePlacement,
  SPAWN_GRID_X,
  SPAWN_GRID_Z,
  TileType,
  WorldGridData,
} from './world-types';

export const TWILIGHT_PORTALS: LevelPortalDefinition[] = [
  {
    id: 'level-01',
    index: 1,
    name: 'Roll the Dice',
    sector: 'North Ridge',
    summary: 'Tumble the ivory Mahjong 7-Ball die and press the 7-Ball face onto all three goal tiles.',
    gridX: 25,
    gridZ: 6,
    accentHex: '#F59E0B',
    emblem: 'arch',
    biome: 'twilight-basalt',
    kind: 'level',
  },
  {
    id: 'level-02',
    index: 2,
    name: 'Free the Mind',
    sector: 'East Escarpment',
    summary: 'Slide 2×1 axis-locked monoliths inside the glass cage to free the trapped Halloween brain block.',
    gridX: 43,
    gridZ: 21,
    accentHex: '#FBBF24',
    emblem: 'obelisk',
    biome: 'twilight-basalt',
    kind: 'level',
  },
  {
    id: 'level-03',
    index: 3,
    name: 'Amber Quarry',
    sector: 'South-East Terrace',
    summary: 'Tumble the Mahjong 7-Ball die and stamp each amber seal with the seven-dot face pointing down.',
    gridX: 39,
    gridZ: 41,
    accentHex: '#FB923C',
    emblem: 'prism',
    biome: 'twilight-basalt',
    kind: 'level',
  },
  {
    id: 'level-04',
    index: 4,
    name: 'Echo Causeway',
    sector: 'South-West Basin',
    summary: 'Free the Halloween Brain from a floating 5×5×4 glass cage using Rapier-simulated X, Y, and Z block slides.',
    gridX: 11,
    gridZ: 40,
    accentHex: '#FCD34D',
    emblem: 'ring',
    biome: 'twilight-basalt',
    kind: 'level',
  },
  {
    id: 'level-05',
    index: 5,
    name: 'Zenith Spire',
    sector: 'North-West Citadel',
    summary: 'High-altitude twilight sanctum awaiting vertical cube ascents.',
    gridX: 8,
    gridZ: 12,
    accentHex: '#D97706',
    emblem: 'gate',
    biome: 'twilight-basalt',
    kind: 'level',
  },
  {
    id: 'portal-to-meadow',
    index: 0,
    name: 'Sunlit Meadow Gate',
    sector: 'West End Horizon',
    summary: 'Step through the western portal to enter a sunny lit grass field filled with lilies, butterflies, and five new level rooms.',
    gridX: 3,
    gridZ: 25,
    accentHex: '#4ADE80',
    emblem: 'arch',
    biome: 'twilight-basalt',
    kind: 'biome-transfer',
    targetBiome: 'sunny-meadow',
    targetSpawn: { x: 44, z: 25 },
  },
];

export const MEADOW_PORTALS: LevelPortalDefinition[] = [
  {
    id: 'portal-to-basalt',
    index: 0,
    name: 'Twilight Basalt Gate',
    sector: 'East Meadow Edge',
    summary: 'Return through the eastern stone arch back to the 50×50 Twilight Basalt plateau.',
    gridX: 46,
    gridZ: 25,
    accentHex: '#F59E0B',
    emblem: 'arch',
    biome: 'sunny-meadow',
    kind: 'biome-transfer',
    targetBiome: 'twilight-basalt',
    targetSpawn: { x: 5, z: 25 },
  },
  {
    id: 'level-06',
    index: 6,
    name: 'Lily Pond Sanctuary',
    sector: 'North Glade',
    summary: 'Slide floating 2×1 cubes along X, Y, and Z inside a 6×6×6 glass cage to free the Golden Honeycomb block.',
    gridX: 25,
    gridZ: 7,
    accentHex: '#10B981',
    emblem: 'arch',
    biome: 'sunny-meadow',
    kind: 'level',
  },
  {
    id: 'level-07',
    index: 7,
    name: 'Sunbeam Terrace',
    sector: 'North-West Knoll',
    summary: 'Sun-drenched stepped clover ridge prepared for upcoming spatial challenges.',
    gridX: 10,
    gridZ: 12,
    accentHex: '#FACC15',
    emblem: 'prism',
    biome: 'sunny-meadow',
    kind: 'level',
  },
  {
    id: 'level-08',
    index: 8,
    name: 'Butterfly Conservatory',
    sector: 'West Wildflower Field',
    summary: 'Breezy petal clearing frequented by meadow butterflies; puzzle chamber ready.',
    gridX: 7,
    gridZ: 25,
    accentHex: '#38BDF8',
    emblem: 'ring',
    biome: 'sunny-meadow',
    kind: 'level',
  },
  {
    id: 'level-09',
    index: 9,
    name: 'Dewdrop Hollow',
    sector: 'South-West Basin',
    summary: 'Mossy sunken courtyard beneath blooming meadow lilies; level container wired.',
    gridX: 12,
    gridZ: 40,
    accentHex: '#EC4899',
    emblem: 'obelisk',
    biome: 'sunny-meadow',
    kind: 'level',
  },
  {
    id: 'level-10',
    index: 10,
    name: 'Clover Citadel',
    sector: 'South-East Rise',
    summary: 'Elevated limestone keep overlooking the sunny grass plateau; ready for puzzles.',
    gridX: 35,
    gridZ: 40,
    accentHex: '#84CC16',
    emblem: 'gate',
    biome: 'sunny-meadow',
    kind: 'level',
  },
];

export const ALL_LEVEL_PORTALS: LevelPortalDefinition[] = [
  ...TWILIGHT_PORTALS.filter((p) => p.kind === 'level'),
  ...MEADOW_PORTALS.filter((p) => p.kind === 'level'),
];

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function gridToWorld(gridX: number, gridZ: number): { x: number; z: number } {
  const halfOffset = (GRID_SIZE - 1) / 2;
  return {
    x: gridX - halfOffset,
    z: gridZ - halfOffset,
  };
}

export function inGridBounds(gridX: number, gridZ: number): boolean {
  return gridX >= 0 && gridX < GRID_SIZE && gridZ >= 0 && gridZ < GRID_SIZE;
}

function carveOrthogonalPath(
  tiles: TileType[][],
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  horizontalFirst: boolean,
): void {
  let cx = startX;
  let cz = startZ;

  const markPath = (x: number, z: number) => {
    if (inGridBounds(x, z) && tiles[z][x] === 'basalt') {
      tiles[z][x] = 'path';
    }
  };

  if (horizontalFirst) {
    while (cx !== endX) {
      cx += cx < endX ? 1 : -1;
      markPath(cx, cz);
    }
    while (cz !== endZ) {
      cz += cz < endZ ? 1 : -1;
      markPath(cx, cz);
    }
  } else {
    while (cz !== endZ) {
      cz += cz < endZ ? 1 : -1;
      markPath(cx, cz);
    }
    while (cx !== endX) {
      cx += cx < endX ? 1 : -1;
      markPath(cx, cz);
    }
  }
}

export function buildWorldGrid(biome: BiomeId = 'twilight-basalt'): WorldGridData {
  if (biome === 'sunny-meadow') {
    return buildSunnyMeadowGrid();
  }
  return buildTwilightBasaltGrid();
}

function buildTwilightBasaltGrid(): WorldGridData {
  const tiles: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'basalt' as TileType),
  );
  const tileHeights: number[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 0),
  );

  // 1. Central Spawn Plaza (5x5 carved basalt plinth)
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      tiles[SPAWN_GRID_Z + dz][SPAWN_GRID_X + dx] = 'plaza';
    }
  }

  // 2. Carve stepped stone walkways from plaza toward all portals + West-end biome gate
  carveOrthogonalPath(tiles, SPAWN_GRID_X, SPAWN_GRID_Z - 2, 25, 6, false);
  carveOrthogonalPath(tiles, SPAWN_GRID_X + 2, SPAWN_GRID_Z, 43, 21, true);
  carveOrthogonalPath(tiles, SPAWN_GRID_X + 2, SPAWN_GRID_Z + 2, 39, 41, false);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z + 2, 11, 40, true);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z - 1, 8, 12, false);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z, 3, 25, true);

  // Cross-links
  carveOrthogonalPath(tiles, 25, 13, 14, 13, true);
  carveOrthogonalPath(tiles, 14, 13, 8, 12, false);
  carveOrthogonalPath(tiles, 34, 25, 34, 36, false);
  carveOrthogonalPath(tiles, 34, 36, 39, 41, true);

  // 3. Reserve 3x3 clear stone aprons around each portal pad
  for (const portal of TWILIGHT_PORTALS) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = portal.gridX + dx;
        const pz = portal.gridZ + dz;
        if (inGridBounds(px, pz)) {
          tiles[pz][px] = dx === 0 && dz === 0 ? 'portal' : 'plaza';
        }
      }
    }
  }

  // 4. Populate scenic basalt monoliths, lantern cairns, and stepped multi-tier climbable blocks
  const obstacles: ObstaclePlacement[] = [];
  const rand = createSeededRandom(20261209);

  const isProtectedZone = (gx: number, gz: number): boolean => {
    if (tiles[gz][gx] !== 'basalt') return true;
    const distToSpawn = Math.max(Math.abs(gx - SPAWN_GRID_X), Math.abs(gz - SPAWN_GRID_Z));
    if (distToSpawn <= 4) return true;

    for (const portal of TWILIGHT_PORTALS) {
      const distToPortal = Math.max(Math.abs(gx - portal.gridX), Math.abs(gz - portal.gridZ));
      if (distToPortal <= 3) return true;
    }

    if (gx === 0 || gx === GRID_SIZE - 1 || gz === 0 || gz === GRID_SIZE - 1) {
      return rand() > 0.14;
    }

    return false;
  };

  const tryPlaceObstacle = (
    gx: number,
    gz: number,
    forcedKind?: ObstaclePlacement['kind'],
    forcedHeight?: number,
  ): void => {
    if (!inGridBounds(gx, gz) || isProtectedZone(gx, gz)) return;
    let adjacentPaths = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (inGridBounds(nx, nz) && tiles[nz][nx] === 'path') {
        adjacentPaths++;
      }
    }
    if (!forcedHeight && adjacentPaths >= 2) return;

    tiles[gz][gx] = 'obstacle';
    const roll = rand();
    const kind: ObstaclePlacement['kind'] =
      forcedKind ?? (roll < 0.42 ? 'monolith' : roll < 0.72 ? 'stepped-block' : 'cairn');

    const height =
      forcedHeight ??
      (kind === 'monolith'
        ? 1.8 + rand() * 1.9
        : kind === 'stepped-block'
          ? 1.0
          : 1.35 + rand() * 0.5);

    const widthScale = kind === 'stepped-block' ? 0.94 : 0.72 + rand() * 0.16;

    tileHeights[gz][gx] = height;
    obstacles.push({
      gridX: gx,
      gridZ: gz,
      kind,
      height,
      widthScale,
      rotationY: kind === 'stepped-block' ? 0 : Math.floor(rand() * 4) * (Math.PI / 2),
    });
  };

  // Curated 1u -> 2u -> 3u stepped basalt staircases near the central plaza to showcase 1-unit height-difference climbing
  const steppedStaircases: { x: number; z: number; h: number }[] = [
    { x: 21, z: 22, h: 1.0 },
    { x: 21, z: 21, h: 2.0 },
    { x: 20, z: 21, h: 3.0 },
    { x: 20, z: 22, h: 2.0 },
    { x: 29, z: 22, h: 1.0 },
    { x: 29, z: 21, h: 2.0 },
    { x: 30, z: 21, h: 3.0 },
  ];
  for (const step of steppedStaircases) {
    tryPlaceObstacle(step.x, step.z, 'stepped-block', step.h);
  }

  const candidateClusters: GridCoord[] = [
    { x: 21, z: 10 },
    { x: 29, z: 10 },
    { x: 32, z: 17 },
    { x: 37, z: 27 },
    { x: 31, z: 33 },
    { x: 20, z: 34 },
    { x: 15, z: 29 },
    { x: 16, z: 19 },
    { x: 6, z: 31 },
    { x: 44, z: 12 },
    { x: 44, z: 35 },
    { x: 24, z: 44 },
  ];

  for (const anchor of candidateClusters) {
    tryPlaceObstacle(anchor.x, anchor.z, 'cairn');
    tryPlaceObstacle(anchor.x + 1, anchor.z, 'monolith');
    tryPlaceObstacle(anchor.x, anchor.z + 1, 'stepped-block', 1.0);
    tryPlaceObstacle(anchor.x - 1, anchor.z + 1, 'stepped-block', 2.0);
  }

  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (rand() < 0.034) {
        tryPlaceObstacle(gx, gz);
      }
    }
  }

  const pathCoords: GridCoord[] = [];
  const plazaCoords: GridCoord[] = [];
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const t = tiles[gz][gx];
      if (t === 'path') pathCoords.push({ x: gx, z: gz });
      else if (t === 'plaza') plazaCoords.push({ x: gx, z: gz });
    }
  }

  return {
    biome: 'twilight-basalt',
    size: GRID_SIZE,
    spawn: { x: SPAWN_GRID_X, z: SPAWN_GRID_Z },
    tiles,
    tileHeights,
    portals: TWILIGHT_PORTALS,
    obstacles,
    lilyPatches: [],
    pathCoords,
    plazaCoords,
    pondCoords: [],
  };
}

function buildSunnyMeadowGrid(): WorldGridData {
  const tiles: TileType[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'basalt' as TileType),
  );
  const tileHeights: number[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 0),
  );

  // 1. Central Sunlit Stone Plaza
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      tiles[SPAWN_GRID_Z + dz][SPAWN_GRID_X + dx] = 'plaza';
    }
  }

  // 2. Carve sunny limestone garden walkways connecting Return Gate (46,25) + 5 Meadow Level Rooms
  carveOrthogonalPath(tiles, SPAWN_GRID_X + 2, SPAWN_GRID_Z, 46, 25, true);
  carveOrthogonalPath(tiles, SPAWN_GRID_X, SPAWN_GRID_Z - 2, 25, 7, false);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z - 1, 10, 12, false);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z, 7, 25, true);
  carveOrthogonalPath(tiles, SPAWN_GRID_X - 2, SPAWN_GRID_Z + 2, 12, 40, true);
  carveOrthogonalPath(tiles, SPAWN_GRID_X + 2, SPAWN_GRID_Z + 2, 35, 40, false);

  // Scenic cross-paths
  carveOrthogonalPath(tiles, 25, 14, 15, 14, true);
  carveOrthogonalPath(tiles, 15, 14, 10, 12, false);
  carveOrthogonalPath(tiles, 35, 25, 35, 40, false);

  // 3. Reserve 3x3 clear stone aprons around each portal
  for (const portal of MEADOW_PORTALS) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = portal.gridX + dx;
        const pz = portal.gridZ + dz;
        if (inGridBounds(px, pz)) {
          tiles[pz][px] = dx === 0 && dz === 0 ? 'portal' : 'plaza';
        }
      }
    }
  }

  const rand = createSeededRandom(984512);
  const obstacles: ObstaclePlacement[] = [];
  const lilyPatches: LilyPatchPlacement[] = [];
  const pondCoords: GridCoord[] = [];

  const isClearMeadowTile = (gx: number, gz: number): boolean => {
    if (!inGridBounds(gx, gz) || tiles[gz][gx] !== 'basalt') return false;
    if (Math.max(Math.abs(gx - SPAWN_GRID_X), Math.abs(gz - SPAWN_GRID_Z)) <= 4) return false;
    for (const portal of MEADOW_PORTALS) {
      if (Math.max(Math.abs(gx - portal.gridX), Math.abs(gz - portal.gridZ)) <= 3) return false;
    }
    return true;
  };

  // 4. Sculpted Shallow Lily Ponds with blooming lilies
  const pondCenters: GridCoord[] = [
    { x: 31, z: 15 },
    { x: 18, z: 19 },
    { x: 17, z: 32 },
    { x: 31, z: 32 },
    { x: 40, z: 14 },
    { x: 39, z: 34 },
    { x: 15, z: 7 },
    { x: 20, z: 42 },
  ];
  const lilyColors = ['#FFFFFF', '#F9A8D4', '#FEF08A', '#FBCFE8'];

  for (const center of pondCenters) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 1 && rand() > 0.45) continue;
        const px = center.x + dx;
        const pz = center.z + dz;
        if (!isClearMeadowTile(px, pz)) continue;

        tiles[pz][px] = 'pond';
        tileHeights[pz][px] = 0; // Walkable shallow lily pond pad!
        pondCoords.push({ x: px, z: pz });

        lilyPatches.push({
          gridX: px,
          gridZ: pz,
          hasFlower: rand() > 0.28,
          flowerColorHex: lilyColors[Math.floor(rand() * lilyColors.length)],
          scale: 0.8 + rand() * 0.35,
          rotationY: rand() * Math.PI * 2,
        });
      }
    }
  }

  // Scatter additional meadow grass lily blooms across open grass tiles
  for (let gz = 2; gz < GRID_SIZE - 2; gz++) {
    for (let gx = 2; gx < GRID_SIZE - 2; gx++) {
      if (isClearMeadowTile(gx, gz) && rand() < 0.045) {
        lilyPatches.push({
          gridX: gx,
          gridZ: gz,
          hasFlower: true,
          flowerColorHex: lilyColors[Math.floor(rand() * lilyColors.length)],
          scale: 0.65 + rand() * 0.25,
          rotationY: rand() * Math.PI * 2,
        });
      }
    }
  }

  // 5. Stepped meadow terraces & scenic stone garden markers
  const tryPlaceMeadowBlock = (
    gx: number,
    gz: number,
    kind: ObstaclePlacement['kind'],
    height: number,
  ) => {
    if (!isClearMeadowTile(gx, gz)) return;
    tiles[gz][gx] = 'obstacle';
    tileHeights[gz][gx] = height;
    obstacles.push({
      gridX: gx,
      gridZ: gz,
      kind,
      height,
      widthScale: kind === 'stepped-block' ? 0.94 : 0.76,
      rotationY: kind === 'stepped-block' ? 0 : Math.floor(rand() * 4) * (Math.PI / 2),
    });
  };

  // Multi-tier climbable meadow steps near the center and East arrival
  const meadowStairs: { x: number; z: number; h: number }[] = [
    { x: 29, z: 21, h: 1.0 },
    { x: 29, z: 20, h: 2.0 },
    { x: 30, z: 20, h: 3.0 },
    { x: 40, z: 22, h: 1.0 },
    { x: 40, z: 21, h: 2.0 },
    { x: 20, z: 29, h: 1.0 },
    { x: 20, z: 30, h: 2.0 },
  ];
  for (const s of meadowStairs) {
    tryPlaceMeadowBlock(s.x, s.z, 'stepped-block', s.h);
  }

  for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
    for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
      if (isClearMeadowTile(gx, gz) && rand() < 0.022) {
        const r = rand();
        const kind: ObstaclePlacement['kind'] =
          r < 0.45 ? 'stepped-block' : r < 0.78 ? 'cairn' : 'monolith';
        const h = kind === 'stepped-block' ? 1.0 : kind === 'cairn' ? 1.45 : 2.1 + rand() * 1.1;
        tryPlaceMeadowBlock(gx, gz, kind, h);
      }
    }
  }

  const pathCoords: GridCoord[] = [];
  const plazaCoords: GridCoord[] = [];
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const t = tiles[gz][gx];
      if (t === 'path') pathCoords.push({ x: gx, z: gz });
      else if (t === 'plaza') plazaCoords.push({ x: gx, z: gz });
    }
  }

  return {
    biome: 'sunny-meadow',
    size: GRID_SIZE,
    spawn: { x: 44, z: 25 },
    tiles,
    tileHeights,
    portals: MEADOW_PORTALS,
    obstacles,
    lilyPatches,
    pathCoords,
    plazaCoords,
    pondCoords,
  };
}

export function getPortalAt(
  portals: LevelPortalDefinition[],
  gridX: number,
  gridZ: number,
): LevelPortalDefinition | null {
  return portals.find((p) => p.gridX === gridX && p.gridZ === gridZ) ?? null;
}

export function getTileElevation(world: WorldGridData, gridX: number, gridZ: number): number {
  if (!inGridBounds(gridX, gridZ)) return Infinity;
  return world.tileHeights[gridZ][gridX];
}
