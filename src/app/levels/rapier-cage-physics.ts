import type * as RapierType from '@dimforge/rapier3d-compat';

export type BlockAxis3D = 'x' | 'y' | 'z';

export interface RapierCageDimensions {
  x: number;
  y: number;
  z: number;
}

export interface FloatingCageBoardData {
  dimensions: RapierCageDimensions;
  exitY: number;
  exitZ: number;
  winTargetX: number;
  blocks: readonly FloatingBlockSpec[];
}

export interface FloatingBlockSpec {
  id: string;
  label: string;
  axis: BlockAxis3D;
  x: number;
  y: number;
  z: number;
  isTarget?: boolean;
}

export interface RapierBlockState {
  spec: FloatingBlockSpec;
  index: number;
  body: RapierType.RigidBody;
  collider: RapierType.Collider;
  initialPos: number;
  fixedA: number;
  fixedB: number;
}

export interface RapierSlideBounds {
  minGridPos: number;
  maxGridPos: number;
  minWorldPos: number;
  maxWorldPos: number;
}

export interface RapierMoveResult {
  moved: boolean;
  hitObstacle: boolean;
  worldTranslation: { x: number; y: number; z: number };
  floatGridPos: number;
}

const DEFAULT_CAGE_DIMENSIONS: RapierCageDimensions = { x: 6, y: 6, z: 6 };
const LONG_HALF_EXTENT = 0.97;
const SHORT_HALF_EXTENT = 0.455;
const CONTROLLER_OFFSET = 0.01;
const FLOOR_SNAP_MARGIN = 0.06;

let cachedRapierPromise: Promise<typeof RapierType> | null = null;

async function loadRapier(): Promise<typeof RapierType> {
  if (!cachedRapierPromise) {
    cachedRapierPromise = (async () => {
      const mod = await import('@dimforge/rapier3d-compat');
      const rapier = (mod.default ?? mod) as typeof RapierType;
      await rapier.init();
      return rapier;
    })();
  }
  return cachedRapierPromise;
}

export function gridBlockCenterToWorld(
  axis: BlockAxis3D,
  floatGridPos: number,
  fixedA: number,
  fixedB: number,
  dimensions: RapierCageDimensions = DEFAULT_CAGE_DIMENSIONS,
): { x: number; y: number; z: number } {
  if (axis === 'x') {
    // fixedA = y, fixedB = z
    return {
      x: floatGridPos + 0.5 - (dimensions.x - 1) / 2,
      y: fixedA + 0.5,
      z: fixedB - (dimensions.z - 1) / 2,
    };
  }
  if (axis === 'y') {
    // fixedA = x, fixedB = z
    return {
      x: fixedA - (dimensions.x - 1) / 2,
      y: floatGridPos + 1.0,
      z: fixedB - (dimensions.z - 1) / 2,
    };
  }
  // axis === 'z': fixedA = x, fixedB = y
  return {
    x: fixedA - (dimensions.x - 1) / 2,
    y: fixedB + 0.5,
    z: floatGridPos + 0.5 - (dimensions.z - 1) / 2,
  };
}

export function worldCenterToGridPos(
  axis: BlockAxis3D,
  worldPos: { x: number; y: number; z: number },
  dimensions: RapierCageDimensions = DEFAULT_CAGE_DIMENSIONS,
): number {
  if (axis === 'x') return worldPos.x + (dimensions.x - 1) / 2 - 0.5;
  if (axis === 'y') return worldPos.y - 1.0;
  return worldPos.z + (dimensions.z - 1) / 2 - 0.5;
}

export function getBlockInitialAndFixed(spec: FloatingBlockSpec): {
  initialPos: number;
  fixedA: number;
  fixedB: number;
} {
  if (spec.axis === 'x') {
    return { initialPos: spec.x, fixedA: spec.y, fixedB: spec.z };
  }
  if (spec.axis === 'y') {
    return { initialPos: spec.y, fixedA: spec.x, fixedB: spec.z };
  }
  return { initialPos: spec.z, fixedA: spec.x, fixedB: spec.y };
}

/**
 * Isolated Rapier3D physics & collision world for an axis-aligned floating-block cage.
 * Owns fixed cage boundary walls (with a physical East escape doorway),
 * axis-constrained 2x1 rigid bodies, and swept KinematicCharacterController resolution.
 */
export class RapierCagePhysics {
  private readonly RAPIER: typeof RapierType;
  private readonly world: RapierType.World;
  private readonly controller: RapierType.KinematicCharacterController;
  private readonly blocks: RapierBlockState[] = [];
  private readonly dimensions: RapierCageDimensions;
  private doorwayPlugCollider: RapierType.Collider | null = null;
  private disposed = false;

  private constructor(
    rapier: typeof RapierType,
    specs: readonly FloatingBlockSpec[],
    exitY: number,
    exitZ: number,
    dimensions: RapierCageDimensions,
  ) {
    this.RAPIER = rapier;
    this.dimensions = dimensions;
    this.world = new rapier.World({ x: 0, y: 0, z: 0 });
    this.controller = this.world.createCharacterController(CONTROLLER_OFFSET);
    this.controller.setSlideEnabled(false);

    this.buildCageBoundaryColliders(exitY, exitZ);
    this.buildBlockBodies(specs);
    this.world.step();
  }

  static async create(
    specs: readonly FloatingBlockSpec[],
    exitY: number,
    exitZ: number,
    dimensions: RapierCageDimensions = DEFAULT_CAGE_DIMENSIONS,
  ): Promise<RapierCagePhysics> {
    const rapier = await loadRapier();
    return new RapierCagePhysics(rapier, specs, exitY, exitZ, dimensions);
  }

  private addFixedBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
  ): RapierType.Collider {
    const bodyDesc = this.RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = this.RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0).setRestitution(0);
    return this.world.createCollider(colliderDesc, body);
  }

  private buildCageBoundaryColliders(exitY: number, exitZ: number): void {
    const halfX = this.dimensions.x / 2;
    const halfZ = this.dimensions.z / 2;
    const halfY = this.dimensions.y / 2;
    const centerY = halfY;
    const wallHalfHeight = halfY + 0.2;

    this.addFixedBox(0, -0.25, 0, halfX + 0.5, 0.25, halfZ + 0.5);
    this.addFixedBox(0, this.dimensions.y + 0.25, 0, halfX + 0.5, 0.25, halfZ + 0.5);

    this.addFixedBox(-halfX - 0.25, centerY, 0, 0.25, wallHalfHeight, halfZ + 0.5);
    this.addFixedBox(0, centerY, -halfZ - 0.25, halfX + 0.5, wallHalfHeight, 0.25);
    this.addFixedBox(0, centerY, halfZ + 0.25, halfX + 0.5, wallHalfHeight, 0.25);

    const doorMinY = exitY;
    const doorMaxY = exitY + 1;
    const doorMinZ = exitZ - this.dimensions.z / 2;
    const doorMaxZ = doorMinZ + 1;
    const eastWallX = halfX + 0.25;
    const outerMinZ = -halfZ - 0.2;
    const outerMaxZ = halfZ + 0.2;

    const northLen = doorMinZ - outerMinZ;
    if (northLen > 0.01) {
      this.addFixedBox(eastWallX, centerY, outerMinZ + northLen / 2, 0.25, wallHalfHeight, northLen / 2);
    }

    const southLen = outerMaxZ - doorMaxZ;
    if (southLen > 0.01) {
      this.addFixedBox(eastWallX, centerY, doorMaxZ + southLen / 2, 0.25, wallHalfHeight, southLen / 2);
    }

    const lowerHeight = doorMinY - -0.2;
    const doorCenterZ = (doorMinZ + doorMaxZ) / 2;
    if (lowerHeight > 0.01) {
      this.addFixedBox(eastWallX, -0.2 + lowerHeight / 2, doorCenterZ, 0.25, lowerHeight / 2, 0.5);
    }

    const upperHeight = this.dimensions.y + 0.2 - doorMaxY;
    if (upperHeight > 0.01) {
      this.addFixedBox(eastWallX, doorMaxY + upperHeight / 2, doorCenterZ, 0.25, upperHeight / 2, 0.5);
    }

    this.doorwayPlugCollider = this.addFixedBox(
      eastWallX,
      (doorMinY + doorMaxY) / 2,
      doorCenterZ,
      0.25,
      0.5,
      0.5,
    );
  }

  private buildBlockBodies(specs: readonly FloatingBlockSpec[]): void {
    specs.forEach((spec, index) => {
      const { initialPos, fixedA, fixedB } = getBlockInitialAndFixed(spec);
      const worldPos = gridBlockCenterToWorld(
        spec.axis,
        initialPos,
        fixedA,
        fixedB,
        this.dimensions,
      );

      const bodyDesc = this.RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(worldPos.x, worldPos.y, worldPos.z)
        .enabledTranslations(spec.axis === 'x', spec.axis === 'y', spec.axis === 'z')
        .lockRotations();

      const body = this.world.createRigidBody(bodyDesc);

      const hx = spec.axis === 'x' ? LONG_HALF_EXTENT : SHORT_HALF_EXTENT;
      const hy = spec.axis === 'y' ? LONG_HALF_EXTENT : SHORT_HALF_EXTENT;
      const hz = spec.axis === 'z' ? LONG_HALF_EXTENT : SHORT_HALF_EXTENT;

      const colliderDesc = this.RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setFriction(0)
        .setRestitution(0);
      const collider = this.world.createCollider(colliderDesc, body);

      this.blocks.push({
        spec,
        index,
        body,
        collider,
        initialPos,
        fixedA,
        fixedB,
      });
    });
  }

  setEscapeDoorwayOpen(open: boolean): void {
    if (this.disposed || !this.doorwayPlugCollider) return;
    this.doorwayPlugCollider.setEnabled(!open);
  }

  getBlockWorldTranslation(blockIndex: number): { x: number; y: number; z: number } {
    const t = this.blocks[blockIndex].body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  /**
   * Computes exact legal grid and world slide limits along the block's constrained axis
   * using Rapier's swept KinematicCharacterController collision queries.
   */
  computeSlideBounds(blockIndex: number): RapierSlideBounds {
    const entry = this.blocks[blockIndex];
    const axis = entry.spec.axis;
    const currentTranslation = entry.body.translation();
    const currentGridPos = worldCenterToGridPos(axis, currentTranslation, this.dimensions);
    const maxGridPos = this.maxGridPosition(axis);
    const slideDistance = Math.max(this.dimensions.x, this.dimensions.y, this.dimensions.z) + 1;

    const negVec =
      axis === 'x'
        ? { x: -slideDistance, y: 0, z: 0 }
        : axis === 'y'
          ? { x: 0, y: -slideDistance, z: 0 }
          : { x: 0, y: 0, z: -slideDistance };

    this.controller.computeColliderMovement(entry.collider, negVec);
    const negMove = this.controller.computedMovement();
    const negDist =
      axis === 'x' ? -negMove.x : axis === 'y' ? -negMove.y : -negMove.z;

    const posVec =
      axis === 'x'
        ? { x: slideDistance, y: 0, z: 0 }
        : axis === 'y'
          ? { x: 0, y: slideDistance, z: 0 }
          : { x: 0, y: 0, z: slideDistance };

    this.controller.computeColliderMovement(entry.collider, posVec);
    const posMove = this.controller.computedMovement();
    const posDist =
      axis === 'x' ? posMove.x : axis === 'y' ? posMove.y : posMove.z;

    const currentScalarWorld =
      axis === 'x'
        ? currentTranslation.x
        : axis === 'y'
          ? currentTranslation.y
          : currentTranslation.z;

    const minWorldPos = currentScalarWorld - Math.max(0, negDist);
    const maxWorldPos = currentScalarWorld + Math.max(0, posDist);

    const snappedCurrent = Math.round(currentGridPos);
    const minSteps = Math.floor(Math.max(0, negDist) + FLOOR_SNAP_MARGIN);
    const maxSteps = Math.floor(Math.max(0, posDist) + FLOOR_SNAP_MARGIN);

    return {
      minGridPos: Math.max(0, snappedCurrent - minSteps),
      maxGridPos: Math.min(maxGridPos, snappedCurrent + maxSteps),
      minWorldPos,
      maxWorldPos,
    };
  }

  /**
   * Resolves a continuous translation delta along the block's locked axis via Rapier
   * and updates the kinematic rigid body position if movement is collision-free.
   */
  moveBlockByDelta(blockIndex: number, signedAxisDelta: number): RapierMoveResult {
    const entry = this.blocks[blockIndex];
    const axis = entry.spec.axis;
    const current = entry.body.translation();

    const desired =
      axis === 'x'
        ? { x: signedAxisDelta, y: 0, z: 0 }
        : axis === 'y'
          ? { x: 0, y: signedAxisDelta, z: 0 }
          : { x: 0, y: 0, z: signedAxisDelta };

    this.controller.computeColliderMovement(entry.collider, desired);
    const resolved = this.controller.computedMovement();
    const hitObstacle = this.controller.numComputedCollisions() > 0;

    const nextWorld = {
      x: axis === 'x' ? current.x + resolved.x : current.x,
      y: axis === 'y' ? current.y + resolved.y : current.y,
      z: axis === 'z' ? current.z + resolved.z : current.z,
    };

    const actualDelta =
      axis === 'x' ? resolved.x : axis === 'y' ? resolved.y : resolved.z;

    if (Math.abs(actualDelta) > 0.0001) {
      entry.body.setNextKinematicTranslation(nextWorld);
      this.world.step();
    }

    const updated = entry.body.translation();
    return {
      moved: Math.abs(actualDelta) > 0.0005,
      hitObstacle,
      worldTranslation: { x: updated.x, y: updated.y, z: updated.z },
      floatGridPos: worldCenterToGridPos(axis, updated, this.dimensions),
    };
  }

  /**
   * Moves a block directly to a snapped grid slot or world coordinate along its axis.
   */
  setBlockGridPosition(blockIndex: number, gridPos: number): { x: number; y: number; z: number } {
    const entry = this.blocks[blockIndex];
    const worldPos = gridBlockCenterToWorld(
      entry.spec.axis,
      gridPos,
      entry.fixedA,
      entry.fixedB,
      this.dimensions,
    );
    entry.body.setNextKinematicTranslation(worldPos);
    this.world.step();
    return worldPos;
  }

  resetAllBlocks(): void {
    this.setEscapeDoorwayOpen(false);
    for (const entry of this.blocks) {
      const worldPos = gridBlockCenterToWorld(
        entry.spec.axis,
        entry.initialPos,
        entry.fixedA,
        entry.fixedB,
        this.dimensions,
      );
      entry.body.setNextKinematicTranslation(worldPos);
    }
    this.world.step();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.world.free();
  }

  private maxGridPosition(axis: BlockAxis3D): number {
    const dimension = axis === 'x' ? this.dimensions.x : axis === 'y' ? this.dimensions.y : this.dimensions.z;
    return dimension - 2;
  }
}
