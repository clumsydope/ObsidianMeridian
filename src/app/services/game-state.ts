import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import {
  ALL_LEVEL_PORTALS,
  buildWorldGrid,
  getPortalAt,
} from '../world/world-map';
import {
  BAUHAUS_SPAWN_X,
  BAUHAUS_SPAWN_Z,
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

interface SaveStatePayload {
  version: 1;
  completedLevelIds: string[];
  abilities: {
    canClimbOneUnit: boolean;
  };
  unlockedSkins: HubPlayerSkin[];
}

const SAVE_STORAGE_KEY = 'obsidian-meridian-save-v1';

@Injectable({ providedIn: 'root' })
export class GameState {
  private readonly platformId = inject(PLATFORM_ID);

  readonly worldDataByBiome: Record<BiomeId, WorldGridData> = {
    'twilight-basalt': buildWorldGrid('twilight-basalt'),
    'sunny-meadow': buildWorldGrid('sunny-meadow'),
    'bauhaus-blueprint': buildWorldGrid('bauhaus-blueprint'),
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
  readonly levelFiveCompleted = signal<boolean>(false);
  readonly levelSixCompleted = signal<boolean>(false);
  readonly levelSevenCompleted = signal<boolean>(false);
  readonly levelEightCompleted = signal<boolean>(false);
  readonly levelNineCompleted = signal<boolean>(false);
  readonly levelTenCompleted = signal<boolean>(false);
  readonly levelFourteenCompleted = signal<boolean>(false);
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
  readonly butterflySkinUnlocked = computed<boolean>(() => this.levelEightCompleted());
  readonly weimarSkinUnlocked = computed<boolean>(() => this.levelFourteenCompleted());
  readonly twilightZenithSkinUnlocked = computed<boolean>(() => this.levelFiveCompleted());
  readonly canClimbOneUnit = computed<boolean>(() => this.levelOneCompleted());

  readonly completedLevels = computed<LevelPortalDefinition[]>(() => {
    const completedIds = new Set<string>();
    if (this.levelOneCompleted()) completedIds.add('level-01');
    if (this.levelTwoCompleted()) completedIds.add('level-02');
    if (this.levelThreeCompleted()) completedIds.add('level-03');
    if (this.levelFourCompleted()) completedIds.add('level-04');
    if (this.levelFiveCompleted()) completedIds.add('level-05');
    if (this.levelSixCompleted()) completedIds.add('level-06');
    if (this.levelSevenCompleted()) completedIds.add('level-07');
    if (this.levelEightCompleted()) completedIds.add('level-08');
    if (this.levelNineCompleted()) completedIds.add('level-09');
    if (this.levelTenCompleted()) completedIds.add('level-10');
    if (this.levelFourteenCompleted()) completedIds.add('level-14');
    return ALL_LEVEL_PORTALS.filter((p) => completedIds.has(p.id));
  });

  private bumpTimer: ReturnType<typeof setTimeout> | null = null;
  private moveRequestHandler: ((dir: CardinalDirection) => void) | null = null;
  private resetRequestHandler: (() => void) | null = null;

  constructor() {
    this.loadSavedProgress();
  }

  private loadSavedProgress(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SaveStatePayload> | null;
      if (!parsed || typeof parsed !== 'object') return;

      const completed = new Set<string>(
        Array.isArray(parsed.completedLevelIds)
          ? parsed.completedLevelIds.filter((id): id is string => typeof id === 'string')
          : [],
      );

      if (parsed.abilities?.canClimbOneUnit === true) {
        completed.add('level-01');
      }

      if (Array.isArray(parsed.unlockedSkins)) {
        if (parsed.unlockedSkins.includes('mahjong-dice')) completed.add('level-01');
        if (parsed.unlockedSkins.includes('halloween-brain')) completed.add('level-02');
        if (parsed.unlockedSkins.includes('twilight-zenith')) completed.add('level-05');
        if (parsed.unlockedSkins.includes('golden-honeycomb')) completed.add('level-06');
        if (parsed.unlockedSkins.includes('butterfly')) completed.add('level-08');
        if (parsed.unlockedSkins.includes('weimar-textile')) completed.add('level-14');
      }

      this.levelOneCompleted.set(completed.has('level-01'));
      this.levelTwoCompleted.set(completed.has('level-02'));
      this.levelThreeCompleted.set(completed.has('level-03'));
      this.levelFourCompleted.set(completed.has('level-04'));
      this.levelFiveCompleted.set(completed.has('level-05'));
      this.levelSixCompleted.set(completed.has('level-06'));
      this.levelSevenCompleted.set(completed.has('level-07'));
      this.levelEightCompleted.set(completed.has('level-08'));
      this.levelNineCompleted.set(completed.has('level-09'));
      this.levelTenCompleted.set(completed.has('level-10'));
      this.levelFourteenCompleted.set(completed.has('level-14'));
    } catch {
      // Ignore corrupted or inaccessible localStorage
    }
  }

  private saveProgress(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const completedLevelIds: string[] = [];
      if (this.levelOneCompleted()) completedLevelIds.push('level-01');
      if (this.levelTwoCompleted()) completedLevelIds.push('level-02');
      if (this.levelThreeCompleted()) completedLevelIds.push('level-03');
      if (this.levelFourCompleted()) completedLevelIds.push('level-04');
      if (this.levelFiveCompleted()) completedLevelIds.push('level-05');
      if (this.levelSixCompleted()) completedLevelIds.push('level-06');
      if (this.levelSevenCompleted()) completedLevelIds.push('level-07');
      if (this.levelEightCompleted()) completedLevelIds.push('level-08');
      if (this.levelNineCompleted()) completedLevelIds.push('level-09');
      if (this.levelTenCompleted()) completedLevelIds.push('level-10');
      if (this.levelFourteenCompleted()) completedLevelIds.push('level-14');

      const unlockedSkins: HubPlayerSkin[] = ['basalt'];
      if (this.diceSkinUnlocked()) unlockedSkins.push('mahjong-dice');
      if (this.brainSkinUnlocked()) unlockedSkins.push('halloween-brain');
      if (this.twilightZenithSkinUnlocked()) unlockedSkins.push('twilight-zenith');
      if (this.honeycombSkinUnlocked()) unlockedSkins.push('golden-honeycomb');
      if (this.butterflySkinUnlocked()) unlockedSkins.push('butterfly');
      if (this.weimarSkinUnlocked()) unlockedSkins.push('weimar-textile');

      const payload: SaveStatePayload = {
        version: 1,
        completedLevelIds,
        abilities: {
          canClimbOneUnit: this.canClimbOneUnit(),
        },
        unlockedSkins,
      };
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private browsing errors
    }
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
    } else if (portal.id === 'level-05') {
      this.viewMode.set('level-05');
    } else if (portal.id === 'level-06') {
      this.viewMode.set('level-06');
    } else if (portal.id === 'level-07') {
      this.viewMode.set('level-07');
    } else if (portal.id === 'level-08') {
      this.viewMode.set('level-08');
    } else if (portal.id === 'level-09') {
      this.viewMode.set('level-09');
    } else if (portal.id === 'level-10') {
      this.viewMode.set('level-10');
    } else if (portal.id === 'level-14') {
      this.viewMode.set('level-14');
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
    this.saveProgress();
  }

  markLevelTwoCompleted(): void {
    const firstClear = !this.levelTwoCompleted();
    this.levelTwoCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('halloween-brain');
    }
    this.saveProgress();
  }

  markLevelThreeCompleted(): void {
    this.levelThreeCompleted.set(true);
    this.saveProgress();
  }

  markLevelFourCompleted(): void {
    this.levelFourCompleted.set(true);
    this.saveProgress();
  }

  markLevelFiveCompleted(): void {
    const firstClear = !this.levelFiveCompleted();
    this.levelFiveCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('twilight-zenith');
    }
    this.saveProgress();
  }

  markLevelSixCompleted(): void {
    const firstClear = !this.levelSixCompleted();
    this.levelSixCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('golden-honeycomb');
    }
    this.saveProgress();
  }

  markLevelSevenCompleted(): void {
    this.levelSevenCompleted.set(true);
    this.saveProgress();
  }

  markLevelEightCompleted(): void {
    const firstClear = !this.levelEightCompleted();
    this.levelEightCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('butterfly');
    }
    this.saveProgress();
  }

  markLevelNineCompleted(): void {
    this.levelNineCompleted.set(true);
    this.saveProgress();
  }

  markLevelTenCompleted(): void {
    this.levelTenCompleted.set(true);
    this.saveProgress();
  }

  markLevelFourteenCompleted(): void {
    const firstClear = !this.levelFourteenCompleted();
    this.levelFourteenCompleted.set(true);
    if (firstClear) {
      this.equippedHubSkin.set('weimar-textile');
    }
    this.saveProgress();
  }

  isSkinUnlocked(skin: HubPlayerSkin): boolean {
    if (skin === 'basalt') return true;
    if (skin === 'mahjong-dice') return this.diceSkinUnlocked();
    if (skin === 'halloween-brain') return this.brainSkinUnlocked();
    if (skin === 'twilight-zenith') return this.twilightZenithSkinUnlocked();
    if (skin === 'golden-honeycomb') return this.honeycombSkinUnlocked();
    if (skin === 'butterfly') return this.butterflySkinUnlocked();
    return this.weimarSkinUnlocked();
  }

  setHubSkin(skin: HubPlayerSkin): void {
    if (!this.isSkinUnlocked(skin)) return;
    this.equippedHubSkin.set(skin);
  }

  returnToHub(): void {
    this.viewMode.set('hub');
    this.enteredPortal.set(null);
  }

  cycleBiome(): void {
    const order: BiomeId[] = ['twilight-basalt', 'sunny-meadow', 'bauhaus-blueprint'];
    const currentIdx = order.indexOf(this.activeBiome());
    const nextBiome = order[(currentIdx + 1) % order.length];
    const nextSpawn: GridCoord =
      nextBiome === 'bauhaus-blueprint'
        ? { x: BAUHAUS_SPAWN_X, z: BAUHAUS_SPAWN_Z }
        : { x: SPAWN_GRID_X, z: SPAWN_GRID_Z };

    this.activeBiome.set(nextBiome);
    this.playerCoords.set(nextSpawn);
    this.activeDirection.set(null);
    this.isCompletedMenuOpen.set(false);
    this.enteredPortal.set(null);
    this.viewMode.set('hub');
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
