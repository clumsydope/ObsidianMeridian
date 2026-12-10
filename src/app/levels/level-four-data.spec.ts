import { getBlockInitialAndFixed, RapierCagePhysics } from './rapier-cage-physics';
import { LEVEL_FOUR_BOARD } from './level-four-data';

describe('Level Four board', () => {
  it('can free the brain through the East gate using Rapier collision bounds', async () => {
    const physics = await RapierCagePhysics.create(
      LEVEL_FOUR_BOARD.blocks,
      LEVEL_FOUR_BOARD.exitY,
      LEVEL_FOUR_BOARD.exitZ,
      LEVEL_FOUR_BOARD.dimensions,
    );
    const positions = LEVEL_FOUR_BOARD.blocks.map((block) =>
      getBlockInitialAndFixed(block).initialPos,
    );

    const slide = (blockIndex: number, destination: number): void => {
      const direction = Math.sign(destination - positions[blockIndex]);
      while (positions[blockIndex] !== destination) {
        const nextPosition = positions[blockIndex] + direction;
        const bounds = physics.computeSlideBounds(blockIndex);
        expect(nextPosition).toBeGreaterThanOrEqual(bounds.minGridPos);
        expect(nextPosition).toBeLessThanOrEqual(bounds.maxGridPos);
        physics.setBlockGridPosition(blockIndex, nextPosition);
        positions[blockIndex] = nextPosition;
      }
    };

    try {
      slide(4, 2);
      slide(3, 0);
      slide(2, 0);
      slide(1, 2);
      slide(0, LEVEL_FOUR_BOARD.winTargetX);
      expect(positions[0]).toBe(LEVEL_FOUR_BOARD.winTargetX);
    } finally {
      physics.dispose();
    }
  });
});
