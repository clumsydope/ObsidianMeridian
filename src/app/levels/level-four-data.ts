import { FloatingCageBoardData } from './rapier-cage-physics';

export const LEVEL_FOUR_BOARD: FloatingCageBoardData = {
  dimensions: { x: 5, y: 4, z: 5 },
  exitY: 1,
  exitZ: 2,
  winTargetX: 3,
  blocks: [
    {
      id: 'target',
      label: 'Halloween Brain',
      axis: 'x',
      x: 0,
      y: 1,
      z: 2,
      isTarget: true,
    },
    { id: 'lift-a', label: 'Jade Lift A', axis: 'y', x: 2, y: 0, z: 2 },
    { id: 'beam', label: 'Bronze Beam', axis: 'x', x: 1, y: 2, z: 2 },
    { id: 'rail', label: 'Sky Rail', axis: 'z', x: 0, y: 2, z: 1 },
    { id: 'lift-b', label: 'Jade Lift B', axis: 'y', x: 4, y: 0, z: 2 },
  ],
};
