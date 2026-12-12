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
import { LevelEightEngine } from '../levels/level-eight-engine';
import { BlockAxis3D, BlockLength3D } from '../levels/rapier-cage-physics';
import { GameState } from '../services/game-state';

@Component({
  selector: 'app-level-eight-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block fixed inset-0 z-30 bg-[#0d111a]',
  },
  template: `
    <div class="relative w-full h-full overflow-hidden bg-[#0d111a]">
      <div #levelEightHost class="w-full h-full"></div>

      <!-- HUD Overlay -->
      <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
        <!-- Top Row: Title, Moves, Selected Block Axis & Length Info -->
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div
            class="pointer-events-auto border border-white/10 bg-[#0d111a]/92 px-4 py-3 rounded-xl shadow-md"
          >
            <div class="flex items-baseline gap-3">
              <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                08. Butterfly Conservatory
              </h1>
              <span class="text-xs text-sky-400/95 font-medium whitespace-nowrap">
                6×6×6 Floating Cage · 2×3u &amp; 3×2u
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
              <span>Moves {{ moves() }}</span>
              <span aria-hidden="true">·</span>
              <span class="text-sky-300">{{ selectedLabel() }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ axisDescription() }}</span>
            </div>

            <p class="mt-1.5 text-xs text-slate-400">
              Slide 2×1 &amp; 3×1 floating beams along X/Y/Z (drag or Tab + A/D · W/S · Q/E). Left-drag empty space or middle-drag to orbit cage center.
            </p>
          </div>

          @if (hintNotice(); as notice) {
            <div
              class="pointer-events-none border border-sky-500/35 bg-[#0d111a]/94 px-4 py-2 rounded-lg text-xs text-sky-200 shadow-sm"
              role="status"
            >
              {{ notice }}
            </div>
          }
        </header>

        <!-- Victory Overlay -->
        @if (completed()) {
          <div class="pointer-events-auto self-center w-full max-w-md border border-sky-500/45 bg-[#0d111a]/96 rounded-2xl p-6 text-center shadow-lg">
            <div class="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-sky-500/15 text-sky-400 mb-3">
              <mat-icon>flutter_dash</mat-icon>
            </div>
            <h2 class="font-display text-2xl font-bold text-slate-100">
              Butterfly Conservatory Cleared
            </h2>
            <p class="mt-1.5 text-sm text-slate-300">
              Butterfly Core cube escaped the 3D conservatory cage in
              <span class="font-mono font-semibold text-sky-300 tabular-nums">{{ moves() }}</span>
              moves.
            </p>

            <div class="mt-4 rounded-xl border border-sky-500/25 bg-sky-500/10 px-4 py-3 text-left text-xs text-slate-200">
              <div class="font-semibold text-sky-300 mb-1">Hub Reward Unlocked</div>
              <div>Butterfly Cube Skin · Switch anytime via Change Skin</div>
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
                class="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300 transition-colors cursor-pointer"
              >
                <mat-icon class="text-base leading-none">arrow_back</mat-icon>
                <span>Return to Meadow (Esc)</span>
              </button>
            </div>
          </div>
        }

        <!-- Bottom Collapsible Control Dock (No zoom buttons; scroll zooms) -->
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
                <!-- Block Selection & Constrained 3-Axis Slide Controls -->
                <div class="flex items-center gap-2 pr-3 border-r border-white/10">
                  <button
                    type="button"
                    (click)="cycleBlock(-1)"
                    title="Previous Floating Block"
                    class="inline-flex items-center justify-center h-8 w-8 rounded-md border border-white/10 bg-slate-800 text-slate-200 hover:border-sky-400/60 transition-colors cursor-pointer"
                  >
                    <mat-icon class="text-base leading-none">chevron_left</mat-icon>
                  </button>

                  <button
                    type="button"
                    (click)="cycleBlock(1)"
                    class="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-slate-800 px-3 h-8 text-xs font-medium text-slate-200 hover:border-sky-400/60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{{ selectedLabel() }}</span>
                    <span class="text-slate-400 font-mono">(Tab)</span>
                  </button>

                  <div class="flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      [disabled]="!physicsReady() || !canSlideNeg()"
                      (click)="slideSelected(-1)"
                      class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-sky-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <mat-icon class="text-sm leading-none">
                        {{ negSlideIcon() }}
                      </mat-icon>
                      <span>{{ negSlideKey() }}</span>
                    </button>

                    <button
                      type="button"
                      [disabled]="!physicsReady() || !canSlidePos()"
                      (click)="slideSelected(1)"
                      class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-sky-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <span>{{ posSlideKey() }}</span>
                      <mat-icon class="text-sm leading-none">
                        {{ posSlideIcon() }}
                      </mat-icon>
                    </button>
                  </div>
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
                    class="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
export class LevelEightView {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('levelEightHost');

  protected readonly physicsReady = signal<boolean>(false);
  protected readonly moves = signal<number>(0);
  protected readonly selectedLabel = signal<string>('Butterfly Core (2×1)');
  protected readonly selectedAxis = signal<BlockAxis3D>('x');
  protected readonly selectedLength = signal<BlockLength3D>(2);
  protected readonly canSlideNeg = signal<boolean>(false);
  protected readonly canSlidePos = signal<boolean>(false);
  protected readonly completed = signal<boolean>(false);
  protected readonly hintNotice = signal<string | null>(null);

  private engine: LevelEightEngine | null = null;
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

      this.engine = new LevelEightEngine(hostEl, {
        onPhysicsReadyChange: (ready) => this.physicsReady.set(ready),
        onStateChange: (payload) => {
          this.moves.set(payload.moves);
          this.selectedLabel.set(payload.selectedLabel);
          this.selectedAxis.set(payload.selectedAxis);
          this.selectedLength.set(payload.selectedLength);
          this.canSlideNeg.set(payload.canSlideNeg);
          this.canSlidePos.set(payload.canSlidePos);
          this.completed.set(payload.completed);
          if (payload.completed) {
            this.gameState.markLevelEightCompleted();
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

  protected axisDescription(): string {
    const axis = this.selectedAxis();
    const len = this.selectedLength();
    if (axis === 'x') return `${len}×1 · East-West (X)`;
    if (axis === 'y') return `${len}×1 · Up-Down (Y)`;
    return `${len}×1 · North-South (Z)`;
  }

  protected negSlideKey(): string {
    const axis = this.selectedAxis();
    if (axis === 'x') return 'A';
    if (axis === 'y') return 'Q';
    return 'W';
  }

  protected posSlideKey(): string {
    const axis = this.selectedAxis();
    if (axis === 'x') return 'D';
    if (axis === 'y') return 'E';
    return 'S';
  }

  protected negSlideIcon(): string {
    const axis = this.selectedAxis();
    if (axis === 'x') return 'west';
    if (axis === 'y') return 'arrow_downward';
    return 'north';
  }

  protected posSlideIcon(): string {
    const axis = this.selectedAxis();
    if (axis === 'x') return 'east';
    if (axis === 'y') return 'arrow_upward';
    return 'south';
  }

  protected cycleBlock(step: number): void {
    this.engine?.cycleSelection(step);
  }

  protected slideSelected(delta: -1 | 1): void {
    this.engine?.slideSelected(delta);
  }

  protected resetCamera(): void {
    this.engine?.resetCameraView();
  }

  protected resetBoard(): void {
    this.engine?.resetBoard();
    this.showHint('Conservatory cage reset — clear a 3D path for the Butterfly Core');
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
    } else if (event.code === 'KeyQ' || event.code === 'PageDown') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('y', -1);
    } else if (event.code === 'KeyE' || event.code === 'PageUp') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('y', 1);
    }
  }
}
