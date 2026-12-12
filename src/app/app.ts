import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HubViewport } from './components/hub-viewport';
import { HudOverlay } from './components/hud-overlay';
import { LevelEightView } from './components/level-eight-view';
import { LevelFiveView } from './components/level-five-view';
import { LevelFourView } from './components/level-four-view';
import { LevelFourteenView } from './components/level-fourteen-view';
import { LevelNineView } from './components/level-nine-view';
import { LevelOneView } from './components/level-one-view';
import { LevelSevenView } from './components/level-seven-view';
import { LevelSixView } from './components/level-six-view';
import { LevelStubView } from './components/level-stub-view';
import { LevelTenView } from './components/level-ten-view';
import { LevelThreeView } from './components/level-three-view';
import { LevelTwoView } from './components/level-two-view';
import { GameState } from './services/game-state';

@Component({
  selector: 'app-root',
  imports: [
    HubViewport,
    HudOverlay,
    LevelOneView,
    LevelTwoView,
    LevelThreeView,
    LevelFourView,
    LevelFiveView,
    LevelSixView,
    LevelSevenView,
    LevelEightView,
    LevelNineView,
    LevelTenView,
    LevelFourteenView,
    LevelStubView,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly gameState = inject(GameState);
}
