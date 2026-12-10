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
import { LEVEL_FOUR_BOARD } from '../levels/level-four-data';
import { FloatingCageEngine } from '../levels/level-six-engine';
import { BlockAxis3D } from '../levels/rapier-cage-physics';
import { GameState } from '../services/game-state';

@Component({
  selector: 'app-level-four-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block fixed inset-0 z-30 bg-[#0d111a]',
  },
  template: `
    <div class="relative w-full h-full overflow-hidden bg-[#0d111a]">
      <div #levelFourHost class="w-full h-full"></div>

      <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div class="pointer-events-auto border border-white/10 bg-[#0d111a]/92 px-4 py-3 rounded-xl shadow-md">
            <div class="flex items-baseline gap-3">
              <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                04. Echo Causeway
              </h1>
              <span class="text-xs text-amber-400/95 font-medium whitespace-nowrap">
                5×5×4 Floating Cage
              </span>
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
              <span>Moves {{ moves() }}</span>
              <span aria-hidden="true">·</span>
              <span class="text-amber-300">{{ selectedLabel() }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ axisDescription() }}</span>
              @if (gameState.undoUnlocked()) {
                <span aria-hidden="true">·</span>
                <span class="text-amber-300">Undo (Z)</span>
              }
            </div>
            <p class="mt-1.5 text-xs text-slate-400">
              Free the Halloween Brain through the East gate. Drag a block or select with Tab and slide along its locked axis.
            </p>
          </div>

          @if (!physicsReady()) {
            <div class="pointer-events-auto border border-sky-400/30 bg-[#0d111a]/94 px-4 py-2 rounded-lg text-xs text-sky-200 shadow-sm" role="status">
              Initializing Rapier collision simulation…
            </div>
          }
          @if (hintNotice(); as notice) {
            <div class="pointer-events-none border border-amber-500/35 bg-[#0d111a]/94 px-4 py-2 rounded-lg text-xs text-amber-200 shadow-sm" role="status">
              {{ notice }}
            </div>
          }
        </header>

        @if (completed()) {
          <div class="pointer-events-auto self-center w-full max-w-md border border-lime-500/40 bg-[#0d111a]/96 rounded-2xl p-6 text-center shadow-lg">
            <div class="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-lime-500/15 text-lime-400 mb-3">
              <mat-icon>psychology</mat-icon>
            </div>
            <h2 class="font-display text-2xl font-bold text-slate-100">
              Echo Causeway Cleared
            </h2>
            <p class="mt-1.5 text-sm text-slate-300">
              The Halloween Brain escaped the floating cage in
              <span class="font-mono font-semibold text-lime-300 tabular-nums">{{ moves() }}</span>
              moves.
            </p>
            <div class="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button type="button" (click)="resetBoard()" class="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer">
                <mat-icon class="text-base leading-none">refresh</mat-icon>
                <span>Play Again (R)</span>
              </button>
              <button type="button" (click)="exitToHub()" class="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer">
                <mat-icon class="text-base leading-none">arrow_back</mat-icon>
                <span>Return to Plateau (Esc)</span>
              </button>
            </div>
          </div>
        }

        <div class="flex flex-col items-center">
          <div class="pointer-events-auto flex flex-col items-center">
            <button type="button" (click)="gameState.toggleHudCollapsed()" class="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#0d111a]/90 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer">
              <mat-icon class="text-sm leading-none">
                {{ gameState.isHudCollapsed() ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
              </mat-icon>
              <span>{{ gameState.isHudCollapsed() ? 'Show Controls (H)' : 'Hide Controls (H)' }}</span>
            </button>

            @if (!gameState.isHudCollapsed()) {
              <div class="flex flex-wrap items-center justify-center gap-3 border border-white/10 bg-[#0d111a]/92 px-4 py-2.5 rounded-xl shadow-md max-w-[95vw]">
                <div class="flex items-center gap-2 pr-3 border-r border-white/10">
                  <button type="button" (click)="cycleBlock(-1)" title="Previous floating block" class="inline-flex items-center justify-center h-8 w-8 rounded-md border border-white/10 bg-slate-800 text-slate-200 hover:border-amber-400/60 transition-colors cursor-pointer">
                    <mat-icon class="text-base leading-none">chevron_left</mat-icon>
                  </button>
                  <button type="button" (click)="cycleBlock(1)" class="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-slate-800 px-3 h-8 text-xs font-medium text-slate-200 hover:border-amber-400/60 transition-colors whitespace-nowrap cursor-pointer">
                    <span>{{ selectedLabel() }}</span>
                    <span class="text-slate-400 font-mono">(Tab)</span>
                  </button>
                  <div class="flex items-center gap-1 ml-1">
                    <button type="button" [disabled]="!physicsReady() || !canSlideNeg()" (click)="slideSelected(-1)" class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-amber-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer">
                      <mat-icon class="text-sm leading-none">{{ negSlideIcon() }}</mat-icon>
                      <span>{{ negSlideKey() }}</span>
                    </button>
                    <button type="button" [disabled]="!physicsReady() || !canSlidePos()" (click)="slideSelected(1)" class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 h-8 text-xs font-mono font-semibold text-slate-200 hover:border-amber-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer">
                      <span>{{ posSlideKey() }}</span>
                      <mat-icon class="text-sm leading-none">{{ posSlideIcon() }}</mat-icon>
                    </button>
                  </div>
                </div>

                <div class="flex items-center gap-2">
                  @if (gameState.undoUnlocked()) {
                    <button type="button" (click)="undoMove()" class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer">
                      <mat-icon class="text-sm leading-none">undo</mat-icon>
                      <span>Undo (Z)</span>
                    </button>
                  }
                  <button type="button" (click)="resetCamera()" class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer">
                    <mat-icon class="text-sm leading-none">center_focus_strong</mat-icon>
                    <span>Center View</span>
                  </button>
                  <button type="button" (click)="resetBoard()" class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer">
                    <mat-icon class="text-sm leading-none">refresh</mat-icon>
                    <span>Reset (R)</span>
                  </button>
                  <button type="button" (click)="gameState.toggleMute()" class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer">
                    <mat-icon class="text-sm leading-none">{{ gameState.isMuted() ? 'volume_off' : 'volume_up' }}</mat-icon>
                    <span>{{ gameState.isMuted() ? 'Muted' : 'Sound' }}</span>
                  </button>
                  <button type="button" (click)="exitToHub()" class="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer">
                    <mat-icon class="text-sm leading-none">arrow_back</mat-icon>
                    <span>Plateau (Esc)</span>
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
export class LevelFourView {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('levelFourHost');

  protected readonly physicsReady = signal(false);
  protected readonly moves = signal(0);
  protected readonly selectedLabel = signal('Halloween Brain');
  protected readonly selectedAxis = signal<BlockAxis3D>('x');
  protected readonly canSlideNeg = signal(false);
  protected readonly canSlidePos = signal(false);
  protected readonly completed = signal(false);
  protected readonly hintNotice = signal<string | null>(null);

  private engine: FloatingCageEngine | null = null;
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      this.engine?.setMuted(this.gameState.isMuted());
    });

    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const hostEl = this.canvasHost()?.nativeElement;
      if (!hostEl) return;

      this.engine = new FloatingCageEngine(
        hostEl,
        {
          onPhysicsReadyChange: (ready) => this.physicsReady.set(ready),
          onStateChange: (payload) => {
            this.moves.set(payload.moves);
            this.selectedLabel.set(payload.selectedLabel);
            this.selectedAxis.set(payload.selectedAxis);
            this.canSlideNeg.set(payload.canSlideNeg);
            this.canSlidePos.set(payload.canSlidePos);
            this.completed.set(payload.completed);
            if (payload.completed) this.gameState.markLevelFourCompleted();
          },
          onHintNotice: (message) => this.showHint(message),
          onContextLost: () => this.gameState.webglStatus.set('context-lost'),
          onContextRestored: () => this.gameState.webglStatus.set('ready'),
        },
        { board: LEVEL_FOUR_BOARD, targetAsset: 'brain', escapeTargetX: 4.7 },
      );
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
    if (axis === 'x') return 'East-West (X)';
    if (axis === 'y') return 'Up-Down (Y)';
    return 'North-South (Z)';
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

  protected undoMove(): void {
    if (!this.engine?.undoLastMove()) this.showHint('No recent puzzle move to undo');
  }

  protected resetCamera(): void {
    this.engine?.resetCameraView();
  }

  protected resetBoard(): void {
    this.engine?.resetBoard();
    this.showHint('Floating cage reset — clear the route to the East gate');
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
      } else {
        this.undoMove();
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
    } else if (event.code === 'KeyQ' || event.code === 'PageDown') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('y', -1);
    } else if (event.code === 'KeyE' || event.code === 'PageUp') {
      event.preventDefault();
      this.engine?.slideSelectedAlongAxis('y', 1);
    }
  }
}
