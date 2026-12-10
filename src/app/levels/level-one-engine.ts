import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createContactShadowTexture } from '../engine/procedural-textures';
import { SoundSynth } from '../engine/sound-synth';
import { CardinalDirection } from '../world/world-types';
import {
  createLambertDiceMesh,
  createSevenBallGoalTexture,
} from './dice-textures';
import {
  buildLevelOneBoard,
  DieOrientation,
  INITIAL_DIE_ORIENTATION,
  LevelOneBoardData,
  LevelOneGoal,
  levelOneGridToWorld,
  rollDieOrientation,
} from './level-one-data';
import { UndoHistory } from '../engine/undo-history';

export interface LevelOneCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    moves: number;
    orientation: DieOrientation;
    stampedGoalIds: string[];
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onWheelZoom?: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface GoalPadVisual {
  goal: LevelOneGoal;
  padMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  stamped: boolean;
  pulseTimer: number;
  ringMesh: THREE.Mesh;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const DEFAULT_ZOOM = 8.2;
const MIN_ZOOM = 4.4;
const MAX_ZOOM = 15.0;
const CAMERA_OFFSET = new THREE.Vector3(16, 22, 23);
const ROLL_DURATION = 0.15;
const MIN_ORBIT_PHI = 0.22;
const MAX_ORBIT_PHI = Math.PI / 2 - 0.08;

interface LevelOneMoveSnapshot {
  gridX: number;
  gridZ: number;
  moves: number;
  orientation: DieOrientation;
  accumulatedQuat: THREE.Quaternion;
  stampedGoalIds: string[];
  completed: boolean;
}

export function isSevenBallFaceDown(orientation: THREE.Quaternion): boolean {
  const sevenBallNormal = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
  return sevenBallNormal.y <= -1 + 1e-6;
}

export function isSevenBallPatternAligned(
  orientation: THREE.Quaternion,
  direction: CardinalDirection = 'north',
): boolean {
  const textureUp = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const expectedDirection = DIRECTION_DELTAS[direction];
  return (
    textureUp.x * expectedDirection.dx + textureUp.z * expectedDirection.dz >=
    1 - 1e-6
  );
}

export function mapCameraRelativeDirection(
  direction: CardinalDirection,
  cameraTheta: number,
): CardinalDirection {
  const { dx, dz } = DIRECTION_DELTAS[direction];
  const sinTheta = Math.sin(cameraTheta);
  const cosTheta = Math.cos(cameraTheta);
  const worldX = dx * cosTheta + dz * sinTheta;
  const worldZ = -dx * sinTheta + dz * cosTheta;

  if (Math.abs(worldX) > Math.abs(worldZ)) {
    return worldX > 0 ? 'east' : 'west';
  }
  return worldZ > 0 ? 'south' : 'north';
}

export interface LevelOneEngineOptions {
  allowCameraOrbit?: boolean;
  requireGoalPatternAlignment?: boolean;
  rollDuration?: number;
}

export class LevelOneEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelOneCallbacks;
  private readonly allowCameraOrbit: boolean;
  private readonly requireGoalPatternAlignment: boolean;
  private readonly rollDuration: number;
  private readonly board: LevelOneBoardData = buildLevelOneBoard();
  private readonly sound = new SoundSynth();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private sunLight!: THREE.DirectionalLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private paused = false;

  // Player dice state
  private gridX = this.board.spawn.x;
  private gridZ = this.board.spawn.z;
  private moves = 0;
  private orientation: DieOrientation = { ...INITIAL_DIE_ORIENTATION };
  private stampedGoalIds = new Set<string>();
  private completed = false;
  private readonly undoHistory = new UndoHistory<LevelOneMoveSnapshot>();

  private rollPivot!: THREE.Group;
  private diceMesh!: THREE.Mesh;
  private contactShadow!: THREE.Mesh;
  private readonly accumulatedQuat = new THREE.Quaternion();
  private readonly deltaQuat = new THREE.Quaternion();
  private readonly rollAxis = new THREE.Vector3();

  private isRolling = false;
  private rollProgress = 0;
  private rollDir: CardinalDirection | null = null;
  private rollTargetAngle = 0;
  private bufferedDir: CardinalDirection | null = null;
  private heldDir: CardinalDirection | null = null;

  private bumpTimer = 0;
  private bumpDirVec = new THREE.Vector3();

  // Camera
  private currentTarget = new THREE.Vector3();
  private desiredTarget = new THREE.Vector3();
  private currentZoomHalfHeight = DEFAULT_ZOOM;
  private desiredZoomHalfHeight = DEFAULT_ZOOM;
  private readonly orbitRadius = CAMERA_OFFSET.length();
  private currentOrbitTheta = Math.atan2(CAMERA_OFFSET.x, CAMERA_OFFSET.z);
  private desiredOrbitTheta = this.currentOrbitTheta;
  private currentOrbitPhi = Math.acos(CAMERA_OFFSET.y / this.orbitRadius);
  private desiredOrbitPhi = this.currentOrbitPhi;
  private activeCameraDrag: {
    pointerId: number;
    lastClientX: number;
    lastClientY: number;
    mode: 'pan' | 'orbit';
  } | null = null;
  private readonly cameraPanOffset = new THREE.Vector3();
  private readonly cameraTarget = new THREE.Vector3();

  private goalVisuals: GoalPadVisual[] = [];
  private unstampedGoalTex!: THREE.CanvasTexture;
  private stampedGoalTex!: THREE.CanvasTexture;
  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    callbacks: LevelOneCallbacks,
    options: LevelOneEngineOptions = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.allowCameraOrbit = options.allowCameraOrbit ?? false;
    this.requireGoalPatternAlignment = options.requireGoalPatternAlignment ?? false;
    this.rollDuration = options.rollDuration ?? ROLL_DURATION;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initBoardGeometry();
    this.initDiceRig();
    this.initCamera();
    this.attachEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.emitState();
    this.startLoop();
  }

  private detectSoftwareGl(): boolean {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }

  private initRenderer(): void {
    this.isSoftwareGl = this.detectSoftwareGl();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(width, height);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.appendChild(canvas);
  }

  private initSceneAndLighting(): void {
    this.scene = new THREE.Scene();
    const twilight = new THREE.Color(0x0d111a);
    this.scene.background = twilight;
    this.scene.fog = new THREE.FogExp2(0x0d111a, 0.011);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x5b72a4, 0x0f141e, 1.2);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffb86b, 2.35);
    this.sunLight.position.set(16, 24, 12);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0x637db5, 0.7);
    rim.position.set(-18, 12, -16);
    this.scene.add(rim);
  }

  private initBoardGeometry(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // Deep abyss floor below the suspended puzzle island
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.96 }),
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -3.8;
    this.scene.add(abyss);

    // Walkable basalt tiles as sculpted beveled blocks (with gaps for void chasms)
    const walkableCoords: { x: number; z: number; isSpawn: boolean }[] = [];
    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const tile = this.board.tiles[z][x];
        if (tile !== 'void') {
          walkableCoords.push({ x, z, isSpawn: tile === 'spawn' });
        }
      }
    }

    const tileGeo = new THREE.BoxGeometry(0.95, 0.48, 0.95);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.14,
    });
    const tileInstanced = new THREE.InstancedMesh(tileGeo, tileMat, walkableCoords.length);
    tileInstanced.receiveShadow = true;
    tileInstanced.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    walkableCoords.forEach((cell, i) => {
      const w = levelOneGridToWorld(cell.x, cell.z, this.board.size);
      dummy.position.set(w.x, -0.24, w.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tileInstanced.setMatrixAt(i, dummy.matrix);

      if (cell.isSpawn) {
        color.setHex(0x2f3a4d);
      } else if ((cell.x + cell.z) % 2 === 0) {
        color.setHex(0x202736);
      } else {
        color.setHex(0x1b212e);
      }
      tileInstanced.setColorAt(i, color);
    });

    tileInstanced.instanceMatrix.needsUpdate = true;
    if (tileInstanced.instanceColor) tileInstanced.instanceColor.needsUpdate = true;
    tileInstanced.computeBoundingSphere();
    this.scene.add(tileInstanced);

    // Spawn tile amber border frame
    const spawnWorld = levelOneGridToWorld(
      this.board.spawn.x,
      this.board.spawn.z,
      this.board.size,
    );
    const spawnRing = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.42, 4),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    spawnRing.rotation.x = -Math.PI / 2;
    spawnRing.rotation.z = Math.PI / 4;
    spawnRing.position.set(spawnWorld.x, 0.012, spawnWorld.z);
    this.scene.add(spawnRing);

    // Basalt Monolith Pillars
    if (this.board.pillars.length > 0) {
      const pillarGeo = new THREE.BoxGeometry(0.84, 1, 0.84);
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0x2c3648,
        roughness: 0.72,
        metalness: 0.2,
      });
      const pillarMesh = new THREE.InstancedMesh(
        pillarGeo,
        pillarMat,
        this.board.pillars.length,
      );
      pillarMesh.castShadow = true;
      pillarMesh.receiveShadow = true;

      this.board.pillars.forEach((p, idx) => {
        const w = levelOneGridToWorld(p.x, p.z, this.board.size);
        dummy.position.set(w.x, p.height / 2, w.z);
        dummy.scale.set(1, p.height, 1);
        dummy.updateMatrix();
        pillarMesh.setMatrixAt(idx, dummy.matrix);
      });
      pillarMesh.instanceMatrix.needsUpdate = true;
      pillarMesh.computeBoundingSphere();
      this.scene.add(pillarMesh);
    }

    // 3 Mahjong 7-Ball Goal Pads
    this.unstampedGoalTex = createSevenBallGoalTexture(false, maxAnisotropy);
    this.stampedGoalTex = createSevenBallGoalTexture(true, maxAnisotropy);
    this.disposableTextures.push(this.unstampedGoalTex, this.stampedGoalTex);

    for (const goal of this.board.goals) {
      const w = levelOneGridToWorld(goal.gridX, goal.gridZ, this.board.size);

      const padMat = new THREE.MeshStandardMaterial({
        map: this.unstampedGoalTex,
        emissive: new THREE.Color(0xf59e0b),
        emissiveMap: this.unstampedGoalTex,
        emissiveIntensity: 0.55,
        roughness: 0.48,
        metalness: 0.2,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });

      const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), padMat);
      padMesh.rotation.x = -Math.PI / 2;
      if (this.requireGoalPatternAlignment && goal.patternDirection !== 'north') {
        const clockwiseSteps: Record<CardinalDirection, number> = {
          north: 0,
          east: 1,
          south: 2,
          west: 3,
        };
        padMesh.rotateZ(-(Math.PI / 2) * clockwiseSteps[goal.patternDirection]);
      }
      padMesh.position.set(w.x, 0.014, w.z);
      padMesh.receiveShadow = true;
      this.scene.add(padMesh);

      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      });
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.5, 4),
        rimMat,
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.rotation.z = Math.PI / 4;
      ringMesh.position.set(w.x, 0.02, w.z);
      this.scene.add(ringMesh);

      this.goalVisuals.push({
        goal,
        padMat,
        rimMat,
        stamped: false,
        pulseTimer: 0,
        ringMesh,
      });
    }
  }

  private initDiceRig(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);

    this.rollPivot = new THREE.Group();
    this.rollPivot.position.set(startWorld.x, 0, startWorld.z);

    // Dice built exclusively with MeshLambertMaterial across all 6 faces
    const dice = createLambertDiceMesh(maxAnisotropy);
    this.diceMesh = dice.mesh;
    this.diceMesh.position.set(0, 0.49, 0);
    this.disposableTextures.push(...dice.textures);
    this.rollPivot.add(this.diceMesh);
    this.scene.add(this.rollPivot);

    const shadowTex = createContactShadowTexture();
    this.disposableTextures.push(shadowTex);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, 0.018, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const h = this.currentZoomHalfHeight;

    this.camera = new THREE.OrthographicCamera(-h * aspect, h * aspect, h, -h, 0.1, 160);
    const startWorld = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.currentTarget.set(startWorld.x, 0, startWorld.z);
    this.desiredTarget.copy(this.currentTarget);

    this.camera.position.copy(this.currentTarget).add(CAMERA_OFFSET);
    this.camera.lookAt(this.currentTarget);
    this.camera.updateProjectionMatrix();
  }

  private attachEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });

    if (this.allowCameraOrbit) {
      canvas.addEventListener('pointerdown', this.handlePointerDown);
      canvas.addEventListener('contextmenu', this.handleContextMenu);
      window.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      window.addEventListener('pointercancel', this.handlePointerUp);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.paused || this.disposed || e.button > 2) return;
    e.preventDefault();
    this.activeCameraDrag = {
      pointerId: e.pointerId,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      mode: e.button === 0 ? 'pan' : 'orbit',
    };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const drag = this.activeCameraDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;

    const dx = e.clientX - drag.lastClientX;
    const dy = e.clientY - drag.lastClientY;
    drag.lastClientX = e.clientX;
    drag.lastClientY = e.clientY;

    if (drag.mode === 'orbit') {
      this.desiredOrbitTheta -= dx * 0.0075;
      this.desiredOrbitPhi = THREE.MathUtils.clamp(
        this.desiredOrbitPhi - dy * 0.0075,
        MIN_ORBIT_PHI,
        MAX_ORBIT_PHI,
      );
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const worldPerPixel = (2 * this.currentZoomHalfHeight) / Math.max(rect.height, 1);
    const sinTheta = Math.sin(this.currentOrbitTheta);
    const cosTheta = Math.cos(this.currentOrbitTheta);
    const cosPhi = Math.max(Math.cos(this.currentOrbitPhi), 0.08);

    this.cameraPanOffset.x +=
      -dx * worldPerPixel * cosTheta - (dy * worldPerPixel * sinTheta) / cosPhi;
    this.cameraPanOffset.z +=
      dx * worldPerPixel * sinTheta - (dy * worldPerPixel * cosTheta) / cosPhi;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activeCameraDrag?.pointerId === e.pointerId) {
      this.activeCameraDrag = null;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused || this.disposed) return;
    e.preventDefault();
    const delta = THREE.MathUtils.clamp(e.deltaY, -180, 180);
    const factor = 1 + delta * 0.0012;
    this.desiredZoomHalfHeight = THREE.MathUtils.clamp(
      this.desiredZoomHalfHeight * factor,
      MIN_ZOOM,
      MAX_ZOOM,
    );
    this.callbacks.onWheelZoom?.();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.paused = true;
    this.callbacks.onContextLost();
  };

  private handleContextRestored = (): void => {
    this.paused = false;
    this.callbacks.onContextRestored();
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.updateCameraFrustum();
  }

  private updateCameraFrustum(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const h = this.currentZoomHalfHeight;

    this.camera.left = -h * aspect;
    this.camera.right = h * aspect;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
  }

  setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  resetCameraView(): void {
    this.cameraPanOffset.set(0, 0, 0);
    this.desiredOrbitTheta = Math.atan2(CAMERA_OFFSET.x, CAMERA_OFFSET.z);
    this.desiredOrbitPhi = Math.acos(CAMERA_OFFSET.y / this.orbitRadius);
  }

  setHeldDirection(dir: CardinalDirection | null): void {
    this.heldDir = dir;
  }

  requestStep(dir: CardinalDirection): void {
    if (this.paused || this.disposed || this.completed) return;
    const mappedDirection = this.mapInputDirection(dir);
    if (this.isRolling) {
      this.bufferedDir = mappedDirection;
      return;
    }
    this.tryBeginRoll(mappedDirection);
  }

  private mapInputDirection(direction: CardinalDirection): CardinalDirection {
    return this.allowCameraOrbit
      ? mapCameraRelativeDirection(direction, this.currentOrbitTheta)
      : direction;
  }

  resetBoard(): void {
    this.undoHistory.clear();
    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.heldDir = null;
    this.rollProgress = 0;

    this.gridX = this.board.spawn.x;
    this.gridZ = this.board.spawn.z;
    this.moves = 0;
    this.orientation = { ...INITIAL_DIE_ORIENTATION };
    this.stampedGoalIds.clear();
    this.completed = false;

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.position.set(w.x, 0, w.z);
    this.diceMesh.position.set(0, 0.49, 0);
    this.diceMesh.quaternion.identity();
    this.contactShadow.position.set(w.x, 0.018, w.z);
    this.desiredTarget.set(w.x, 0, w.z);

    for (const gv of this.goalVisuals) {
      gv.stamped = false;
      gv.pulseTimer = 0;
      gv.padMat.map = this.unstampedGoalTex;
      gv.padMat.emissiveMap = this.unstampedGoalTex;
      gv.padMat.emissive.setHex(0xf59e0b);
      gv.padMat.emissiveIntensity = 0.55;
      gv.padMat.needsUpdate = true;
      gv.rimMat.color.setHex(0xf59e0b);
      gv.rimMat.emissive.setHex(0xf59e0b);
      gv.ringMesh.scale.set(1, 1, 1);
    }

    this.sound.playStepImpact();
    this.emitState();
  }

  undoLastMove(): boolean {
    if (this.paused || this.disposed || this.isRolling) return false;
    const snapshot = this.undoHistory.pop();
    if (!snapshot) return false;

    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.heldDir = null;
    this.rollProgress = 0;
    this.gridX = snapshot.gridX;
    this.gridZ = snapshot.gridZ;
    this.moves = snapshot.moves;
    this.orientation = { ...snapshot.orientation };
    this.accumulatedQuat.copy(snapshot.accumulatedQuat);
    this.stampedGoalIds = new Set(snapshot.stampedGoalIds);
    this.completed = snapshot.completed;

    const worldPos = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(worldPos.x, 0, worldPos.z);
    this.diceMesh.position.set(0, 0.49, 0);
    this.diceMesh.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(worldPos.x, 0.018, worldPos.z);
    this.contactShadow.scale.set(1, 1, 1);
    this.desiredTarget.set(worldPos.x, 0, worldPos.z);

    for (const goal of this.goalVisuals) {
      const stamped = this.stampedGoalIds.has(goal.goal.id);
      goal.stamped = stamped;
      goal.pulseTimer = 0;
      goal.padMat.map = stamped ? this.stampedGoalTex : this.unstampedGoalTex;
      goal.padMat.emissiveMap = goal.padMat.map;
      goal.padMat.emissive.setHex(stamped ? 0x34d399 : 0xf59e0b);
      goal.padMat.emissiveIntensity = stamped ? 1.25 : 0.55;
      goal.padMat.needsUpdate = true;
      goal.rimMat.color.setHex(stamped ? 0x34d399 : 0xf59e0b);
      goal.rimMat.emissive.setHex(stamped ? 0x34d399 : 0xf59e0b);
      goal.ringMesh.scale.set(1, 1, 1);
    }

    this.sound.playStepImpact();
    this.emitState();
    return true;
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nx = this.gridX + dx;
    const nz = this.gridZ + dz;

    if (nx < 0 || nx >= this.board.size || nz < 0 || nz >= this.board.size) {
      this.triggerBlockedBump(dx, dz, 'Edge of basalt island');
      return;
    }

    const tile = this.board.tiles[nz][nx];
    if (tile === 'void') {
      this.triggerBlockedBump(dx, dz, 'Chasm ahead — route around');
      return;
    }
    if (tile === 'pillar') {
      this.triggerBlockedBump(dx, dz, 'Blocked by basalt pillar');
      return;
    }

    const cw = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(cw.x + dx * 0.5, 0, cw.z + dz * 0.5);
    this.diceMesh.position.set(-dx * 0.5, 0.49, -dz * 0.5);

    if (dz === -1) {
      this.rollAxis.set(1, 0, 0);
      this.rollTargetAngle = -Math.PI / 2;
    } else if (dz === 1) {
      this.rollAxis.set(1, 0, 0);
      this.rollTargetAngle = Math.PI / 2;
    } else if (dx === 1) {
      this.rollAxis.set(0, 0, 1);
      this.rollTargetAngle = -Math.PI / 2;
    } else {
      this.rollAxis.set(0, 0, 1);
      this.rollTargetAngle = Math.PI / 2;
    }

    this.rollDir = dir;
    this.rollProgress = 0;
    this.isRolling = true;
  }

  private triggerBlockedBump(dx: number, dz: number, reason: string): void {
    if (this.bumpTimer <= 0) {
      this.bumpTimer = 1;
      this.bumpDirVec.set(dx, 0, dz);
      this.sound.playBlockedBump();
      this.callbacks.onHintNotice(reason);
    }
  }

  private finishRoll(): void {
    if (!this.rollDir) return;
    this.undoHistory.push({
      gridX: this.gridX,
      gridZ: this.gridZ,
      moves: this.moves,
      orientation: { ...this.orientation },
      accumulatedQuat: this.accumulatedQuat.clone(),
      stampedGoalIds: Array.from(this.stampedGoalIds),
      completed: this.completed,
    });
    const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
    this.gridX += dx;
    this.gridZ += dz;
    this.moves += 1;
    this.orientation = rollDieOrientation(this.orientation, this.rollDir);

    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat).normalize();

    const nw = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, 0, nw.z);
    this.diceMesh.position.set(0, 0.49, 0);
    this.diceMesh.quaternion.copy(this.accumulatedQuat);

    this.desiredTarget.set(nw.x, 0, nw.z);
    this.contactShadow.position.set(nw.x, 0.018, nw.z);

    this.isRolling = false;
    const justCompletedGoal = this.checkGoalTile();
    this.rollDir = null;

    if (!justCompletedGoal) {
      this.sound.playStepImpact();
    }

    this.emitState();

    if (!this.completed) {
      const queued =
        this.bufferedDir ??
        (this.heldDir ? this.mapInputDirection(this.heldDir) : null);
      this.bufferedDir = null;
      if (queued) {
        this.tryBeginRoll(queued);
      }
    } else {
      this.bufferedDir = null;
    }
  }

  private checkGoalTile(): boolean {
    const goalRig = this.goalVisuals.find(
      (g) => g.goal.gridX === this.gridX && g.goal.gridZ === this.gridZ,
    );
    if (!goalRig || goalRig.stamped) return false;

    if (this.orientation.bottom !== '7ball' || !isSevenBallFaceDown(this.accumulatedQuat)) {
      this.callbacks.onHintNotice(
        `Bottom face is ${this.orientation.bottom} — press 7-Ball face down onto tile`,
      );
      return false;
    }

    if (
      this.requireGoalPatternAlignment &&
      !isSevenBallPatternAligned(
        this.accumulatedQuat,
        goalRig.goal.patternDirection,
      )
    ) {
      this.callbacks.onHintNotice(
        `7-Ball is down, but its pattern is rotated — point the green-dot arc ${goalRig.goal.patternDirection}`,
      );
      return false;
    }

    goalRig.stamped = true;
    goalRig.pulseTimer = 1;
    goalRig.padMat.map = this.stampedGoalTex;
    goalRig.padMat.emissiveMap = this.stampedGoalTex;
    goalRig.padMat.emissive.setHex(0x34d399);
    goalRig.padMat.emissiveIntensity = 1.25;
    goalRig.padMat.needsUpdate = true;
    goalRig.rimMat.color.setHex(0x34d399);
    goalRig.rimMat.emissive.setHex(0x34d399);

    this.stampedGoalIds.add(goalRig.goal.id);
    this.sound.playPortalChime(this.stampedGoalIds.size - 1);

    if (this.stampedGoalIds.size === this.board.goals.length) {
      this.completed = true;
      this.callbacks.onHintNotice('All 3 Mahjong 7-Ball seals stamped!');
    } else {
      this.callbacks.onHintNotice(
        `${goalRig.goal.label} stamped (${this.stampedGoalIds.size}/${this.board.goals.length})`,
      );
    }
    return true;
  }

  private emitState(): void {
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      moves: this.moves,
      orientation: { ...this.orientation },
      stampedGoalIds: Array.from(this.stampedGoalIds),
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    if (this.isRolling && this.rollDir) {
      this.rollProgress = Math.min(1, this.rollProgress + delta / this.rollDuration);
      const t = this.rollProgress;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.rollPivot.quaternion.setFromAxisAngle(
        this.rollAxis,
        eased * this.rollTargetAngle,
      );

      const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
      const base = levelOneGridToWorld(this.gridX, this.gridZ, this.board.size);
      const ix = base.x + dx * eased;
      const iz = base.z + dz * eased;
      this.contactShadow.position.set(ix, 0.018, iz);
      const s = 1 + Math.sin(t * Math.PI) * 0.14;
      this.contactShadow.scale.set(s, s, 1);
      this.desiredTarget.set(ix, 0, iz);

      if (this.rollProgress >= 1) {
        this.contactShadow.scale.set(1, 1, 1);
        this.finishRoll();
      }
    } else if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - delta * 7.5);
      const nudge = Math.sin(this.bumpTimer * Math.PI) * 0.12;
      this.diceMesh.position.set(
        this.bumpDirVec.x * nudge,
        0.49,
        this.bumpDirVec.z * nudge,
      );
      if (this.bumpTimer === 0) {
        this.diceMesh.position.set(0, 0.49, 0);
      }
    }

    // Smoothly damp orthographic camera follow & zoom
    this.currentTarget.x = THREE.MathUtils.damp(
      this.currentTarget.x,
      this.desiredTarget.x,
      8.5,
      delta,
    );
    this.currentTarget.z = THREE.MathUtils.damp(
      this.currentTarget.z,
      this.desiredTarget.z,
      8.5,
      delta,
    );

    if (Math.abs(this.currentZoomHalfHeight - this.desiredZoomHalfHeight) > 0.002) {
      this.currentZoomHalfHeight = THREE.MathUtils.damp(
        this.currentZoomHalfHeight,
        this.desiredZoomHalfHeight,
        7.5,
        delta,
      );
      this.updateCameraFrustum();
    }

    if (this.allowCameraOrbit) {
      this.currentOrbitTheta = THREE.MathUtils.damp(
        this.currentOrbitTheta,
        this.desiredOrbitTheta,
        9,
        delta,
      );
      this.currentOrbitPhi = THREE.MathUtils.damp(
        this.currentOrbitPhi,
        this.desiredOrbitPhi,
        9,
        delta,
      );
      const sinPhi = Math.sin(this.currentOrbitPhi);
      this.cameraTarget.copy(this.currentTarget).add(this.cameraPanOffset);
      this.camera.position.set(
        this.cameraTarget.x + this.orbitRadius * sinPhi * Math.sin(this.currentOrbitTheta),
        this.cameraTarget.y + this.orbitRadius * Math.cos(this.currentOrbitPhi),
        this.cameraTarget.z + this.orbitRadius * sinPhi * Math.cos(this.currentOrbitTheta),
      );
    } else {
      this.camera.position.copy(this.currentTarget).add(CAMERA_OFFSET);
      this.cameraTarget.copy(this.currentTarget);
    }
    this.camera.lookAt(this.cameraTarget);

    this.sunLight.position.set(
      this.currentTarget.x + 16,
      24,
      this.currentTarget.z + 12,
    );
    this.sunLight.target.position.copy(this.currentTarget);

    for (const gv of this.goalVisuals) {
      if (gv.pulseTimer > 0) {
        gv.pulseTimer = Math.max(0, gv.pulseTimer - delta * 2.2);
        const pulse = 1 + Math.sin(gv.pulseTimer * Math.PI) * 0.28;
        gv.ringMesh.scale.set(pulse, pulse, 1);
      } else if (!gv.stamped) {
        gv.padMat.emissiveIntensity = 0.48 + Math.sin(elapsed * 2.4) * 0.12;
      }
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const delta = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (!this.paused) {
        this.updateScene(delta, elapsed);
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.removeEventListener('wheel', this.handleWheel);
    if (this.allowCameraOrbit) {
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('contextmenu', this.handleContextMenu);
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      window.removeEventListener('pointercancel', this.handlePointerUp);
    }

    this.sound.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });

    this.disposableTextures.forEach((t) => t.dispose());
    this.envTexture?.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
