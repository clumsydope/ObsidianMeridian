import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { LevelSevenEngine } from '../levels/level-seven-engine';
import { GameState } from '../services/game-state';
import { CardinalDirection } from '../world/world-types';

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

const EXCEL_COLS = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'] as const;

@Component({
  selector: 'app-level-seven-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block fixed inset-0 z-30 bg-[#0d111a]',
  },
  template: `
    <div class="relative w-full h-full overflow-hidden bg-[#87ceeb]">
      <div #levelSevenHost class="w-full h-full"></div>

      <!-- HUD Overlay -->
      <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
        <!-- Top Row: Level Title, Bridge Status & Coordinates -->
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div
            class="pointer-events-auto border border-white/15 bg-slate-950/88 px-4 py-3 rounded-xl shadow-md"
          >
            <div class="flex items-baseline gap-3">
              <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                07. Sunbeam Crossing
              </h1>
              <span class="text-xs text-amber-300 font-medium whitespace-nowrap">
                Sunny Meadow River Crossing
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
              <span
                [class.text-emerald-400]="bridgeExtended()"
                [class.text-rose-400]="!bridgeExtended()"
              >
                Red Bridge {{ bridgeExtended() ? 'Extended' : 'Retracted' }}
              </span>
              <span aria-hidden="true">·</span>
              <span>Moves {{ moves() }}</span>
              <span aria-hidden="true">·</span>
              <span>Cell {{ cellLabel() }}</span>
            </div>

            <p class="mt-1.5 text-xs text-slate-400">
              Press blue tile H3 to extend the red bridge at D15:E15, then climb West bank steps to B2. Drag anywhere to rotate room.
            </p>

            @if (!gameState.canClimbOneUnit()) {
              <div
                class="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-xs text-amber-200"
                role="alert"
              >
                <mat-icon class="text-sm leading-none text-amber-400 shrink-0">lock</mat-icon>
                <span>Climb ability locked — clear Level 01 (Roll the Dice) to climb +1u steps.</span>
              </div>
            }
          </div>

          @if (hintNotice(); as notice) {
            <div
              class="pointer-events-none border border-amber-400/40 bg-slate-950/92 px-4 py-2 rounded-lg text-xs text-amber-200 shadow-sm"
              role="status"
            >
              {{ notice }}
            </div>
          }
        </header>

        <!-- Victory Overlay -->
        @if (completed()) {
          <div class="pointer-events-auto self-center w-full max-w-md border border-emerald-400/45 bg-slate-950/95 rounded-2xl p-6 text-center shadow-lg">
            <div class="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-emerald-500/15 text-emerald-400 mb-3">
              <mat-icon>verified</mat-icon>
            </div>
            <h2 class="font-display text-2xl font-bold text-slate-100">
              Sunbeam Crossing Cleared
            </h2>
            <p class="mt-1.5 text-sm text-slate-300">
              Crossed the recessed river and reached B2 in
              <span class="font-mono font-semibold text-emerald-300 tabular-nums">{{ moves() }}</span>
              moves.
            </p>

            <div class="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-left text-xs text-slate-200">
              <div class="font-semibold text-emerald-300 mb-1">Progress Saved</div>
              <div>07. Sunbeam Crossing added to your Tab Completed Levels list.</div>
            </div>

            <div class="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                (click)="resetBoard()"
                class="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <mat-icon class="text-base leading-none">refresh</mat-icon>
                <span>Play Again (R)</span>
              </button>

              <button
                type="button"
                (click)="exitToHub()"
                class="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <mat-icon class="text-base leading-none">arrow_back</mat-icon>
                <span>Return to Meadow (Esc)</span>
              </button>
            </div>
          </div>
        }

        <!-- Bottom Collapsible Control Dock (Scroll wheel zooms; no zoom preset buttons) -->
        <div class="flex flex-col items-center">
          <div class="pointer-events-auto flex flex-col items-center">
            <button
              type="button"
              (click)="gameState.toggleHudCollapsed()"
              class="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-slate-950/90 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <mat-icon class="text-sm leading-none">
                {{ gameState.isHudCollapsed() ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
              </mat-icon>
              <span>{{ gameState.isHudCollapsed() ? 'Show Controls (H)' : 'Hide Controls (H)' }}</span>
            </button>

            @if (!gameState.isHudCollapsed()) {
              <div
                class="flex flex-wrap items-center justify-center gap-3 border border-white/15 bg-slate-950/90 px-4 py-2.5 rounded-xl shadow-md max-w-[95vw]"
              >
                <!-- WASD Controls -->
                <div class="flex items-center gap-1 pr-3 border-r border-white/10">
                  <button
                    type="button"
                    aria-label="Roll West (A)"
                    (click)="step('west')"
                    [class.bg-amber-500]="activeDir() === 'west'"
                    [class.text-slate-950]="activeDir() === 'west'"
                    [class.bg-slate-800]="activeDir() !== 'west'"
                    [class.text-slate-200]="activeDir() !== 'west'"
                    class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    A
                  </button>
                  <div class="flex flex-col gap-1">
                    <button
                      type="button"
                      aria-label="Roll North (W)"
                      (click)="step('north')"
                      [class.bg-amber-500]="activeDir() === 'north'"
                      [class.text-slate-950]="activeDir() === 'north'"
                      [class.bg-slate-800]="activeDir() !== 'north'"
                      [class.text-slate-200]="activeDir() !== 'north'"
                      class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      W
                    </button>
                    <button
                      type="button"
                      aria-label="Roll South (S)"
                      (click)="step('south')"
                      [class.bg-amber-500]="activeDir() === 'south'"
                      [class.text-slate-950]="activeDir() === 'south'"
                      [class.bg-slate-800]="activeDir() !== 'south'"
                      [class.text-slate-200]="activeDir() !== 'south'"
                      class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      S
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Roll East (D)"
                    (click)="step('east')"
                    [class.bg-amber-500]="activeDir() === 'east'"
                    [class.text-slate-950]="activeDir() === 'east'"
                    [class.bg-slate-800]="activeDir() !== 'east'"
                    [class.text-slate-200]="activeDir() !== 'east'"
                    class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    D
                  </button>
                </div>

                <!-- Actions -->
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="resetCamera()"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="text-sm leading-none">center_focus_strong</mat-icon>
                    <span>Center View</span>
                  </button>

                  <button
                    type="button"
                    (click)="resetBoard()"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="text-sm leading-none">refresh</mat-icon>
                    <span>Reset (R)</span>
                  </button>

                  <button
                    type="button"
                    (click)="gameState.toggleMute()"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="text-sm leading-none">
                      {{ gameState.isMuted() ? 'volume_off' : 'volume_up' }}
                    </mat-icon>
                    <span>{{ gameState.isMuted() ? 'Muted' : 'Sound' }}</span>
                  </button>

                  <button
                    type="button"
                    (click)="exitToHub()"
                    class="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <mat-icon class="text-sm leading-none">arrow_back</mat-icon>
                    <span>Meadow (Esc)</span>
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LevelSevenView {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('levelSevenHost');

  protected readonly coords = signal<{ x: number; z: number }>({ x: 14, z: 13 });
  protected readonly moves = signal<number>(0);
  protected readonly bridgeExtended = signal<boolean>(false);
  protected readonly completed = signal<boolean>(false);
  protected readonly hintNotice = signal<string | null>(null);
  protected readonly activeDir = signal<CardinalDirection | null>(null);

  protected readonly cellLabel = computed<string>(() => {
    const { x, z } = this.coords();
    const col = EXCEL_COLS[x] ?? '?';
    return `${col}${z + 2}`;
  });

  private engine: LevelSevenEngine | null = null;
  private pressedDirs = new Set<CardinalDirection>();
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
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

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const hostEl = this.canvasHost()?.nativeElement;
      if (!hostEl) return;

      this.engine = new LevelSevenEngine(
        hostEl,
        this.gameState.equippedHubSkin(),
        this.gameState.canClimbOneUnit(),
        {
        onStateChange: (payload) => {
          this.coords.set({ x: payload.gridX, z: payload.gridZ });
          this.moves.set(payload.moves);
          this.bridgeExtended.set(payload.bridgeExtended);
          this.completed.set(payload.completed);
          if (payload.completed) {
            this.gameState.markLevelSevenCompleted();
          }
        },
        onHintNotice: (message) => this.showHint(message),
        onContextLost: () => this.gameState.webglStatus.set('context-lost'),
        onContextRestored: () => this.gameState.webglStatus.set('ready'),
      });

      this.engine.setMuted(this.gameState.isMuted());

      const onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
      const onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event);
      const onBlur = () => {
        this.pressedDirs.clear();
        this.activeDir.set(null);
        this.engine?.setHeldDirection(null);
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        if (this.hintTimer) clearTimeout(this.hintTimer);
        this.engine?.dispose();
        this.engine = null;
      });
    });
  }

  protected step(dir: CardinalDirection): void {
    this.engine?.requestStep(dir);
  }

  protected resetCamera(): void {
    this.engine?.resetCameraView();
  }

  protected resetBoard(): void {
    this.engine?.resetBoard();
    this.showHint('Level reset — reach blue tile H3 to extend the red bridge');
  }

  protected exitToHub(): void {
    this.gameState.returnToHub();
  }

  private showHint(message: string): void {
    this.hintNotice.set(message);
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => {
      this.hintNotice.set(null);
      this.hintTimer = null;
    }, 2400);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.code === 'Escape') {
      event.preventDefault();
      this.exitToHub();
      return;
    }

    if (event.code === 'KeyR') {
      event.preventDefault();
      this.resetBoard();
      return;
    }

    if (event.code === 'KeyH') {
      return; // HubViewport listener toggles HUD globally
    }

    const dir = KEY_TO_DIRECTION[event.code];
    if (!dir) return;

    event.preventDefault();
    this.pressedDirs.add(dir);
    this.activeDir.set(dir);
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
    const next = remaining.length > 0 ? remaining[remaining.length - 1] : null;
    this.activeDir.set(next);
    this.engine?.setHeldDirection(next);
  }
}
