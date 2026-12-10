import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameState } from './game-state';

describe('GameState save state', () => {
  const savedValues = new Map<string, string>();

  function configureGameState(): void {
    TestBed.configureTestingModule({
      providers: [GameState, { provide: PLATFORM_ID, useValue: 'browser' }],
    });
  }

  beforeEach(() => {
    savedValues.clear();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => savedValues.get(key) ?? null,
        setItem: (key: string, value: string) => savedValues.set(key, value),
      },
    });
    configureGameState();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('saves progress on level clear and restores it on initialization', () => {
    const gameState = TestBed.inject(GameState);
    gameState.updatePlayerPosition(24, 25, true);
    gameState.markLevelOneCompleted();

    const serialized = savedValues.get('obsidian-meridian-save-v1');
    expect(serialized).toBeDefined();
    const save = JSON.parse(serialized!);
    expect(save.completedLevelIds).toContain('level-01');
    expect(save.playerCoords).toEqual({ x: 24, z: 25 });
    expect(save.stepCount).toBe(1);

    TestBed.resetTestingModule();
    configureGameState();
    const restoredGameState = TestBed.inject(GameState);
    expect(restoredGameState.levelOneCompleted()).toBe(true);
    expect(restoredGameState.playerCoords()).toEqual({ x: 24, z: 25 });
    expect(restoredGameState.stepCount()).toBe(1);
  });

  it('persists Level Four completion in the completed-level list', () => {
    TestBed.inject(GameState).markLevelFourCompleted();

    const serialized = savedValues.get('obsidian-meridian-save-v1');
    expect(serialized).toBeDefined();
    expect(JSON.parse(serialized!).completedLevelIds).toContain('level-04');

    TestBed.resetTestingModule();
    configureGameState();
    const restoredGameState = TestBed.inject(GameState);
    expect(restoredGameState.levelFourCompleted()).toBe(true);
    expect(restoredGameState.completedLevels().map((level) => level.id)).toContain('level-04');
  });
});
