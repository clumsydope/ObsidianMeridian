import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HubViewport } from './components/hub-viewport';
import { HudOverlay } from './components/hud-overlay';
import { LevelOneView } from './components/level-one-view';
import { LevelSixView } from './components/level-six-view';
import { LevelStubView } from './components/level-stub-view';
import { LevelTwoView } from './components/level-two-view';
import { GameState } from './services/game-state';

@Component({
  selector: 'app-root',
  imports: [HubViewport, HudOverlay, LevelOneView, LevelTwoView, LevelSixView, LevelStubView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly gameState = inject(GameState);
}
