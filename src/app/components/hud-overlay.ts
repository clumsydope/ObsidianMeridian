import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { GameState } from '../services/game-state';
import { CardinalDirection, HubPlayerSkin, LevelPortalDefinition } from '../world/world-types';

interface SkinOption {
  id: HubPlayerSkin;
  label: string;
  unlockHint: string;
  icon: string;
}

@Component({
  selector: 'app-hud-overlay',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5">
      <!-- Top Row: Minimal Title & Live Grid Telemetry -->
      <header class="flex items-start justify-between gap-6">
        <div
          class="pointer-events-auto border border-white/10 bg-[#0d111a]/90 px-4 py-3 rounded-xl shadow-md"
        >
          <div class="flex items-baseline gap-3">
            <h1 class="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
              Obsidian Meridian
            </h1>
            <span
              class="text-xs font-medium whitespace-nowrap"
              [class.text-sky-300]="gameState.activeBiome() === 'bauhaus-blueprint'"
              [class.text-emerald-400]="gameState.activeBiome() === 'sunny-meadow'"
              [class.text-amber-400]="gameState.activeBiome() === 'twilight-basalt'"
            >
              {{
                gameState.activeBiome() === 'bauhaus-blueprint'
                  ? '75×75 Bauhaus Blueprint'
                  : gameState.activeBiome() === 'sunny-meadow'
                    ? '50×50 Sunny Meadow'
                    : '50×50 Twilight Plateau'
              }}
            </span>
          </div>

          <div
            class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums"
          >
            <span>X {{ formatCoord(gameState.playerCoords().x) }}</span>
            <span aria-hidden="true">·</span>
            <span>Z {{ formatCoord(gameState.playerCoords().z) }}</span>
            <span aria-hidden="true">·</span>
            <span>Steps {{ gameState.stepCount() }}</span>
            <span aria-hidden="true">·</span>
            <span>Cleared {{ gameState.completedLevels().length }}</span>
            @if (gameState.canClimbOneUnit()) {
              <span aria-hidden="true">·</span>
              <span class="text-emerald-400">Climb 1u Step</span>
            }
          </div>
        </div>

        @if (gameState.bumpNotice(); as notice) {
          <div
            class="pointer-events-none border border-amber-500/30 bg-[#0d111a]/92 px-3.5 py-2 rounded-lg text-xs text-amber-200 shadow-sm"
            role="status"
          >
            {{ notice }}
          </div>
        }
      </header>

      <!-- Tab Completed Levels Revisit Modal (Shows ONLY Completed Levels) -->
      @if (gameState.isCompletedMenuOpen()) {
        <div
          class="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#0d111a]/75 p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Completed Levels"
        >
          <div class="w-full max-w-lg border border-white/15 bg-[#0d111a]/96 rounded-2xl p-6 shadow-lg">
            <div class="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
              <div>
                <h2 class="font-display text-xl font-semibold text-slate-100">
                  Completed Levels
                </h2>
                <p class="mt-1 text-xs text-slate-400">
                  Select a cleared level to revisit immediately. Press Tab or Esc to close.
                </p>
              </div>

              <button
                type="button"
                (click)="gameState.closeCompletedMenu()"
                class="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-white/10 bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close completed levels"
              >
                <mat-icon class="text-base leading-none">close</mat-icon>
              </button>
            </div>

            <div class="mt-4 flex flex-col gap-2.5">
              @if (gameState.completedLevels().length === 0) {
                <div class="rounded-xl border border-dashed border-white/10 bg-slate-900/60 px-4 py-8 text-center">
                  <mat-icon class="text-slate-500 text-3xl mb-2">flag</mat-icon>
                  <p class="text-sm font-medium text-slate-200">No levels completed yet</p>
                  <p class="mt-1 text-xs text-slate-400">
                    Clear any Twilight Plateau, Sunny Meadow, or Bauhaus Blueprint level room to revisit it here.
                  </p>
                </div>
              } @else {
                @for (level of gameState.completedLevels(); track level.id) {
                  <button
                    type="button"
                    (click)="revisit(level)"
                    class="flex items-center justify-between gap-4 rounded-xl border border-emerald-500/30 bg-slate-900/80 px-4 py-3 text-left hover:border-amber-400/70 hover:bg-slate-800/80 transition-colors cursor-pointer"
                  >
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 text-[11px] font-mono text-emerald-400 tabular-nums">
                        <span>{{ formatPortalNumber(level.index) }}</span>
                        <span aria-hidden="true">·</span>
                        <span>{{ level.sector }}</span>
                        <span aria-hidden="true">·</span>
                        <span>Cleared</span>
                      </div>
                      <div class="mt-0.5 font-display text-base font-semibold text-slate-100 truncate">
                        {{ level.name }}
                      </div>
                    </div>

                    <span class="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0">
                      <mat-icon class="text-sm leading-none">replay</mat-icon>
                      <span>Revisit</span>
                    </span>
                  </button>
                }
              }
            </div>
          </div>
        </div>
      }

      <!-- Bottom Area: Contextual Portal Prompt + Skin Selector + Collapsible Bottom Dock -->
      <div class="flex flex-col items-center gap-3">
        @if (gameState.activePortal(); as portal) {
          <section
            aria-label="Portal Interaction"
            class="pointer-events-auto flex items-center justify-between gap-5 w-full max-w-xl border border-amber-500/40 bg-[#0d111a]/95 px-5 py-3.5 rounded-xl shadow-md"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2 text-xs text-amber-400 font-medium">
                @if (portal.kind === 'biome-transfer') {
                  <span>Biome Portal</span>
                } @else {
                  <span>{{ formatPortalNumber(portal.index) }}. {{ portal.sector }}</span>
                }
                <span aria-hidden="true">·</span>
                <span class="font-mono tabular-nums">({{ portal.gridX }}, {{ portal.gridZ }})</span>
              </div>
              <h2 class="font-display text-base font-semibold text-slate-100 truncate">
                {{ portal.name }}
              </h2>
            </div>

            <button
              type="button"
              (click)="gameState.enterActivePortal()"
              class="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <mat-icon class="text-base leading-none">login</mat-icon>
              <span>{{ portal.kind === 'biome-transfer' ? 'Travel (E)' : 'Enter Level (E)' }}</span>
            </button>
          </section>
        }

        @if (isSkinMenuOpen()) {
          <section
            aria-label="Change Player Skin"
            class="pointer-events-auto w-full max-w-md border border-white/15 bg-[#0d111a]/96 rounded-xl p-4 shadow-lg"
          >
            <div class="flex items-center justify-between pb-2.5 border-b border-white/10">
              <div>
                <h2 class="font-display text-sm font-semibold text-slate-100">
                  Change Cube Skin
                </h2>
                <p class="text-[11px] text-slate-400">
                  Select an unlocked skin for your hub cube
                </p>
              </div>
              <button
                type="button"
                (click)="closeSkinMenu()"
                class="inline-flex items-center justify-center h-7 w-7 rounded-md border border-white/10 bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close skin selector"
              >
                <mat-icon class="text-sm leading-none">close</mat-icon>
              </button>
            </div>

            <div class="mt-3 grid grid-cols-1 gap-2">
              @for (option of skinOptions; track option.id) {
                @let unlocked = gameState.isSkinUnlocked(option.id);
                @let equipped = gameState.equippedHubSkin() === option.id;
                <button
                  type="button"
                  [disabled]="!unlocked"
                  (click)="selectSkin(option.id)"
                  [class.border-amber-500]="equipped"
                  [class.bg-amber-500/12]="equipped"
                  [class.border-white/10]="!equipped"
                  [class.bg-slate-900/75]="!equipped"
                  class="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-amber-400/50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <div class="flex items-center gap-2.5 min-w-0">
                    <mat-icon
                      class="text-lg leading-none"
                      [class.text-amber-400]="equipped"
                      [class.text-slate-300]="!equipped && unlocked"
                      [class.text-slate-500]="!unlocked"
                    >
                      {{ unlocked ? option.icon : 'lock' }}
                    </mat-icon>
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-slate-100 truncate">
                        {{ option.label }}
                      </div>
                      <div class="text-[11px] text-slate-400 truncate">
                        {{ unlocked ? 'Unlocked' : option.unlockHint }}
                      </div>
                    </div>
                  </div>

                  <span
                    class="text-[11px] font-medium whitespace-nowrap"
                    [class.text-amber-300]="equipped"
                    [class.text-emerald-400]="!equipped && unlocked"
                    [class.text-slate-500]="!unlocked"
                  >
                    {{ equipped ? 'Equipped' : unlocked ? 'Equip' : 'Locked' }}
                  </span>
                </button>
              }
            </div>
          </section>
        }

        <!-- Collapsible Bottom Control Dock (Zoom buttons removed; mouse scroll zooms) -->
        <div class="pointer-events-auto flex flex-col items-center">
          <button
            type="button"
            (click)="gameState.toggleHudCollapsed()"
            class="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#0d111a]/90 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <mat-icon class="text-sm leading-none">
              {{ gameState.isHudCollapsed() ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
            </mat-icon>
            <span>{{ gameState.isHudCollapsed() ? 'Show Controls (H)' : 'Hide Controls (H)' }}</span>
          </button>

          @if (!gameState.isHudCollapsed()) {
            <div
              class="flex flex-wrap items-center justify-center gap-4 border border-white/10 bg-[#0d111a]/92 px-4 py-2.5 rounded-xl shadow-md max-w-[94vw]"
            >
              <!-- Compact WASD Movement Controls -->
              <div class="flex items-center gap-2 pr-3 border-r border-white/10">
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move West (A)"
                    (click)="step('west')"
                    [class.bg-amber-500]="gameState.activeDirection() === 'west'"
                    [class.text-slate-950]="gameState.activeDirection() === 'west'"
                    [class.bg-slate-800]="gameState.activeDirection() !== 'west'"
                    [class.text-slate-200]="gameState.activeDirection() !== 'west'"
                    class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    A
                  </button>
                  <div class="flex flex-col gap-1">
                    <button
                      type="button"
                      aria-label="Move North (W)"
                      (click)="step('north')"
                      [class.bg-amber-500]="gameState.activeDirection() === 'north'"
                      [class.text-slate-950]="gameState.activeDirection() === 'north'"
                      [class.bg-slate-800]="gameState.activeDirection() !== 'north'"
                      [class.text-slate-200]="gameState.activeDirection() !== 'north'"
                      class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      W
                    </button>
                    <button
                      type="button"
                      aria-label="Move South (S)"
                      (click)="step('south')"
                      [class.bg-amber-500]="gameState.activeDirection() === 'south'"
                      [class.text-slate-950]="gameState.activeDirection() === 'south'"
                      [class.bg-slate-800]="gameState.activeDirection() !== 'south'"
                      [class.text-slate-200]="gameState.activeDirection() !== 'south'"
                      class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      S
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="Move East (D)"
                    (click)="step('east')"
                    [class.bg-amber-500]="gameState.activeDirection() === 'east'"
                    [class.text-slate-950]="gameState.activeDirection() === 'east'"
                    [class.bg-slate-800]="gameState.activeDirection() !== 'east'"
                    [class.text-slate-200]="gameState.activeDirection() !== 'east'"
                    class="h-8 w-8 rounded-md border border-white/10 text-xs font-mono font-semibold hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    D
                  </button>
                </div>
                <span class="hidden sm:inline text-xs text-slate-400 whitespace-nowrap ml-1">
                  Roll Step
                </span>
              </div>

              <!-- Utility Actions -->
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="gameState.toggleCompletedMenu()"
                  [class.border-emerald-500/60]="gameState.isCompletedMenuOpen()"
                  [class.text-emerald-300]="gameState.isCompletedMenuOpen()"
                  [class.border-white/10]="!gameState.isCompletedMenuOpen()"
                  [class.text-slate-200]="!gameState.isCompletedMenuOpen()"
                  class="inline-flex items-center gap-1.5 rounded-lg border bg-slate-800/80 px-3 py-1.5 text-xs font-medium hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <mat-icon class="text-sm leading-none">task_alt</mat-icon>
                  <span>Completed (Tab)</span>
                </button>

                <button
                  type="button"
                  (click)="toggleSkinMenu()"
                  [class.border-amber-500/60]="isSkinMenuOpen() || gameState.equippedHubSkin() !== 'basalt'"
                  [class.text-amber-300]="isSkinMenuOpen() || gameState.equippedHubSkin() !== 'basalt'"
                  [class.border-white/10]="!isSkinMenuOpen() && gameState.equippedHubSkin() === 'basalt'"
                  [class.text-slate-200]="!isSkinMenuOpen() && gameState.equippedHubSkin() === 'basalt'"
                  class="inline-flex items-center gap-1.5 rounded-lg border bg-slate-800/80 px-3 py-1.5 text-xs font-medium hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <mat-icon class="text-sm leading-none">{{ currentSkinIcon() }}</mat-icon>
                  <span>Change Skin</span>
                </button>

                <button
                  type="button"
                  (click)="gameState.cycleBiome()"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <mat-icon class="text-sm leading-none">layers</mat-icon>
                  <span>Biome</span>
                </button>

                <button
                  type="button"
                  (click)="gameState.requestResetToPlaza()"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <mat-icon class="text-sm leading-none">my_location</mat-icon>
                  <span>Center</span>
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
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class HudOverlay {
  protected readonly gameState = inject(GameState);
  protected readonly isSkinMenuOpen = signal<boolean>(false);

  protected readonly skinOptions: readonly SkinOption[] = [
    {
      id: 'basalt',
      label: 'Basalt Cube',
      unlockHint: 'Default hub cube',
      icon: 'view_in_ar',
    },
    {
      id: 'mahjong-dice',
      label: '7-Ball Dice',
      unlockHint: 'Clear Level 01 · Roll the Dice',
      icon: 'casino',
    },
    {
      id: 'halloween-brain',
      label: 'Brain Cube',
      unlockHint: 'Clear Level 02 · Free the Mind',
      icon: 'psychology',
    },
    {
      id: 'twilight-zenith',
      label: 'Twilight Zenith',
      unlockHint: 'Clear Level 05 · Zenith Spire',
      icon: 'terrain',
    },
    {
      id: 'golden-honeycomb',
      label: 'Golden Honeycomb',
      unlockHint: 'Clear Level 06 · Lily Pond Sanctuary',
      icon: 'hexagon',
    },
    {
      id: 'butterfly',
      label: 'Butterfly Cube',
      unlockHint: 'Clear Level 08 · Butterfly Conservatory',
      icon: 'flutter_dash',
    },
    {
      id: 'weimar-textile',
      label: 'Weimar Textile',
      unlockHint: 'Clear Level 14 · Weimar Loom',
      icon: 'grid_view',
    },
  ];

  protected formatCoord(value: number): string {
    return value.toString().padStart(2, '0');
  }

  protected formatPortalNumber(index: number): string {
    return index.toString().padStart(2, '0');
  }

  protected step(dir: CardinalDirection): void {
    this.gameState.requestStep(dir);
  }

  protected revisit(level: LevelPortalDefinition): void {
    this.gameState.revisitCompletedLevel(level);
  }

  protected toggleSkinMenu(): void {
    this.isSkinMenuOpen.update((open) => !open);
  }

  protected closeSkinMenu(): void {
    this.isSkinMenuOpen.set(false);
  }

  protected selectSkin(skin: HubPlayerSkin): void {
    if (!this.gameState.isSkinUnlocked(skin)) return;
    this.gameState.setHubSkin(skin);
    this.isSkinMenuOpen.set(false);
  }

  protected currentSkinIcon(): string {
    const skin = this.gameState.equippedHubSkin();
    if (skin === 'mahjong-dice') return 'casino';
    if (skin === 'halloween-brain') return 'psychology';
    if (skin === 'twilight-zenith') return 'terrain';
    if (skin === 'golden-honeycomb') return 'hexagon';
    if (skin === 'butterfly') return 'flutter_dash';
    if (skin === 'weimar-textile') return 'grid_view';
    return 'style';
  }
}
