export const GRID_SIZE = 50;
export const SPAWN_GRID_X = 25;
export const SPAWN_GRID_Z = 25;

export type BiomeId = 'twilight-basalt' | 'sunny-meadow';

export type CardinalDirection = 'north' | 'south' | 'east' | 'west';

export type TileType = 'basalt' | 'path' | 'obstacle' | 'portal' | 'plaza' | 'pond';

export type GameViewMode =
  | 'hub'
  | 'level-01'
  | 'level-02'
  | 'level-03'
  | 'level-04'
  | 'level-06'
  | 'level-stub';

export type PortalEmblem = 'arch' | 'obelisk' | 'prism' | 'ring' | 'gate';

export type PortalKind = 'level' | 'biome-transfer';

export type HubPlayerSkin = 'basalt' | 'mahjong-dice' | 'halloween-brain' | 'golden-honeycomb';

export interface GridCoord {
  x: number;
  z: number;
}

export interface LevelPortalDefinition {
  id: string;
  index: number;
  name: string;
  sector: string;
  summary: string;
  gridX: number;
  gridZ: number;
  accentHex: string;
  emblem: PortalEmblem;
  biome: BiomeId;
  kind: PortalKind;
  targetBiome?: BiomeId;
  targetSpawn?: GridCoord;
}

export interface ObstaclePlacement {
  gridX: number;
  gridZ: number;
  kind: 'monolith' | 'cairn' | 'stepped-block';
  height: number;
  widthScale: number;
  rotationY: number;
}

export interface LilyPatchPlacement {
  gridX: number;
  gridZ: number;
  hasFlower: boolean;
  flowerColorHex: string;
  scale: number;
  rotationY: number;
}

export interface WorldGridData {
  biome: BiomeId;
  size: number;
  spawn: GridCoord;
  tiles: TileType[][];
  tileHeights: number[][];
  portals: LevelPortalDefinition[];
  obstacles: ObstaclePlacement[];
  lilyPatches: LilyPatchPlacement[];
  pathCoords: GridCoord[];
  plazaCoords: GridCoord[];
  pondCoords: GridCoord[];
}
