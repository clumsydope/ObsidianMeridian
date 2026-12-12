export const GRID_SIZE = 50;
export const BAUHAUS_GRID_SIZE = 75;
export const SPAWN_GRID_X = 25;
export const SPAWN_GRID_Z = 25;
export const BAUHAUS_SPAWN_X = 37;
export const BAUHAUS_SPAWN_Z = 37;

export type BiomeId = 'twilight-basalt' | 'sunny-meadow' | 'bauhaus-blueprint';

export type CardinalDirection = 'north' | 'south' | 'east' | 'west';

export type TileType = 'basalt' | 'path' | 'obstacle' | 'portal' | 'plaza' | 'pond';

export type GameViewMode =
  | 'hub'
  | 'level-01'
  | 'level-02'
  | 'level-03'
  | 'level-04'
  | 'level-05'
  | 'level-06'
  | 'level-07'
  | 'level-08'
  | 'level-09'
  | 'level-10'
  | 'level-14'
  | 'level-stub';

export type PortalEmblem = 'arch' | 'obelisk' | 'prism' | 'ring' | 'gate';

export type PortalKind = 'level' | 'biome-transfer';

export type HubPlayerSkin =
  | 'basalt'
  | 'mahjong-dice'
  | 'halloween-brain'
  | 'golden-honeycomb'
  | 'butterfly'
  | 'weimar-textile'
  | 'twilight-zenith';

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
  colorHex?: string;
}

export interface LilyPatchPlacement {
  gridX: number;
  gridZ: number;
  hasFlower: boolean;
  flowerColorHex: string;
  scale: number;
  rotationY: number;
}

export interface BauhausShapePlacement {
  gridX: number;
  gridZ: number;
  shape: 'circle' | 'square' | 'triangle' | 'ring';
  colorHex: string;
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
  bauhausShapes?: BauhausShapePlacement[];
  pathCoords: GridCoord[];
  plazaCoords: GridCoord[];
  pondCoords: GridCoord[];
}
