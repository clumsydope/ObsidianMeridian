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
import {
  buildLevelFourteenBoard,
  formatWeimarThreadLabel,
  INITIAL_WEIMAR_ORIENTATION,
  WeimarCubeOrientation,
  WeimarThreadColor,
} from '../levels/level-fourteen-data';
import { LevelFourteenEngine } from '../levels/level-fourteen-engine';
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

interface MiniPatternCell {
  key: string;
  x: number;
  z: number;
  isPeg: boolean;
  isSpawn: boolean;
  rule: WeimarThreadColor | null;
  targetId: string | null;
}

@Component({
  selector: 'app-level-fourteen-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block fixed inset-0 z-30 bg-[#eae3d5]',
  },
  template: `
    <div class="relative w-full h-full overflow-hidden bg-[#eae3d5]">
      <div #levelFourteenHost class="w-full h-full"></div>

      <!-- HUD Overlay -->
      <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
        <!-- Top Row: Level Header + Target Pattern Mini-Grid & Cube Net -->
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div
            class="pointer-events-auto border border-white/15 bg-[#0d111a]/92 px-4 py-3 rounded-xl shadow-md max-w-md"
          >
            <div class="flex items-baseline gap-3">
              <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
                14. Weimar Loom
              </h1>
              <span class="text-xs text-rose-400 font-medium whitespace-nowrap">
                Bauhaus Textile Grid
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono tabular-nums">
              <span
                [class.text-emerald-400]="wovenCount() === totalTargets"
                [class.text-amber-300]="wovenCount() < totalTargets"
              >
                Woven {{ wovenCount() }}/{{ totalTargets }}
              </span>
              <span aria-hidden="true">·</span>
              <span>Moves {{ moves() }}</span>
              <span aria-hidden="true">·</span>
              <span>Tile ({{ coords().x + 1 }}, {{ coords().z + 1 }})</span>
            </div>

            <p class="mt-1.5 text-xs text-slate-400">
              Roll the shuttle cube so its downward face matches each ivory, crimson, or charcoal loom tile.
            </p>
          </div>

          @if (hintNotice(); as notice) {
            <div
              class="pointer-events-none border border-amber-500/40 bg-[#0d111a]/94 px-4 py-2 rounded-lg text-xs text-amber-200 shadow-sm"
              role="status"
            >
              {{ notice }}
            </div>
          }

          <!-- Right Card: Target Tapestry Map + Shuttle Cube Face Net -->
          <div
            class="pointer-events-auto border border-white/15 bg-[#0d111a]/92 px-4 py-3 rounded-xl shadow-md"
            aria-label="Weimar Pattern and Shuttle Orientation"
          >
            <div class="flex items-start gap-4">
              <!-- 7x7 Target Pattern Mini-Map -->
              <div>
                <div class="text-[11px] font-medium text-slate-400 mb-2 whitespace-nowrap">
                  Target Pattern
                </div>
                <div class="grid grid-cols-7 gap-0.5 p-1 rounded-lg border border-white/10 bg-slate-950/90">
                  @for (cell of patternCells; track cell.key) {
                    @let isPlayer = coords().x === cell.x && coords().z === cell.z;
                    @let isWoven = cell.targetId !== null && wovenSet().has(cell.targetId);
                    <div
                      class="w-3.5 h-3.5 rounded-[2px] flex items-center justify-center relative"
                      [class.bg-amber-900]="cell.isPeg"
                      [class.bg-[#f4efe6]]="cell.rule === 'ivory' && isWoven"
                      [class.bg-[#dc2626]]="cell.rule === 'crimson' && isWoven"
                      [class.bg-[#1e2430]]="cell.rule === 'charcoal' && isWoven"
                      [class.border]="cell.rule !== null || isPlayer"
                      [class.border-[#f4efe6]]="cell.rule === 'ivory' && !isWoven"
                      [class.border-[#dc2626]]="cell.rule === 'crimson' && !isWoven"
                      [class.border-sky-400/70]="cell.rule === 'charcoal' && !isWoven"
                      [class.border-amber-400]="isWoven"
                      [class.bg-slate-800/70]="!cell.isPeg && cell.rule === null"
                      [class.ring-2]="isPlayer"
                      [class.ring-amber-400]="isPlayer"
                      [title]="cellTitle(cell, isWoven)"
                    >
                      @if (isPlayer) {
                        <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                      } @else if (cell.rule !== null && !isWoven) {
                        <span
                          class="w-1.5 h-1.5 rounded-[1px]"
                          [class.bg-[#f4efe6]]="cell.rule === 'ivory'"
                          [class.bg-[#dc2626]]="cell.rule === 'crimson'"
                          [class.bg-slate-400]="cell.rule === 'charcoal'"
                        ></span>
                      }
                    </div>
                  }
                </div>
              </div>

              <!-- Compact Cross Net (N, W, Bottom, E, S) -->
              <div class="border-l border-white/10 pl-4">
                <div class="text-[11px] font-medium text-slate-400 mb-2 whitespace-nowrap">
                  Shuttle Faces
                </div>
                <div class="flex items-center gap-3">
                  <div class="grid grid-cols-3 gap-1 text-center font-mono text-[10px] font-semibold">
                    <div></div>
                    <div
                      class="w-6 h-6 flex items-center justify-center rounded border border-white/20"
                      [class.bg-[#f4efe6]]="orientation().north === 'ivory'"
                      [class.text-slate-950]="orientation().north === 'ivory'"
                      [class.bg-[#dc2626]]="orientation().north === 'crimson'"
                      [class.text-white]="orientation().north === 'crimson' || orientation().north === 'charcoal'"
                      [class.bg-[#1e2430]]="orientation().north === 'charcoal'"
                      title="North face"
                    >
                      {{ shortColor(orientation().north) }}
                    </div>
                    <div></div>

                    <div
                      class="w-6 h-6 flex items-center justify-center rounded border border-white/20"
                      [class.bg-[#f4efe6]]="orientation().west === 'ivory'"
                      [class.text-slate-950]="orientation().west === 'ivory'"
                      [class.bg-[#dc2626]]="orientation().west === 'crimson'"
                      [class.text-white]="orientation().west === 'crimson' || orientation().west === 'charcoal'"
                      [class.bg-[#1e2430]]="orientation().west === 'charcoal'"
                      title="West face"
                    >
                      {{ shortColor(orientation().west) }}
                    </div>
                    <div
                      class="w-6 h-6 flex items-center justify-center rounded border-2 border-amber-400"
                      [class.bg-[#f4efe6]]="orientation().bottom === 'ivory'"
                      [class.text-slate-950]="orientation().bottom === 'ivory'"
                      [class.bg-[#dc2626]]="orientation().bottom === 'crimson'"
                      [class.text-white]="orientation().bottom === 'crimson' || orientation().bottom === 'charcoal'"
                      [class.bg-[#1e2430]]="orientation().bottom === 'charcoal'"
                      title="Bottom face (active stamp)"
                    >
                      {{ shortColor(orientation().bottom) }}
                    </div>
                    <div
                      class="w-6 h-6 flex items-center justify-center rounded border border-white/20"
                      [class.bg-[#f4efe6]]="orientation().east === 'ivory'"
                      [class.text-slate-950]="orientation().east === 'ivory'"
                      [class.bg-[#dc2626]]="orientation().east === 'crimson'"
                      [class.text-white]="orientation().east === 'crimson' || orientation().east === 'charcoal'"
                      [class.bg-[#1e2430]]="orientation().east === 'charcoal'"
                      title="East face"
                    >
                      {{ shortColor(orientation().east) }}
                    </div>

                    <div></div>
                    <div
                      class="w-6 h-6 flex items-center justify-center rounded border border-white/20"
                      [class.bg-[#f4efe6]]="orientation().south === 'ivory'"
                      [class.text-slate-950]="orientation().south === 'ivory'"
                      [class.bg-[#dc2626]]="orientation().south === 'crimson'"
                      [class.text-white]="orientation().south === 'crimson' || orientation().south === 'charcoal'"
                      [class.bg-[#1e2430]]="orientation().south === 'charcoal'"
                      title="South face"
                    >
                      {{ shortColor(orientation().south) }}
                    </div>
                    <div></div>
                  </div>

                  <div class="flex flex-col gap-1 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-slate-400">Down</span>
                      <span class="font-mono font-semibold text-amber-300">
                        {{ formatColor(orientation().bottom) }}
                      </span>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-slate-400">Top</span>
                      <span class="font-mono text-slate-200">
                        {{ formatColor(orientation().top) }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        <!-- Victory Overlay -->
        @if (completed()) {
          <div class="pointer-events-auto self-center w-full max-w-md border border-emerald-400/45 bg-[#0d111a]/96 rounded-2xl p-6 text-center shadow-lg">
            <div class="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-emerald-500/15 text-emerald-400 mb-3">
              <mat-icon>verified</mat-icon>
            </div>
            <h2 class="font-display text-2xl font-bold text-slate-100">
              Weimar Loom Cleared
            </h2>
            <p class="mt-1.5 text-sm text-slate-300">
              All {{ totalTargets }} Bauhaus textile tiles woven into the target pattern in
              <span class="font-mono font-semibold text-emerald-300 tabular-nums">{{ moves() }}</span>
              moves.
            </p>

            <div class="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-left text-xs text-slate-200">
              <div class="font-semibold text-emerald-300 mb-1">Hub Reward Unlocked & Saved</div>
              <div>Weimar Textile Cube Skin (Ivory, Crimson & Charcoal)</div>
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
                <span>Return to Blueprint (Esc)</span>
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
              class="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-[#0d111a]/92 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <mat-icon class="text-sm leading-none">
                {{ gameState.isHudCollapsed() ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
              </mat-icon>
              <span>{{ gameState.isHudCollapsed() ? 'Show Controls (H)' : 'Hide Controls (H)' }}</span>
            </button>

            @if (!gameState.isHudCollapsed()) {
              <div
                class="flex flex-wrap items-center justify-center gap-3 border border-white/15 bg-[#0d111a]/92 px-4 py-2.5 rounded-xl shadow-md max-w-[95vw]"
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
                    <span>Blueprint (Esc)</span>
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
export class LevelFourteenView {
  protected readonly gameState = inject(GameState);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('levelFourteenHost');

  private readonly board = buildLevelFourteenBoard();
  protected readonly totalTargets = this.board.targets.length;
  protected readonly patternCells: MiniPatternCell[] = this.buildPatternCells();

  protected readonly coords = signal<{ x: number; z: number }>({
    x: this.board.spawn.x,
    z: this.board.spawn.z,
  });
  protected readonly moves = signal<number>(0);
  protected readonly orientation = signal<WeimarCubeOrientation>({
    ...INITIAL_WEIMAR_ORIENTATION,
  });
  protected readonly wovenIds = signal<string[]>([]);
  protected readonly wovenSet = computed<Set<string>>(() => new Set(this.wovenIds()));
  protected readonly wovenCount = computed<number>(() => this.wovenIds().length);
  protected readonly completed = signal<boolean>(false);
  protected readonly hintNotice = signal<string | null>(null);
  protected readonly activeDir = signal<CardinalDirection | null>(null);

  private engine: LevelFourteenEngine | null = null;
  private pressedDirs = new Set<CardinalDirection>();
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

      this.engine = new LevelFourteenEngine(hostEl, {
        onStateChange: (payload) => {
          this.coords.set({ x: payload.gridX, z: payload.gridZ });
          this.moves.set(payload.moves);
          this.orientation.set(payload.orientation);
          this.wovenIds.set(payload.wovenIds);
          this.completed.set(payload.completed);
          if (payload.completed) {
            this.gameState.markLevelFourteenCompleted();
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

  private buildPatternCells(): MiniPatternCell[] {
    const targetByPos = new Map<string, string>();
    for (const t of this.board.targets) {
      targetByPos.set(`${t.gridX},${t.gridZ}`, t.id);
    }

    const cells: MiniPatternCell[] = [];
    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const kind = this.board.tiles[z][x];
        const rule = this.board.ruleGrid[z][x];
        cells.push({
          key: `${x}-${z}`,
          x,
          z,
          isPeg: kind === 'peg',
          isSpawn: kind === 'spawn',
          rule,
          targetId: targetByPos.get(`${x},${z}`) ?? null,
        });
      }
    }
    return cells;
  }

  protected formatColor(color: WeimarThreadColor): string {
    return formatWeimarThreadLabel(color);
  }

  protected shortColor(color: WeimarThreadColor): string {
    if (color === 'ivory') return 'I';
    if (color === 'crimson') return 'R';
    return 'C';
  }

  protected cellTitle(cell: MiniPatternCell, isWoven: boolean): string {
    if (cell.isPeg) return 'Timber heddle peg';
    if (cell.rule) {
      return `${formatWeimarThreadLabel(cell.rule)} loom tile (${isWoven ? 'Woven' : 'Unwoven'})`;
    }
    return cell.isSpawn ? 'Shuttle dock' : 'Linen walkway';
  }

  protected step(dir: CardinalDirection): void {
    this.engine?.requestStep(dir);
  }

  protected resetCamera(): void {
    this.engine?.resetCameraView();
  }

  protected resetBoard(): void {
    this.engine?.resetBoard();
    this.showHint('Loom reset — shuttle cube docked with Ivory down');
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
