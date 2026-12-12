import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { GameState } from '../services/game-state';
import { LevelPortalDefinition } from '../world/world-types';

@Component({
  selector: 'app-level-stub-view',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (gameState.enteredPortal(); as portal) {
      <div
        class="fixed inset-0 z-30 flex items-center justify-center bg-[#0d111a]/96 p-6"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="portal.name"
      >
        <div class="w-full max-w-3xl border border-white/10 bg-[#131924] rounded-2xl p-8 shadow-lg">
          <!-- Header & Return Action -->
          <div class="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-white/10">
            <div>
              <div class="flex items-center gap-2 text-xs text-amber-400 font-medium">
                <span>Level Room {{ formatRoomNumber(portal.index) }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ portal.sector }}</span>
                <span aria-hidden="true">·</span>
                <span class="font-mono tabular-nums">Grid ({{ portal.gridX }}, {{ portal.gridZ }})</span>
              </div>
              <h1 class="mt-2 font-display text-3xl font-bold tracking-tight text-slate-100">
                {{ portal.name }}
              </h1>
              <p class="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
                {{ portal.summary }}
              </p>
            </div>

            <button
              type="button"
              (click)="gameState.returnToHub()"
              class="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <mat-icon class="text-base leading-none">arrow_back</mat-icon>
              <span>Return to Biome (Esc)</span>
            </button>
          </div>

          <!-- Placeholder Scene Viewport Frame -->
          <div
            class="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/30 bg-[#0d111a] px-6 py-12 text-center"
          >
            <mat-icon class="text-amber-400 text-4xl mb-3">deployed_code</mat-icon>
            <h2 class="font-display text-lg font-semibold text-slate-100">
              Level Room Ready
            </h2>
            <p class="mt-2 max-w-md text-sm text-slate-400">
              This level room is wired into the biome portal network. Puzzle mechanics for
              <span class="text-slate-200 font-medium">{{ portal.name }}</span> can be mounted here next.
            </p>
          </div>

          <!-- Biome Level Room Directory -->
          <div class="mt-6">
            <div class="text-xs font-medium text-slate-400 mb-3">
              {{
                gameState.activeBiome() === 'bauhaus-blueprint'
                  ? 'Bauhaus Blueprint Level Rooms (5)'
                  : gameState.activeBiome() === 'sunny-meadow'
                    ? 'Sunny Meadow Level Rooms (5)'
                    : 'Twilight Plateau Level Rooms (5)'
              }}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              @for (item of biomeLevelPortals(); track item.id) {
                <button
                  type="button"
                  (click)="selectPortal(item)"
                  [class.border-amber-500]="item.id === portal.id"
                  [class.bg-amber-500/10]="item.id === portal.id"
                  [class.border-white/10]="item.id !== portal.id"
                  [class.bg-[#0d111a]]="item.id !== portal.id"
                  class="flex flex-col items-start rounded-lg border px-3 py-2.5 text-left hover:border-amber-400/50 transition-colors cursor-pointer"
                >
                  <span class="text-[11px] font-mono tabular-nums text-amber-400">
                    {{ formatRoomNumber(item.index) }} · ({{ item.gridX }}, {{ item.gridZ }})
                  </span>
                  <span class="mt-1 text-xs font-semibold text-slate-100 truncate w-full">
                    {{ item.name }}
                  </span>
                  <span class="mt-0.5 text-[11px] text-slate-400">
                    {{ statusLabel(item) }}
                  </span>
                </button>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class LevelStubView {
  protected readonly gameState = inject(GameState);

  protected readonly biomeLevelPortals = computed<LevelPortalDefinition[]>(() =>
    this.gameState.portals().filter((p) => p.kind === 'level'),
  );

  protected formatRoomNumber(index: number): string {
    return index.toString().padStart(2, '0');
  }

  protected selectPortal(portal: LevelPortalDefinition): void {
    this.gameState.enterPortalStub(portal);
  }

  protected statusLabel(portal: LevelPortalDefinition): string {
    if (portal.id === 'level-01') {
      return this.gameState.levelOneCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-02') {
      return this.gameState.levelTwoCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-03') {
      return this.gameState.levelThreeCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-04') {
      return this.gameState.levelFourCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-05') {
      return this.gameState.levelFiveCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-06') {
      return this.gameState.levelSixCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-07') {
      return this.gameState.levelSevenCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-08') {
      return this.gameState.levelEightCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-09') {
      return this.gameState.levelNineCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-10') {
      return this.gameState.levelTenCompleted() ? 'Cleared' : 'Playable';
    }
    if (portal.id === 'level-14') {
      return this.gameState.levelFourteenCompleted() ? 'Cleared' : 'Playable';
    }
    return this.gameState.discoveredPortalIds().has(portal.id) ? 'Visited' : 'Empty Room';
  }
}
