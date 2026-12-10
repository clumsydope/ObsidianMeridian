import {
  gridBlockCenterToWorld,
  RapierCageDimensions,
  worldCenterToGridPos,
} from './rapier-cage-physics';

describe('Rapier cage grid coordinates', () => {
  const levelFourDimensions: RapierCageDimensions = { x: 5, y: 4, z: 5 };

  it('maps blocks within a rectangular cage and converts their positions back to grid units', () => {
    const worldPosition = gridBlockCenterToWorld('x', 3, 1, 2, levelFourDimensions);

    expect(worldPosition).toEqual({ x: 1.5, y: 1.5, z: 0 });
    expect(worldCenterToGridPos('x', worldPosition, levelFourDimensions)).toBe(3);
  });

  it('preserves the existing six-unit cage coordinate defaults', () => {
    expect(gridBlockCenterToWorld('y', 2, 4, 1)).toEqual({ x: 1.5, y: 3, z: -1.5 });
    expect(worldCenterToGridPos('y', { x: 0, y: 3, z: 0 })).toBe(2);
  });
});
