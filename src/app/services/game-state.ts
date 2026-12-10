import { computed, Injectable, signal } from '@angular/core';
import {
  ALL_LEVEL_PORTALS,
  buildWorldGrid,
  getPortalAt,
} from '../world/world-map';
import {
  BiomeId,
  CardinalDirection,
  GameViewMode,
  GridCoord,
  HubPlayerSkin,
  LevelPortalDefinition,
  SPAWN_GRID_X,
  SPAWN_GRID_Z,
  WorldGridData,
} from '../world/world-types';

export type WebglStatus = 'ready' | 'context-lost' | 'unsupported';

@Injectable({ providedIn: 'root' })
export class GameState {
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
  readonly canClimbOneUnit = computed<boolean>(() => this.levelOneCompleted());

  readonly completedLevels = computed<LevelPortalDefinition[]>(() => {
    const completedIds = new Set<string>();
    if (this.levelOneCompleted()) completedIds.add('level-01');
    if (this.levelTwoCompleted()) completedIds.add('level-02');
    if (this.levelSixCompleted()) completedIds.add('level-06');
    return ALL_LEVEL_PORTALS.filter((p) => completedIds.has(p.id));
  });

  private bumpTimer: ReturnType<typeof setTimeout> | null = null;
  private moveRequestHandler: ((dir: CardinalDirection) => void) | null = null;
  private resetRequestHandler: (() => void) | null = null;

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
  }

  markLevelTwoCompleted(): void {
    const firstClear = !this.levelTwoCompleted();
    this.levelTwoCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('halloween-brain');
    }
  }

  markLevelSixCompleted(): void {
    const firstClear = !this.levelSixCompleted();
    this.levelSixCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('golden-honeycomb');
    }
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
}
