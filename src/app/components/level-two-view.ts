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
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { BlockAxis } from '../levels/level-two-data';
import { LevelTwoEngine } from '../levels/level-two-engine';
import { GameState } from '../services/game-state';

@Component({
  selector: 'app-level-two-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block fixed inset-0 z-30 bg-[#0d111a]',
  },
  template: `
    <div class="relative w-full h-full overflow-hidden bg-[#0d111a]">
      <div #levelTwoHost class="w-full h-full"></div>

      <!-- HUD Overlay -->
      <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
        <!-- Top Row: Title, Moves, Selected Block Axis Info -->
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div
            class="pointer-events-auto border border-white/10 bg-[#0d111a]/92 px-4 py-3 rounded-xl shadow-md"
          >
            <div class="flex items-baseline gap-3">
              <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                02. Free the Mind
              </h1>
              <span class="text-xs text-lime-400/90 font-medium whitespace-nowrap">
                Glass Cage 2×1 Slide Puzzle
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
              <span>Moves {{ moves() }}</span>
              <span aria-hidden="true">·</span>
              <span class="text-amber-300">{{ selectedLabel() }}</span>
              <span aria-hidden="true">·</span>
              <span>
                {{ selectedAxis() === 'x' ? 'Axis East-West' : 'Axis North-South' }}
              </span>
              @if (gameState.undoUnlocked()) {
                <span aria-hidden="true">·</span>
                <span class="text-amber-300">Undo (Z)</span>
              }
            </div>

            <p class="mt-1.5 text-xs text-slate-400">
              Drag 2×1 cubes along their rail or use Tab + WASD to free the Halloween brain core through the East gate.
            </p>
          </div>

          @if (hintNotice(); as notice) {
            <div
              class="pointer-events-none border border-amber-500/35 bg-[#0d111a]/94 px-4 py-2 rounded-lg text-xs text-amber-200 shadow-sm"
              role="status"
            >
              {{ notice }}
            </div>
          }
        </header>

        <!-- Victory Overlay -->
        @if (completed()) {
          <div class="pointer-events-auto self-center w-full max-w-md border border-lime-500/40 bg-[#0d111a]/96 rounded-2xl p-6 text-center shadow-lg">
            <div class="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-lime-500/15 text-lime-400 mb-3">
              <mat-icon>psychology</mat-icon>
            </div>
            <h2 class="font-display text-2xl font-bold text-slate-100">
              Free the Mind Cleared
            </h2>
            <p class="mt-1.5 text-sm text-slate-300">
              Halloween brain core escaped the glass cage in
              <span class="font-mono font-semibold text-lime-300 tabular-nums">{{ moves() }}</span>
              moves.
            </p>

            <div class="mt-4 rounded-xl border border-lime-500/25 bg-lime-500/10 px-4 py-3 text-left text-xs text-slate-200">
              <div class="font-semibold text-lime-300 mb-1">Hub Reward Unlocked</div>
              <div>Halloween Brain Skin · Switch anytime via Change Skin</div>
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
                <span>Return to Hub (Esc)</span>
              </button>
            </div>
          </div>
        }

        <!-- Bottom Collapsible Control Dock -->
        <div class="flex flex-col items-center">
          <div class="pointer-events-auto flex flex-col items-center">
            <button
              type="button"
              (click)="gameState.toggleHudCollapsed()"
              class="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#0d111a]/90 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <mat-icon class="text-sm leading-none">
                {{ gameState.isHudCollapsed() ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
              </mat-icon>
              <span>{{ gameState.isHudCollapsed() ? 'Show Controls (H)' : 'Hide Controls (H)' }}</span>
            </button>

            @if (!gameState.isHudCollapsed()) {
              <div
                class="flex flex-wrap items-center justify-center gap-3 border border-white/10 bg-[#0d111a]/92 px-4 py-2.5 rounded-xl shadow-md max-w-[95vw]"
              >
                <!-- Block Selection & Constrained Slide Controls -->
                <div class="flex items-center gap-2 pr-3 border-r border-white/10">
                  <button
                    type="button"
                    (click)="cycleBlock(-1)"
                    title="Previous 2x1 Block"
                    class="inline-flex items-center justify-center h-8 w-8 rounded-md border border-white/10 bg-slate-800 text-slate-200 hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    <mat-icon class="text-base leading-none">chevron_left</mat-icon>
                  </button>

                  <button
                    type="button"
                    (click)="cycleBlock(1)"
                    class="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-slate-800 px-3 h-8 text-xs font-medium text-slate-200 hover:border-amber-400/60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{{ selectedLabel() }}</span>
                    <span class="text-slate-400 font-mono">(Tab)</span>
                  </button>

                  <div class="flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      [disabled]="!canSlideNeg()"
                      (click)="slideSelected(-1)"
                      class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-amber-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <mat-icon class="text-sm leading-none">
                        {{ selectedAxis() === 'x' ? 'west' : 'north' }}
                      </mat-icon>
                      <span>{{ selectedAxis() === 'x' ? 'A' : 'W' }}</span>
                    </button>

                    <button
                      type="button"
                      [disabled]="!canSlidePos()"
                      (click)="slideSelected(1)"
                      class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-amber-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <span>{{ selectedAxis() === 'x' ? 'D' : 'S' }}</span>
                      <mat-icon class="text-sm leading-none">
                        {{ selectedAxis() === 'x' ? 'east' : 'south' }}
                      </mat-icon>
                    </button>
                  </div>
                </div>

                <!-- Actions -->
                <div class="flex items-center gap-2">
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
                    <span>Hub (Esc)</span>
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
export class LevelTwoView {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('levelTwoHost');

  protected readonly moves = signal<number>(0);
  protected readonly selectedLabel = signal<string>('Brain Core');
  protected readonly selectedAxis = signal<BlockAxis>('x');
  protected readonly canSlideNeg = signal<boolean>(false);
  protected readonly canSlidePos = signal<boolean>(false);
  protected readonly completed = signal<boolean>(false);
  protected readonly hintNotice = signal<string | null>(null);

  private engine: LevelTwoEngine | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const muted = this.gameState.isMuted();
      this.engine?.setMuted(muted);
    });

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const hostEl = this.canvasHost()?.nativeElement;
      if (!hostEl) return;

      this.engine = new LevelTwoEngine(hostEl, {
        onStateChange: (payload) => {
          this.moves.set(payload.moves);
          this.selectedLabel.set(payload.selectedLabel);
          this.selectedAxis.set(payload.selectedAxis);
          this.canSlideNeg.set(payload.canSlideNeg);
          this.canSlidePos.set(payload.canSlidePos);
          this.completed.set(payload.completed);
          if (payload.completed) {
            this.gameState.markLevelTwoCompleted();
          }
        },
        onHintNotice: (message) => this.showHint(message),
        onContextLost: () => this.gameState.webglStatus.set('context-lost'),
        onContextRestored: () => this.gameState.webglStatus.set('ready'),
      });

      this.engine.setMuted(this.gameState.isMuted());

      const onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
      window.addEventListener('keydown', onKeyDown);

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('keydown', onKeyDown);
        if (this.hintTimer) clearTimeout(this.hintTimer);
        this.engine?.dispose();
        this.engine = null;
      });
    });
  }

  protected cycleBlock(step: number): void {
    this.engine?.cycleSelection(step);
  }

  protected slideSelected(delta: -1 | 1): void {
    this.engine?.slideSelected(delta);
  }

  protected resetBoard(): void {
    this.engine?.resetBoard();
    this.showHint('Cage reset — slide 2×1 blocks to free the brain core');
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

    if (event.code === 'KeyZ') {
      event.preventDefault();
      if (!this.gameState.undoUnlocked()) {
        this.showHint('Undo unlocks after clearing Level 06');
      } else if (!this.engine?.undoLastMove()) {
        this.showHint('No recent puzzle move to undo');
      }
      return;
    }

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

    if (event.code === 'Tab') {
      event.preventDefault();
      this.engine?.cycleSelection(event.shiftKey ? -1 : 1);
      return;
    }

    if (event.code === 'KeyA' || event.code === 'ArrowLeft') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('x', -1);
    } else if (event.code === 'KeyD' || event.code === 'ArrowRight') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('x', 1);
    } else if (event.code === 'KeyW' || event.code === 'ArrowUp') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('z', -1);
    } else if (event.code === 'KeyS' || event.code === 'ArrowDown') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('z', 1);
    }
  }
}
