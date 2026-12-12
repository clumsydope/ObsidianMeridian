import {
  BAUHAUS_GRID_SIZE,
  BAUHAUS_SPAWN_X,
  BAUHAUS_SPAWN_Z,
  BauhausShapePlacement,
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
    summary: 'Stepped excavation pits where amber prisms redirect directional sunbeams.',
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
    summary: 'Resonant stone rings linking distant basalt islands across the mist.',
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
    name: 'Sunbeam Crossing',
    sector: 'North-West Knoll',
    summary: 'Climb meadow terraces to press the blue H3 switch, extend the red bridge across the recessed river, and reach B2.',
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
    summary: 'Slide 2×1 and 3×1 floating beams along X, Y, and Z inside the glass conservatory to free the Butterfly Core cube.',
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
    summary: 'Climb a terraced 9×17 meadow grass island floating in the void from H16 to target tile D3.',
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
    summary: 'Board the red transport platform at C18 to ferry west and north around the recessed water channel, then enter target tile C3 from the north.',
    gridX: 35,
    gridZ: 40,
    accentHex: '#84CC16',
    emblem: 'gate',
    biome: 'sunny-meadow',
    kind: 'level',
  },
  {
    id: 'portal-to-bauhaus',
    index: 0,
    name: 'Bauhaus Atelier Gate',
    sector: 'South Meadow Edge',
    summary: 'Cross the southern drafting arch into a 75×75 Bauhaus architectural blueprint table.',
    gridX: 25,
    gridZ: 46,
    accentHex: '#2563EB',
    emblem: 'arch',
    biome: 'sunny-meadow',
    kind: 'biome-transfer',
    targetBiome: 'bauhaus-blueprint',
    targetSpawn: { x: 37, z: 7 },
  },
];

export const BAUHAUS_PORTALS: LevelPortalDefinition[] = [
  {
    id: 'portal-to-meadow',
    index: 0,
    name: 'Sunny Meadow Gate',
    sector: 'North Drafting Margin',
    summary: 'Return north from the 75×75 Bauhaus drafting table back to the 50×50 Sunny Meadow.',
    gridX: 37,
    gridZ: 4,
    accentHex: '#4ADE80',
    emblem: 'arch',
    biome: 'bauhaus-blueprint',
    kind: 'biome-transfer',
    targetBiome: 'sunny-meadow',
    targetSpawn: { x: 25, z: 44 },
  },
  {
    id: 'level-11',
    index: 11,
    name: 'Dessau Cantilever',
    sector: 'North Red Axis',
    summary: 'Primary-red cantilevered pavilion anchored along the upper drafting spine.',
    gridX: 37,
    gridZ: 15,
    accentHex: '#DC2626',
    emblem: 'arch',
    biome: 'bauhaus-blueprint',
    kind: 'level',
  },
  {
    id: 'level-12',
    index: 12,
    name: 'Kandinsky Triad',
    sector: 'East Yellow Quadrant',
    summary: 'Asymmetric yellow drafting station balancing triangles, squares, and circles.',
    gridX: 61,
    gridZ: 31,
    accentHex: '#FACC15',
    emblem: 'prism',
    biome: 'bauhaus-blueprint',
    kind: 'level',
  },
  {
    id: 'level-13',
    index: 13,
    name: 'Gropius Glassworks',
    sector: 'South-East Cobalt Grid',
    summary: 'Curtain-wall maquette courtyard aligned on modular 5-unit blueprint ticks.',
    gridX: 56,
    gridZ: 60,
    accentHex: '#38BDF8',
    emblem: 'ring',
    biome: 'bauhaus-blueprint',
    kind: 'level',
  },
  {
    id: 'level-14',
    index: 14,
    name: 'Weimar Loom',
    sector: 'South-West Vellum Hall',
    summary: 'Interlocking Bauhaus textile grid composed in ivory, crimson, and charcoal ink.',
    gridX: 17,
    gridZ: 59,
    accentHex: '#F4EFE6',
    emblem: 'gate',
    biome: 'bauhaus-blueprint',
    kind: 'level',
  },
  {
    id: 'level-15',
    index: 15,
    name: 'Modulus Axis',
    sector: 'West Charcoal Bay',
    summary: 'Stepped proportional ruler monument measuring the western architectural wing.',
    gridX: 13,
    gridZ: 28,
    accentHex: '#EF4444',
    emblem: 'obelisk',
    biome: 'bauhaus-blueprint',
    kind: 'level',
  },
];

export const ALL_LEVEL_PORTALS: LevelPortalDefinition[] = [
  ...TWILIGHT_PORTALS.filter((p) => p.kind === 'level'),
  ...MEADOW_PORTALS.filter((p) => p.kind === 'level'),
  ...BAUHAUS_PORTALS.filter((p) => p.kind === 'level'),
];

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function gridToWorld(
  gridX: number,
  gridZ: number,
  size = GRID_SIZE,
): { x: number; z: number } {
  const halfOffset = (size - 1) / 2;
  return {
    x: gridX - halfOffset,
    z: gridZ - halfOffset,
  };
}

export function inGridBounds(gridX: number, gridZ: number, size = GRID_SIZE): boolean {
  return gridX >= 0 && gridX < size && gridZ >= 0 && gridZ < size;
}

function carveOrthogonalPath(
  tiles: TileType[][],
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  horizontalFirst: boolean,
  size = GRID_SIZE,
): void {
  let cx = startX;
  let cz = startZ;

  const markPath = (x: number, z: number) => {
    if (inGridBounds(x, z, size) && tiles[z][x] === 'basalt') {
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
  if (biome === 'bauhaus-blueprint') {
    return buildBauhausBlueprintGrid();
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
  carveOrthogonalPath(tiles, SPAWN_GRID_X, SPAWN_GRID_Z + 2, 25, 46, false);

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

function buildBauhausBlueprintGrid(): WorldGridData {
  const size = BAUHAUS_GRID_SIZE; // 75x75
  const tiles: TileType[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 'basalt' as TileType),
  );
  const tileHeights: number[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 0),
  );

  // 1. Central Bauhaus Drafting Plaza (7x7 modular architectural plinth at 37,37)
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      tiles[BAUHAUS_SPAWN_Z + dz][BAUHAUS_SPAWN_X + dx] = 'plaza';
    }
  }

  // 2. Crisp orthogonal architectural floor-plan axes connecting all 6 Bauhaus portals
  carveOrthogonalPath(tiles, BAUHAUS_SPAWN_X, BAUHAUS_SPAWN_Z - 3, 37, 4, false, size);
  carveOrthogonalPath(tiles, BAUHAUS_SPAWN_X + 3, BAUHAUS_SPAWN_Z, 61, 31, true, size);
  carveOrthogonalPath(tiles, BAUHAUS_SPAWN_X + 3, BAUHAUS_SPAWN_Z + 3, 56, 60, false, size);
  carveOrthogonalPath(tiles, BAUHAUS_SPAWN_X - 3, BAUHAUS_SPAWN_Z + 3, 17, 59, true, size);
  carveOrthogonalPath(tiles, BAUHAUS_SPAWN_X - 3, BAUHAUS_SPAWN_Z - 1, 13, 28, false, size);

  // Asymmetric Mondrian-style perimeter & cross-drafting corridors
  carveOrthogonalPath(tiles, 37, 15, 61, 15, true, size);
  carveOrthogonalPath(tiles, 61, 15, 61, 31, false, size);
  carveOrthogonalPath(tiles, 13, 28, 13, 59, false, size);
  carveOrthogonalPath(tiles, 13, 59, 17, 59, true, size);
  carveOrthogonalPath(tiles, 25, 19, 25, 49, false, size);
  carveOrthogonalPath(tiles, 25, 49, 56, 49, true, size);
  carveOrthogonalPath(tiles, 49, 21, 49, 60, false, size);
  carveOrthogonalPath(tiles, 21, 66, 63, 66, true, size);

  // 3. Reserve 3x3 drafting aprons around every Bauhaus portal
  for (const portal of BAUHAUS_PORTALS) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = portal.gridX + dx;
        const pz = portal.gridZ + dz;
        if (inGridBounds(px, pz, size)) {
          tiles[pz][px] = dx === 0 && dz === 0 ? 'portal' : 'plaza';
        }
      }
    }
  }

  const rand = createSeededRandom(19190412); // Bauhaus Weimar 1919
  const obstacles: ObstaclePlacement[] = [];
  const bauhausShapes: BauhausShapePlacement[] = [];

  const isClearBauhausTile = (gx: number, gz: number): boolean => {
    if (!inGridBounds(gx, gz, size) || tiles[gz][gx] !== 'basalt') return false;
    if (Math.max(Math.abs(gx - BAUHAUS_SPAWN_X), Math.abs(gz - BAUHAUS_SPAWN_Z)) <= 5) {
      return false;
    }
    for (const portal of BAUHAUS_PORTALS) {
      if (Math.max(Math.abs(gx - portal.gridX), Math.abs(gz - portal.gridZ)) <= 3) {
        return false;
      }
    }
    return true;
  };

  // Bauhaus primary palette: Signal Red, Cadmium Yellow, Cobalt Blue, Vellum Cream, Charcoal Ink
  const bauhausColors = ['#DC2626', '#FACC15', '#2563EB', '#F4EFE6', '#1E2430'] as const;

  const tryPlaceBauhausBlock = (
    gx: number,
    gz: number,
    kind: ObstaclePlacement['kind'],
    height: number,
    colorHex: string,
  ): void => {
    if (!isClearBauhausTile(gx, gz)) return;
    tiles[gz][gx] = 'obstacle';
    tileHeights[gz][gx] = height;
    obstacles.push({
      gridX: gx,
      gridZ: gz,
      kind,
      height,
      widthScale: kind === 'stepped-block' ? 0.94 : 0.82,
      rotationY: 0,
      colorHex,
    });
  };

  // 4. Architectural Maquette Clusters & Climbable Drafting Plinths across the 75x75 sheet
  const stairClusters: { x: number; z: number; color: string }[] = [
    { x: 31, z: 31, color: '#DC2626' },
    { x: 43, z: 31, color: '#FACC15' },
    { x: 31, z: 43, color: '#2563EB' },
    { x: 43, z: 43, color: '#F4EFE6' },
    { x: 20, z: 20, color: '#DC2626' },
    { x: 54, z: 22, color: '#FACC15' },
    { x: 54, z: 52, color: '#2563EB' },
    { x: 22, z: 52, color: '#F4EFE6' },
    { x: 10, z: 12, color: '#FACC15' },
    { x: 64, z: 12, color: '#DC2626' },
    { x: 64, z: 64, color: '#F4EFE6' },
    { x: 10, z: 64, color: '#2563EB' },
  ];

  for (const cluster of stairClusters) {
    tryPlaceBauhausBlock(cluster.x, cluster.z, 'stepped-block', 1.0, '#F4EFE6');
    tryPlaceBauhausBlock(cluster.x + 1, cluster.z, 'stepped-block', 2.0, cluster.color);
    tryPlaceBauhausBlock(cluster.x + 1, cluster.z + 1, 'stepped-block', 3.0, '#1E2430');
    tryPlaceBauhausBlock(cluster.x, cluster.z + 1, 'stepped-block', 2.0, cluster.color);
    tryPlaceBauhausBlock(cluster.x - 1, cluster.z, 'cairn', 1.5, cluster.color);
  }

  // Orthogonal Bauhaus wall bars & geometric studio rooms across 75x75 quadrants
  for (let gz = 2; gz < size - 2; gz++) {
    for (let gx = 2; gx < size - 2; gx++) {
      if (!isClearBauhausTile(gx, gz)) continue;

      const onMajorGridLine = (gx % 12 === 0 && gz % 3 !== 0) || (gz % 12 === 0 && gx % 3 !== 0);
      if (onMajorGridLine && rand() < 0.24) {
        const isWall = rand() < 0.52;
        const color = bauhausColors[(gx + gz) % bauhausColors.length];
        tryPlaceBauhausBlock(
          gx,
          gz,
          isWall ? 'monolith' : 'stepped-block',
          isWall ? 1.85 + Math.floor(rand() * 2) * 0.6 : 1.0,
          color,
        );
      } else if (rand() < 0.016) {
        const r = rand();
        const kind: ObstaclePlacement['kind'] =
          r < 0.48 ? 'stepped-block' : r < 0.78 ? 'cairn' : 'monolith';
        const h = kind === 'stepped-block' ? 1.0 : kind === 'cairn' ? 1.4 : 2.1 + rand() * 0.9;
        const color = bauhausColors[Math.floor(rand() * bauhausColors.length)];
        tryPlaceBauhausBlock(gx, gz, kind, h, color);
      } else if (rand() < 0.055) {
        // Pseudo-2D Bauhaus geometric blueprint floor inlays (circle, square, triangle, ring)
        const shapes: BauhausShapePlacement['shape'][] = ['circle', 'square', 'triangle', 'ring'];
        bauhausShapes.push({
          gridX: gx,
          gridZ: gz,
          shape: shapes[(gx * 3 + gz) % shapes.length],
          colorHex: bauhausColors[(gx + gz * 2) % 4], // Red, Yellow, Blue, Ivory
          scale: 0.72 + rand() * 0.18,
          rotationY: Math.floor(rand() * 4) * (Math.PI / 2),
        });
      }
    }
  }

  const pathCoords: GridCoord[] = [];
  const plazaCoords: GridCoord[] = [];
  for (let gz = 0; gz < size; gz++) {
    for (let gx = 0; gx < size; gx++) {
      const t = tiles[gz][gx];
      if (t === 'path') pathCoords.push({ x: gx, z: gz });
      else if (t === 'plaza') plazaCoords.push({ x: gx, z: gz });
    }
  }

  return {
    biome: 'bauhaus-blueprint',
    size,
    spawn: { x: 37, z: 7 },
    tiles,
    tileHeights,
    portals: BAUHAUS_PORTALS,
    obstacles,
    lilyPatches: [],
    bauhausShapes,
    pathCoords,
    plazaCoords,
    pondCoords: [],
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
  if (!inGridBounds(gridX, gridZ, world.size)) return Infinity;
  return world.tileHeights[gridZ][gridX];
}
