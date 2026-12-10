import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  PLATFORM_ID,
  untracked,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { WorldSceneEngine } from '../engine/world-scene';
import { GameState } from '../services/game-state';
import { BiomeId, CardinalDirection } from '../world/world-types';

const KEY_TO_DIRECTION: Record<string, CardinalDirection> = {
  KeyW: 'north',
  ArrowUp: 'north',
  KeyS: 'south',
  ArrowDown: 'south',
  KeyA: 'west',
  ArrowLeft: 'west',
  KeyD: 'east',
  ArrowRight: 'east',
};

@Component({
  selector: 'app-hub-viewport',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-full h-full',
  },
  template: `
    <div class="relative w-full h-full bg-[#0d111a]">
      <div #canvasHost class="w-full h-full"></div>

      @if (gameState.webglStatus() === 'context-lost') {
        <div
          class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0d111a]/95 text-center px-6"
        >
          <mat-icon class="text-amber-400 text-4xl mb-3">layers_clear</mat-icon>
          <h2 class="font-display text-xl font-semibold text-slate-100">
            3D Viewport Paused
          </h2>
          <p class="mt-2 max-w-md text-sm text-slate-400">
            WebGL rendering context was interrupted. Waiting for GPU surface restoration.
          </p>
        </div>
      }

      @if (gameState.webglStatus() === 'unsupported') {
        <div
          class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0d111a] text-center px-6"
        >
          <mat-icon class="text-amber-400 text-4xl mb-3">view_in_ar</mat-icon>
          <h2 class="font-display text-xl font-semibold text-slate-100">
            WebGL Unavailable
          </h2>
          <p class="mt-2 max-w-md text-sm text-slate-400">
            This browser environment does not support WebGL2 rendering for the 50×50 world.
          </p>
        </div>
      }
    </div>
  `,
})
export class HubViewport {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('canvasHost');

  private engine: WorldSceneEngine | null = null;
  private lastLoadedBiome: BiomeId | null = null;
  private pressedDirs = new Set<CardinalDirection>();

  constructor() {
    effect(() => {
      const biome = this.gameState.activeBiome();
      const world = this.gameState.worldData();
      if (!this.engine || this.lastLoadedBiome === biome) return;
      this.lastLoadedBiome = biome;
      const spawn = untracked(() => this.gameState.playerCoords());
      this.engine.loadBiome(world, spawn);
    });

    effect(() => {
      const muted = this.gameState.isMuted();
      this.engine?.setMuted(muted);
    });

    effect(() => {
      const skin = this.gameState.equippedHubSkin();
      this.engine?.setPlayerSkin(skin);
    });

    effect(() => {
      const canClimb = this.gameState.canClimbOneUnit();
      this.engine?.setCanClimbOneUnit(canClimb);
    });

    effect(() => {
      const paused =
        this.gameState.viewMode() !== 'hub' || this.gameState.isCompletedMenuOpen();
      this.engine?.setPaused(paused);
      if (paused) {
        this.pressedDirs.clear();
        this.engine?.setHeldDirection(null);
      }
    });

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const hostEl = this.canvasHost()?.nativeElement;
      if (!hostEl) return;

      const probe = document.createElement('canvas').getContext('webgl');
      if (!probe) {
        this.gameState.webglStatus.set('unsupported');
        return;
      }

      const initialWorld = this.gameState.worldData();
      this.lastLoadedBiome = initialWorld.biome;

      this.engine = new WorldSceneEngine(hostEl, initialWorld, {
        onStepComplete: (gx, gz, didMove) => {
          this.gameState.updatePlayerPosition(gx, gz, didMove);
        },
        onUndoStepComplete: (gx, gz) => {
          this.gameState.undoPlayerPosition(gx, gz);
        },
        onMovingChange: (isMoving) => {
          this.gameState.isMoving.set(isMoving);
        },
        onBlockedBump: (reason) => {
          this.gameState.showBumpNotice(reason);
        },
        onContextLost: () => {
          this.gameState.webglStatus.set('context-lost');
        },
        onContextRestored: () => {
          this.gameState.webglStatus.set('ready');
        },
      });
      this.engine.loadBiome(initialWorld, this.gameState.playerCoords());

      this.engine.setMuted(this.gameState.isMuted());
      this.engine.setPlayerSkin(this.gameState.equippedHubSkin());
      this.engine.setCanClimbOneUnit(this.gameState.canClimbOneUnit());

      this.gameState.registerSceneHandlers(
        (dir) => this.engine?.requestStep(dir),
        () => this.engine?.resetToPlaza(),
      );

      const onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
      const onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event);
      const onBlur = () => {
        this.pressedDirs.clear();
        this.gameState.activeDirection.set(null);
        this.engine?.setHeldDirection(null);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        this.gameState.clearSceneHandlers();
        this.engine?.dispose();
        this.engine = null;
      });
    });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.code === 'KeyH') {
      event.preventDefault();
      this.gameState.toggleHudCollapsed();
      return;
    }

    if (this.gameState.viewMode() !== 'hub') {
      if (this.gameState.viewMode() === 'level-stub' && event.code === 'Escape') {
        event.preventDefault();
        this.gameState.returnToHub();
      }
      return;
    }

    if (event.code === 'Tab') {
      event.preventDefault();
      this.gameState.toggleCompletedMenu();
      return;
    }

    if (this.gameState.isCompletedMenuOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.gameState.closeCompletedMenu();
      }
      return;
    }

    if (event.code === 'KeyZ' && this.gameState.undoUnlocked()) {
      event.preventDefault();
      if (!this.engine?.undoLastMove()) {
        this.gameState.showBumpNotice('No recent world move to undo');
      }
      return;
    }

    if (event.code === 'KeyE' || event.code === 'Enter') {
      if (this.gameState.activePortal()) {
        event.preventDefault();
        this.gameState.enterActivePortal();
      }
      return;
    }

    const dir = KEY_TO_DIRECTION[event.code];
    if (!dir) return;

    event.preventDefault();
    this.pressedDirs.add(dir);
    this.gameState.activeDirection.set(dir);
    this.engine?.setHeldDirection(dir);

    if (!event.repeat) {
      this.engine?.requestStep(dir);
    }
  }

  private handleKeyUp(event: KeyboardEvent): void {
    const dir = KEY_TO_DIRECTION[event.code];
    if (!dir) return;

    this.pressedDirs.delete(dir);
    const remaining = Array.from(this.pressedDirs);
    const nextHeld = remaining.length > 0 ? remaining[remaining.length - 1] : null;
    this.gameState.activeDirection.set(nextHeld);
    this.engine?.setHeldDirection(nextHeld);
  }
}
