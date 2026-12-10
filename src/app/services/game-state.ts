import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import {
  ALL_LEVEL_PORTALS,
  buildWorldGrid,
  getPortalAt,
} from '../world/world-map';
import {
  BiomeId,
  CardinalDirection,
  GRID_SIZE,
  GameViewMode,
  GridCoord,
  HubPlayerSkin,
  LevelPortalDefinition,
  SPAWN_GRID_X,
  SPAWN_GRID_Z,
  WorldGridData,
} from '../world/world-types';

export type WebglStatus = 'ready' | 'context-lost' | 'unsupported';

const GAME_SAVE_KEY = 'obsidian-meridian-save-v1';
const COMPLETED_LEVEL_IDS = ['level-01', 'level-02', 'level-03', 'level-04', 'level-06'] as const;

interface SavedGameState {
  version: 1;
  completedLevelIds: string[];
  activeBiome: BiomeId;
  playerCoords: GridCoord;
  stepCount: number;
  discoveredPortalIds: string[];
  equippedHubSkin: HubPlayerSkin;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBiomeId(value: unknown): value is BiomeId {
  return value === 'twilight-basalt' || value === 'sunny-meadow';
}

function isHubPlayerSkin(value: unknown): value is HubPlayerSkin {
  return (
    value === 'basalt' ||
    value === 'mahjong-dice' ||
    value === 'halloween-brain' ||
    value === 'golden-honeycomb'
  );
}

function isSavedGameState(value: unknown): value is SavedGameState {
  if (!isRecord(value) || value['version'] !== 1) return false;
  const completedLevelIds = value['completedLevelIds'];
  const coords = value['playerCoords'];
  const x = isRecord(coords) ? coords['x'] : undefined;
  const z = isRecord(coords) ? coords['z'] : undefined;
  const stepCount = value['stepCount'];
  const discoveredPortalIds = value['discoveredPortalIds'];
  return (
    Array.isArray(completedLevelIds) &&
    completedLevelIds.every((id: unknown) => typeof id === 'string') &&
    isBiomeId(value['activeBiome']) &&
    typeof x === 'number' &&
    Number.isInteger(x) &&
    x >= 0 &&
    x < GRID_SIZE &&
    typeof z === 'number' &&
    Number.isInteger(z) &&
    z >= 0 &&
    z < GRID_SIZE &&
    typeof stepCount === 'number' &&
    Number.isSafeInteger(stepCount) &&
    stepCount >= 0 &&
    Array.isArray(discoveredPortalIds) &&
    discoveredPortalIds.every((id: unknown) => typeof id === 'string') &&
    isHubPlayerSkin(value['equippedHubSkin'])
  );
}

@Injectable({ providedIn: 'root' })
export class GameState {
  private readonly platformId = inject(PLATFORM_ID);

  readonly worldDataByBiome: Record<BiomeId, WorldGridData> = {
    'twilight-basalt': buildWorldGrid('twilight-basalt'),
    'sunny-meadow': buildWorldGrid('sunny-meadow'),
  };

  readonly activeBiome = signal<BiomeId>('twilight-basalt');
  readonly worldData = computed<WorldGridData>(() => this.worldDataByBiome[this.activeBiome()]);
  readonly portals = computed<LevelPortalDefinition[]>(() => this.worldData().portals);

  readonly viewMode = signal<GameViewMode>('hub');
  readonly playerCoords = signal<GridCoord>({ x: SPAWN_GRID_X, z: SPAWN_GRID_Z });
  readonly stepCount = signal<number>(0);
  readonly isMoving = signal<boolean>(false);
  readonly activeDirection = signal<CardinalDirection | null>(null);
  readonly enteredPortal = signal<LevelPortalDefinition | null>(null);
  readonly discoveredPortalIds = signal<Set<string>>(new Set());
  readonly isMuted = signal<boolean>(false);
  readonly isHudCollapsed = signal<boolean>(false);
  readonly isCompletedMenuOpen = signal<boolean>(false);
  readonly bumpNotice = signal<string | null>(null);
  readonly webglStatus = signal<WebglStatus>('ready');
  readonly levelOneCompleted = signal<boolean>(false);
  readonly levelTwoCompleted = signal<boolean>(false);
  readonly levelThreeCompleted = signal<boolean>(false);
  readonly levelFourCompleted = signal<boolean>(false);
  readonly levelSixCompleted = signal<boolean>(false);
  readonly equippedHubSkin = signal<HubPlayerSkin>('basalt');

  readonly activePortal = computed<LevelPortalDefinition | null>(() => {
    const coords = this.playerCoords();
    return getPortalAt(this.portals(), coords.x, coords.z);
  });

  readonly discoveredCount = computed<number>(() => this.discoveredPortalIds().size);
  readonly totalPortalCount = computed<number>(() => this.portals().length);
  readonly diceSkinUnlocked = computed<boolean>(() => this.levelOneCompleted());
  readonly brainSkinUnlocked = computed<boolean>(() => this.levelTwoCompleted());
  readonly honeycombSkinUnlocked = computed<boolean>(() => this.levelSixCompleted());
  readonly undoUnlocked = computed<boolean>(() => this.levelSixCompleted());
  readonly canClimbOneUnit = computed<boolean>(() => this.levelOneCompleted());

  readonly completedLevels = computed<LevelPortalDefinition[]>(() => {
    const completedIds = new Set<string>();
    if (this.levelOneCompleted()) completedIds.add('level-01');
    if (this.levelTwoCompleted()) completedIds.add('level-02');
    if (this.levelThreeCompleted()) completedIds.add('level-03');
    if (this.levelFourCompleted()) completedIds.add('level-04');
    if (this.levelSixCompleted()) completedIds.add('level-06');
    return ALL_LEVEL_PORTALS.filter((p) => completedIds.has(p.id));
  });

  private bumpTimer: ReturnType<typeof setTimeout> | null = null;
  private moveRequestHandler: ((dir: CardinalDirection) => void) | null = null;
  private resetRequestHandler: (() => void) | null = null;

  constructor() {
    this.restoreSave();
  }

  registerSceneHandlers(
    onMove: (dir: CardinalDirection) => void,
    onResetToPlaza: () => void,
  ): void {
    this.moveRequestHandler = onMove;
    this.resetRequestHandler = onResetToPlaza;
  }

  clearSceneHandlers(): void {
    this.moveRequestHandler = null;
    this.resetRequestHandler = null;
  }

  requestStep(dir: CardinalDirection): void {
    if (this.viewMode() !== 'hub' || this.isCompletedMenuOpen()) return;
    this.moveRequestHandler?.(dir);
  }

  requestResetToPlaza(): void {
    if (this.viewMode() !== 'hub') return;
    this.resetRequestHandler?.();
  }

  updatePlayerPosition(x: number, z: number, incrementStep: boolean): void {
    this.playerCoords.set({ x, z });
    if (incrementStep) {
      this.stepCount.update((count) => count + 1);
    }
    const portal = getPortalAt(this.portals(), x, z);
    if (portal && !this.discoveredPortalIds().has(portal.id)) {
      this.discoveredPortalIds.update((prev) => {
        const next = new Set(prev);
        next.add(portal.id);
        return next;
      });
    }
  }

  undoPlayerPosition(x: number, z: number): void {
    this.playerCoords.set({ x, z });
    this.stepCount.update((count) => Math.max(0, count - 1));
  }

  enterActivePortal(): void {
    const portal = this.activePortal();
    if (!portal || this.viewMode() !== 'hub' || this.isCompletedMenuOpen()) return;
    this.enterPortalStub(portal);
  }

  enterPortalStub(portal: LevelPortalDefinition): void {
    if (!this.discoveredPortalIds().has(portal.id)) {
      this.discoveredPortalIds.update((prev) => {
        const next = new Set(prev);
        next.add(portal.id);
        return next;
      });
    }

    if (portal.kind === 'biome-transfer' && portal.targetBiome) {
      const targetSpawn = portal.targetSpawn ?? { x: SPAWN_GRID_X, z: SPAWN_GRID_Z };
      this.activeBiome.set(portal.targetBiome);
      this.playerCoords.set(targetSpawn);
      this.activeDirection.set(null);
      this.isCompletedMenuOpen.set(false);
      this.enteredPortal.set(null);
      this.viewMode.set('hub');
      return;
    }

    this.isCompletedMenuOpen.set(false);
    this.enteredPortal.set(portal);
    if (portal.id === 'level-01') {
      this.viewMode.set('level-01');
    } else if (portal.id === 'level-02') {
      this.viewMode.set('level-02');
    } else if (portal.id === 'level-03') {
      this.viewMode.set('level-03');
    } else if (portal.id === 'level-04') {
      this.viewMode.set('level-04');
    } else if (portal.id === 'level-06') {
      this.viewMode.set('level-06');
    } else {
      this.viewMode.set('level-stub');
    }
    this.activeDirection.set(null);
  }

  revisitCompletedLevel(portal: LevelPortalDefinition): void {
    this.isCompletedMenuOpen.set(false);
    this.enterPortalStub(portal);
  }

  toggleCompletedMenu(): void {
    if (this.viewMode() !== 'hub') return;
    this.isCompletedMenuOpen.update((open) => !open);
  }

  closeCompletedMenu(): void {
    this.isCompletedMenuOpen.set(false);
  }

  markLevelOneCompleted(): void {
    const firstClear = !this.levelOneCompleted();
    this.levelOneCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('mahjong-dice');
    }
    this.saveGameState();
  }

  markLevelTwoCompleted(): void {
    const firstClear = !this.levelTwoCompleted();
    this.levelTwoCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('halloween-brain');
    }
    this.saveGameState();
  }

  markLevelThreeCompleted(): void {
    this.levelThreeCompleted.set(true);
    this.saveGameState();
  }

  markLevelFourCompleted(): void {
    this.levelFourCompleted.set(true);
    this.saveGameState();
  }

  markLevelSixCompleted(): void {
    const firstClear = !this.levelSixCompleted();
    this.levelSixCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('golden-honeycomb');
    }
    this.saveGameState();
  }

  isSkinUnlocked(skin: HubPlayerSkin): boolean {
    if (skin === 'basalt') return true;
    if (skin === 'mahjong-dice') return this.diceSkinUnlocked();
    if (skin === 'halloween-brain') return this.brainSkinUnlocked();
    return this.honeycombSkinUnlocked();
  }

  setHubSkin(skin: HubPlayerSkin): void {
    if (!this.isSkinUnlocked(skin)) return;
    this.equippedHubSkin.set(skin);
  }

  returnToHub(): void {
    this.viewMode.set('hub');
    this.enteredPortal.set(null);
  }

  toggleMute(): void {
    this.isMuted.update((muted) => !muted);
  }

  toggleHudCollapsed(): void {
    this.isHudCollapsed.update((collapsed) => !collapsed);
  }

  showBumpNotice(message: string): void {
    this.bumpNotice.set(message);
    if (this.bumpTimer) {
      clearTimeout(this.bumpTimer);
    }
    this.bumpTimer = setTimeout(() => {
      this.bumpNotice.set(null);
      this.bumpTimer = null;
    }, 1500);
  }

  private saveGameState(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const save: SavedGameState = {
      version: 1,
      completedLevelIds: COMPLETED_LEVEL_IDS.filter((id) => {
        if (id === 'level-01') return this.levelOneCompleted();
        if (id === 'level-02') return this.levelTwoCompleted();
        if (id === 'level-03') return this.levelThreeCompleted();
        if (id === 'level-04') return this.levelFourCompleted();
        return this.levelSixCompleted();
      }),
      activeBiome: this.activeBiome(),
      playerCoords: this.playerCoords(),
      stepCount: this.stepCount(),
      discoveredPortalIds: Array.from(this.discoveredPortalIds()),
      equippedHubSkin: this.equippedHubSkin(),
    };

    try {
      window.localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(save));
    } catch (error) {
      console.error('Unable to save Obsidian Meridian progress to browser storage.', error);
    }
  }

  private restoreSave(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    let serialized: string | null;
    try {
      serialized = window.localStorage.getItem(GAME_SAVE_KEY);
    } catch (error) {
      console.error('Unable to read Obsidian Meridian progress from browser storage.', error);
      return;
    }
    if (serialized === null) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(serialized);
    } catch (error) {
      console.error('Saved Obsidian Meridian progress is not valid JSON.', error);
      return;
    }
    if (!isSavedGameState(parsed)) {
      console.error('Saved Obsidian Meridian progress has an unsupported or invalid format.');
      return;
    }

    const completed = new Set(parsed.completedLevelIds);
    this.levelOneCompleted.set(completed.has('level-01'));
    this.levelTwoCompleted.set(completed.has('level-02'));
    this.levelThreeCompleted.set(completed.has('level-03'));
    this.levelFourCompleted.set(completed.has('level-04'));
    this.levelSixCompleted.set(completed.has('level-06'));
    this.activeBiome.set(parsed.activeBiome);
    this.playerCoords.set({ ...parsed.playerCoords });
    this.stepCount.set(parsed.stepCount);

    const knownPortalIds = new Set(
      Object.values(this.worldDataByBiome).flatMap((world) =>
        world.portals.map((portal) => portal.id),
      ),
    );
    this.discoveredPortalIds.set(
      new Set(parsed.discoveredPortalIds.filter((id) => knownPortalIds.has(id))),
    );

    if (this.isSkinUnlocked(parsed.equippedHubSkin)) {
      this.equippedHubSkin.set(parsed.equippedHubSkin);
    }
  }
}
