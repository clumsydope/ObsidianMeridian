import type * as RapierType from '@dimforge/rapier3d-compat';

export type BlockAxis3D = 'x' | 'y' | 'z';

export type BlockLength3D = 2 | 3;

export interface FloatingBlockSpec {
  id: string;
  label: string;
  axis: BlockAxis3D;
  x: number;
  y: number;
  z: number;
  length?: BlockLength3D;
  isTarget?: boolean;
}

export interface RapierBlockState {
  spec: FloatingBlockSpec;
  length: BlockLength3D;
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

const CAGE_GRID_SIZE = 6;
const HALF_OFFSET = (CAGE_GRID_SIZE - 1) / 2; // 2.5
const HALF_EXTENT_EDGE_MARGIN = 0.03;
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
  length: BlockLength3D = 2,
): { x: number; y: number; z: number } {
  const halfLen = length / 2;
  if (axis === 'x') {
    // fixedA = y, fixedB = z
    return {
      x: floatGridPos + halfLen - CAGE_GRID_SIZE / 2,
      y: fixedA + 0.5,
      z: fixedB - HALF_OFFSET,
    };
  }
  if (axis === 'y') {
    // fixedA = x, fixedB = z
    return {
      x: fixedA - HALF_OFFSET,
      y: floatGridPos + halfLen,
      z: fixedB - HALF_OFFSET,
    };
  }
  // axis === 'z': fixedA = x, fixedB = y
  return {
    x: fixedA - HALF_OFFSET,
    y: fixedB + 0.5,
    z: floatGridPos + halfLen - CAGE_GRID_SIZE / 2,
  };
}

export function worldCenterToGridPos(
  axis: BlockAxis3D,
  worldPos: { x: number; y: number; z: number },
  length: BlockLength3D = 2,
): number {
  const halfLen = length / 2;
  if (axis === 'x') return worldPos.x + CAGE_GRID_SIZE / 2 - halfLen;
  if (axis === 'y') return worldPos.y - halfLen;
  return worldPos.z + CAGE_GRID_SIZE / 2 - halfLen;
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
 * Isolated Rapier3D physics & collision world for the 6x6x6 floating cube cage.
 * Owns fixed cage boundary walls (with physical East escape doorway at y=2, z=2),
 * axis-constrained 2x1 rigid bodies, and swept KinematicCharacterController resolution.
 */
export class RapierCagePhysics {
  private readonly RAPIER: typeof RapierType;
  private readonly world: RapierType.World;
  private readonly controller: RapierType.KinematicCharacterController;
  private readonly blocks: RapierBlockState[] = [];
  private doorwayPlugCollider: RapierType.Collider | null = null;
  private disposed = false;

  private constructor(
    rapier: typeof RapierType,
    specs: readonly FloatingBlockSpec[],
    exitY: number,
    exitZ: number,
  ) {
    this.RAPIER = rapier;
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
  ): Promise<RapierCagePhysics> {
    const rapier = await loadRapier();
    return new RapierCagePhysics(rapier, specs, exitY, exitZ);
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
    // Inner chamber spans X: [-3.0, +3.0], Y: [0.0, +6.0], Z: [-3.0, +3.0]
    // Floor (top at Y = 0.0) & Ceiling (bottom at Y = 6.0)
    this.addFixedBox(0, -0.25, 0, 3.5, 0.25, 3.5);
    this.addFixedBox(0, 6.25, 0, 3.5, 0.25, 3.5);

    // West wall (inner face at X = -3.0)
    this.addFixedBox(-3.25, 3.0, 0, 0.25, 3.2, 3.5);

    // North wall (inner face at Z = -3.0) & South wall (inner face at Z = +3.0)
    this.addFixedBox(0, 3.0, -3.25, 3.5, 3.2, 0.25);
    this.addFixedBox(0, 3.0, 3.25, 3.5, 3.2, 0.25);

    // East wall (inner face at X = +3.0), carved around the exit doorway [exitY..exitY+1, exitZ..exitZ+1]
    const doorMinY = exitY;
    const doorMaxY = exitY + 1;
    const doorMinZ = exitZ - 3.0;
    const doorMaxZ = exitZ - 2.0;

    // North wing of East wall: Z in [-3.2, doorMinZ]
    const northLen = doorMinZ - -3.2;
    if (northLen > 0.01) {
      this.addFixedBox(3.25, 3.0, -3.2 + northLen / 2, 0.25, 3.2, northLen / 2);
    }

    // South wing of East wall: Z in [doorMaxZ, 3.2]
    const southLen = 3.2 - doorMaxZ;
    if (southLen > 0.01) {
      this.addFixedBox(3.25, 3.0, doorMaxZ + southLen / 2, 0.25, 3.2, southLen / 2);
    }

    // Lower East wall panel beneath doorway: Y in [-0.2, doorMinY]
    const lowerHeight = doorMinY - -0.2;
    const doorCenterZ = (doorMinZ + doorMaxZ) / 2;
    if (lowerHeight > 0.01) {
      this.addFixedBox(3.25, -0.2 + lowerHeight / 2, doorCenterZ, 0.25, lowerHeight / 2, 0.5);
    }

    // Upper East wall panel above doorway: Y in [doorMaxY, 6.2]
    const upperHeight = 6.2 - doorMaxY;
    if (upperHeight > 0.01) {
      this.addFixedBox(3.25, doorMaxY + upperHeight / 2, doorCenterZ, 0.25, upperHeight / 2, 0.5);
    }

    // Removable doorway seal keeps puzzle play strictly bounded to [0..4] until win exit triggers
    this.doorwayPlugCollider = this.addFixedBox(
      3.25,
      (doorMinY + doorMaxY) / 2,
      doorCenterZ,
      0.25,
      0.5,
      0.5,
    );
  }

  private buildBlockBodies(specs: readonly FloatingBlockSpec[]): void {
    specs.forEach((spec, index) => {
      const length: BlockLength3D = spec.length ?? 2;
      const longHalfExtent = length / 2 - HALF_EXTENT_EDGE_MARGIN;
      const { initialPos, fixedA, fixedB } = getBlockInitialAndFixed(spec);
      const worldPos = gridBlockCenterToWorld(spec.axis, initialPos, fixedA, fixedB, length);

      const bodyDesc = this.RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(worldPos.x, worldPos.y, worldPos.z)
        .enabledTranslations(spec.axis === 'x', spec.axis === 'y', spec.axis === 'z')
        .lockRotations();

      const body = this.world.createRigidBody(bodyDesc);

      const hx = spec.axis === 'x' ? longHalfExtent : SHORT_HALF_EXTENT;
      const hy = spec.axis === 'y' ? longHalfExtent : SHORT_HALF_EXTENT;
      const hz = spec.axis === 'z' ? longHalfExtent : SHORT_HALF_EXTENT;

      const colliderDesc = this.RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setFriction(0)
        .setRestitution(0);
      const collider = this.world.createCollider(colliderDesc, body);

      this.blocks.push({
        spec,
        length,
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
    const currentGridPos = worldCenterToGridPos(axis, currentTranslation, entry.length);

    const negVec =
      axis === 'x'
        ? { x: -6, y: 0, z: 0 }
        : axis === 'y'
          ? { x: 0, y: -6, z: 0 }
          : { x: 0, y: 0, z: -6 };

    this.controller.computeColliderMovement(entry.collider, negVec);
    const negMove = this.controller.computedMovement();
    const negDist =
      axis === 'x' ? -negMove.x : axis === 'y' ? -negMove.y : -negMove.z;

    const posVec =
      axis === 'x'
        ? { x: 6, y: 0, z: 0 }
        : axis === 'y'
          ? { x: 0, y: 6, z: 0 }
          : { x: 0, y: 0, z: 6 };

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
    const maxLegalStart = CAGE_GRID_SIZE - entry.length;

    return {
      minGridPos: Math.max(0, snappedCurrent - minSteps),
      maxGridPos: Math.min(maxLegalStart, snappedCurrent + maxSteps),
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
      floatGridPos: worldCenterToGridPos(axis, updated, entry.length),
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
      entry.length,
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
        entry.length,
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
}
