import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createPlayerCubeGroup, createTwilightSunRig } from '../engine/procedural-meshes';
import {
  createContactShadowTexture,
  createGrassGridTextures,
  createRunePadTexture,
} from '../engine/procedural-textures';
import { SoundSynth } from '../engine/sound-synth';
import { CardinalDirection, HubPlayerSkin } from '../world/world-types';
import { createHubBrainCubeMesh } from './brain-textures';
import { createHubButterflyCubeMesh } from './butterfly-textures';
import { createLambertDiceMesh } from './dice-textures';
import { createHubHoneycombCubeMesh } from './honeycomb-textures';
import { createHubTwilightZenithCubeMesh } from './twilight-zenith-textures';
import { createHubWeimarTextileCubeMesh } from './weimar-textile-textures';
import {
  buildLevelTenBoard,
  LevelTenBoardData,
  levelTenGridToWorld,
} from './level-ten-data';

export type LevelTenPlatformState =
  | 'docked-start'
  | 'moving-west'
  | 'moving-north'
  | 'disembarking'
  | 'docked-island';

export interface LevelTenCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    elevation: number;
    moves: number;
    platformState: LevelTenPlatformState;
    goalPressProgress: number;
    isSlidingBack: boolean;
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const COURTYARD_FLOOR_Y = -1.6;
const ROOM_CENTER = new THREE.Vector3(0, 1.0, 0);
const DEFAULT_ORBIT_THETA = 0.56;
const DEFAULT_ORBIT_PHI = 0.94;
const DEFAULT_ORBIT_RADIUS = 23.5;
const MIN_ORBIT_RADIUS = 10.5;
const MAX_ORBIT_RADIUS = 38.0;
const MIN_ORBIT_PHI = 0.24;
const MAX_ORBIT_PHI = 1.44;
const ROLL_DURATION = 0.145;
const CLIMB_DURATION = ROLL_DURATION / 0.6;
const WEST_GLIDE_DURATION = 0.45;
const NORTH_GLIDE_DURATION = 1.65;
const SLIDE_BACK_DURATION = 0.28;
const GOAL_PRESS_DURATION = 1.0;
const GOAL_RING_SEGMENT_COUNT = 36;

function createCourtyardWaterTexture(
  maxAnisotropy: number,
  isDeepChannel: boolean,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    if (isDeepChannel) {
      grad.addColorStop(0, '#1e3a8a');
      grad.addColorStop(0.5, '#0369a1');
      grad.addColorStop(1, '#1d4ed8');
    } else {
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(0.5, '#38bdf8');
      grad.addColorStop(1, '#0ea5e9');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    let seed = isDeepChannel ? 9123 : 4817;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 95; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 18 + rand() * 44;
      const w = 2 + rand() * 3;
      ctx.fillStyle = isDeepChannel
        ? 'rgba(186, 230, 253, 0.28)'
        : rand() > 0.4
          ? 'rgba(224, 242, 254, 0.36)'
          : 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(x, y, w, len);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRedPlatformTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 256;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, width, height);

    // Metallic crimson side rails
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(0, 0, 22, height);
    ctx.fillRect(width - 22, 0, 22, height);

    // Transverse steel tread seams
    ctx.fillStyle = 'rgba(69, 10, 10, 0.45)';
    for (let y = 0; y < height; y += 32) {
      ctx.fillRect(22, y, width - 44, 3);
    }

    // Subtle ivory chevrons pointing North (boarding / ride direction)
    ctx.strokeStyle = 'rgba(254, 226, 226, 0.45)';
    ctx.lineWidth = 6;
    for (let y = 72; y < height / 2 - 12; y += 76) {
      ctx.beginPath();
      ctx.moveTo(width * 0.32, y + 22);
      ctx.lineTo(width * 0.5, y);
      ctx.lineTo(width * 0.68, y + 22);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createDirectionalTargetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);

    // Lime-gold clover citadel pressure seal ring
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 42, 0, Math.PI * 2);
    ctx.fill();

    // Subtle west-pointing conveyor chevron (east entry slides straight back west to B3)
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(46, size / 2 - 24);
    ctx.lineTo(46, size / 2 + 24);
    ctx.lineTo(16, size / 2);
    ctx.closePath();
    ctx.fill();

    // North open entry chevron pointing South into the target tile
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(size / 2 - 34, 18);
    ctx.lineTo(size / 2 + 34, 18);
    ctx.lineTo(size / 2, 54);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export class LevelTenEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelTenCallbacks;
  private readonly board: LevelTenBoardData = buildLevelTenBoard();
  private readonly sound = new SoundSynth();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private paused = false;

  // Player state
  private gridX = this.board.spawn.x;
  private gridZ = this.board.spawn.z;
  private moves = 0;
  private completed = false;
  private canClimbOneUnit = false;

  // Transport platform state machine
  private platformState: LevelTenPlatformState = 'docked-start';
  private platformAnim = 0;
  private platformPressDepress = 0;
  private disembarkStepsRemaining = 0;
  private readonly platformStartWorldCenter: { x: number; z: number };
  private readonly platformWestWorldCenter: { x: number; z: number };
  private readonly platformDockWorldCenter: { x: number; z: number };

  private rollPivot!: THREE.Group;
  private cubeGroup!: THREE.Group;
  private basaltSkinGroup!: THREE.Group;
  private diceSkinMesh!: THREE.Mesh;
  private brainSkinMesh!: THREE.Mesh;
  private honeycombSkinMesh!: THREE.Mesh;
  private butterflySkinMesh!: THREE.Mesh;
  private weimarSkinMesh!: THREE.Mesh;
  private zenithSkinMesh!: THREE.Mesh;
  private contactShadow!: THREE.Mesh;
  private readonly accumulatedQuat = new THREE.Quaternion();
  private readonly deltaQuat = new THREE.Quaternion();
  private readonly rollAxis = new THREE.Vector3();

  private isRolling = false;
  private rollProgress = 0;
  private currentRollDuration = ROLL_DURATION;
  private rollDir: CardinalDirection | null = null;
  private rollTargetAngle = 0;
  private rollStartY = this.board.elevations[this.board.spawn.z][this.board.spawn.x];
  private rollEndY = this.board.elevations[this.board.spawn.z][this.board.spawn.x];
  private bufferedDir: CardinalDirection | null = null;
  private heldDir: CardinalDirection | null = null;

  private bumpTimer = 0;
  private bumpDuration = 0.16;
  private bumpAmplitude = 0.12;
  private bumpHop = 0;
  private bumpDirVec = new THREE.Vector3();

  // C3 slide-back & 1-second target press charge state
  private isSlidingBack = false;
  private slideBackProgress = 0;
  private readonly slideBackFromWorld = new THREE.Vector3();
  private readonly slideBackToWorld = new THREE.Vector3();
  private isPressingGoal = false;
  private goalPressElapsed = 0;
  private goalPadDepress = 0;
  private lastGoalEmitBucket = -1;

  // Interactive & courtyard visuals
  private waterTex!: THREE.CanvasTexture;
  private channelTex!: THREE.CanvasTexture;
  private platformGroup!: THREE.Group;
  private pressPadMesh!: THREE.Mesh;
  private pressPadMat!: THREE.MeshStandardMaterial;
  private goalPadGroup!: THREE.Group;
  private goalRingSegments: THREE.Mesh[] = [];
  private goalRingMat!: THREE.MeshStandardMaterial;
  private goalCrystal!: THREE.Mesh;
  private goalPadMat!: THREE.MeshStandardMaterial;

  // Room-centered spherical camera orbit
  private currentTheta = DEFAULT_ORBIT_THETA;
  private desiredTheta = DEFAULT_ORBIT_THETA;
  private currentPhi = DEFAULT_ORBIT_PHI;
  private desiredPhi = DEFAULT_ORBIT_PHI;
  private currentRadius = DEFAULT_ORBIT_RADIUS;
  private desiredRadius = DEFAULT_ORBIT_RADIUS;

  private activeOrbitDrag: {
    pointerId: number;
    lastClientX: number;
    lastClientY: number;
  } | null = null;

  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSkin: HubPlayerSkin,
    initialCanClimb: boolean,
    callbacks: LevelTenCallbacks,
  ) {
    this.container = container;
    this.canClimbOneUnit = initialCanClimb;
    this.callbacks = callbacks;

    const startNorthW = levelTenGridToWorld(
      this.board.platformStartNorth.x,
      this.board.platformStartNorth.z,
      this.board.cols,
      this.board.rows,
    );
    const startSouthW = levelTenGridToWorld(
      this.board.platformStartSouth.x,
      this.board.platformStartSouth.z,
      this.board.cols,
      this.board.rows,
    );
    this.platformStartWorldCenter = {
      x: startNorthW.x,
      z: (startNorthW.z + startSouthW.z) / 2,
    };

    const dockNorthW = levelTenGridToWorld(
      this.board.platformDockNorth.x,
      this.board.platformDockNorth.z,
      this.board.cols,
      this.board.rows,
    );
    const dockSouthW = levelTenGridToWorld(
      this.board.platformDockSouth.x,
      this.board.platformDockSouth.z,
      this.board.cols,
      this.board.rows,
    );
    this.platformWestWorldCenter = {
      x: dockNorthW.x,
      z: this.platformStartWorldCenter.z,
    };
    this.platformDockWorldCenter = {
      x: dockNorthW.x,
      z: (dockNorthW.z + dockSouthW.z) / 2,
    };

    this.initRenderer();
    this.initSceneAndLighting();
    this.initMeadowCourtyard();
    this.initPlayerRig(initialSkin);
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
    this.renderer.toneMappingExposure = 1.06;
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
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    this.container.appendChild(canvas);
  }

  private initSceneAndLighting(): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.FogExp2(0xaee4fa, 0.0072);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 1.38);
    hemi.position.set(0, 35, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff5d1, 2.45);
    this.sunLight.position.set(16, 28, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.target.position.copy(ROOM_CENTER);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.74);
    rim.position.set(-18, 14, -14);
    this.scene.add(rim);

    this.scene.add(createTwilightSunRig(new THREE.Vector3(24, 34, 18), true));
  }

  private initMeadowCourtyard(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, roughnessMap } = createGrassGridTextures(maxAnisotropy);
    this.disposableTextures.push(colorMap, roughnessMap);

    // 1. Grounded Sunny Meadow Plain + Limestone Courtyard Foundation
    const meadowPlain = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({
        color: 0x4d8c40,
        roughness: 0.94,
        metalness: 0.03,
      }),
    );
    meadowPlain.rotation.x = -Math.PI / 2;
    meadowPlain.position.y = COURTYARD_FLOOR_Y;
    meadowPlain.receiveShadow = true;
    this.scene.add(meadowPlain);

    const courtyardPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(11.6, 1.4, 20.6),
      new THREE.MeshStandardMaterial({
        color: 0xd6d3d1,
        roughness: 0.85,
        metalness: 0.06,
      }),
    );
    courtyardPlinth.position.set(0, COURTYARD_FLOOR_Y + 0.52, 0);
    courtyardPlinth.receiveShadow = true;
    this.scene.add(courtyardPlinth);

    // Limestone perimeter courtyard coping around the 8x17 keep (keeps water & plateau contained)
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xe7e5e4,
      roughness: 0.74,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xa8a29e,
      roughness: 0.68,
      metalness: 0.12,
    });

    const halfW = this.board.cols / 2; // 4.0
    const halfD = this.board.rows / 2; // 8.5

    const courtyardBorders: [number, number, number, number, number, number][] = [
      [0, -0.35, -halfD - 0.35, this.board.cols + 1.4, 1.35, 0.7], // North rim
      [0, -0.35, halfD + 0.35, this.board.cols + 1.4, 1.35, 0.7], // South rim
      [-halfW - 0.35, -0.35, 0, 0.7, 1.35, this.board.rows], // West rim
      [halfW + 0.35, -0.35, 0, 0.7, 1.35, this.board.rows], // East rim
    ];
    for (const [bx, by, bz, bw, bh, bd] of courtyardBorders) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), rimMat);
      wall.position.set(bx, by, bz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    // Four limestone courtyard corner pillars (framed nicely outside the playable 8x17 grid)
    const cornerOffsets: [number, number][] = [
      [-halfW - 0.55, -halfD - 0.55],
      [halfW + 0.55, -halfD - 0.55],
      [-halfW - 0.55, halfD + 0.55],
      [halfW + 0.55, halfD + 0.55],
    ];
    for (const [cx, cz] of cornerOffsets) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.35, 0.95), rimMat);
      pillar.position.set(cx, -0.1, cz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.2, 1.08), trimMat);
      cap.position.set(cx, 1.15, cz);
      cap.castShadow = true;
      this.scene.add(cap);
    }

    // 2. Partition 8x17 grid cells into grass terraces, outer lagoon water, recessed channel, and rail bay
    const grassCellsByElev = new Map<number, { x: number; z: number }[]>();
    const waterCells: { x: number; z: number; elev: number }[] = [];
    const channelCells: { x: number; z: number }[] = [];
    const railBayCells: { x: number; z: number }[] = [
      { ...this.board.platformStartNorth },
      { ...this.board.platformStartSouth },
    ];

    for (let z = 0; z < this.board.rows; z++) {
      for (let x = 0; x < this.board.cols; x++) {
        const kind = this.board.tiles[z][x];
        const elev = this.board.elevations[z][x];
        if (kind === 'platform-dock' || kind === 'press-tile') {
          continue; // Rendered as sunken mechanical dock bay + moving red barge
        } else if (kind === 'channel') {
          channelCells.push({ x, z });
        } else if (kind === 'water') {
          waterCells.push({ x, z, elev });
        } else {
          const list = grassCellsByElev.get(elev) ?? [];
          list.push({ x, z });
          grassCellsByElev.set(elev, list);
        }
      }
    }

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    // 3. Z-fighting-free Stepped Meadow Grass & Limestone Columns
    const capThickness = 0.14;
    const turfPalettes: Record<number, [number, number]> = {
      1: [0x65d46e, 0x4ade80],
      2: [0x84cc16, 0x65a30d],
      3: [0xa3e635, 0x84cc16],
      4: [0xd9f99d, 0xbef264],
    };
    const stoneTones: Record<number, number> = {
      1: 0xa8a29e,
      2: 0x948e88,
      3: 0x78716c,
      4: 0x68615c,
    };

    for (const [elev, coords] of grassCellsByElev.entries()) {
      if (coords.length === 0) continue;
      const bodyHeight = elev - COURTYARD_FLOOR_Y - capThickness - 0.004;

      const bodyInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.985, bodyHeight, 0.985),
        new THREE.MeshStandardMaterial({
          color: stoneTones[elev] ?? 0xa8a29e,
          roughness: 0.88,
          metalness: 0.06,
        }),
        coords.length,
      );
      bodyInst.castShadow = true;
      bodyInst.receiveShadow = true;

      const capInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.99, capThickness, 0.99),
        new THREE.MeshStandardMaterial({
          map: colorMap,
          roughnessMap,
          color: 0xffffff,
          roughness: 0.82,
          metalness: 0.03,
        }),
        coords.length,
      );
      capInst.castShadow = true;
      capInst.receiveShadow = true;

      const [evenHex, oddHex] = turfPalettes[elev] ?? [0x65d46e, 0x4ade80];

      coords.forEach((cell, idx) => {
        const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, COURTYARD_FLOOR_Y + bodyHeight / 2, w.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bodyInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(w.x, elev - capThickness / 2, w.z);
        dummy.updateMatrix();
        capInst.setMatrixAt(idx, dummy.matrix);

        tint.setHex((cell.x + cell.z) % 2 === 0 ? evenHex : oddHex);
        capInst.setColorAt(idx, tint);
      });

      bodyInst.instanceMatrix.needsUpdate = true;
      bodyInst.computeBoundingSphere();
      capInst.instanceMatrix.needsUpdate = true;
      if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
      capInst.computeBoundingSphere();

      this.scene.add(bodyInst);
      this.scene.add(capInst);
    }

    // 4. Outer Lagoon Shelves (-1, -2) & Shimmering Water Surface
    if (waterCells.length > 0) {
      const shelfGroups = new Map<number, { x: number; z: number }[]>();
      for (const wc of waterCells) {
        const arr = shelfGroups.get(wc.elev) ?? [];
        arr.push({ x: wc.x, z: wc.z });
        shelfGroups.set(wc.elev, arr);
      }

      for (const [elev, coords] of shelfGroups.entries()) {
        const shelfHeight = Math.max(0.25, elev - COURTYARD_FLOOR_Y);
        const shelfInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.99, shelfHeight, 0.99),
          new THREE.MeshStandardMaterial({
            color: elev === -1 ? 0x256380 : 0x16405c,
            roughness: 0.86,
            metalness: 0.08,
          }),
          coords.length,
        );
        shelfInst.receiveShadow = true;
        coords.forEach((cell, idx) => {
          const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
          dummy.position.set(w.x, COURTYARD_FLOOR_Y + shelfHeight / 2, w.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          shelfInst.setMatrixAt(idx, dummy.matrix);
        });
        shelfInst.instanceMatrix.needsUpdate = true;
        shelfInst.computeBoundingSphere();
        this.scene.add(shelfInst);
      }

      this.waterTex = createCourtyardWaterTexture(maxAnisotropy, false);
      this.disposableTextures.push(this.waterTex);

      const waterTopInst = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.995, 0.995),
        new THREE.MeshStandardMaterial({
          map: this.waterTex,
          color: 0xbae6fd,
          roughness: 0.14,
          metalness: 0.24,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        }),
        waterCells.length,
      );
      waterTopInst.receiveShadow = true;

      waterCells.forEach((cell, idx) => {
        const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, this.board.waterSurfaceY, w.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        waterTopInst.setMatrixAt(idx, dummy.matrix);
      });
      waterTopInst.instanceMatrix.needsUpdate = true;
      waterTopInst.computeBoundingSphere();
      this.scene.add(waterTopInst);
    }

    // 5. Recessed Water Channel (C4:C16 & D3:D4) blocking direct crossing
    if (channelCells.length > 0) {
      const bedHeight = 0.72;
      const canalBedInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.99, bedHeight, 0.99),
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.88,
          metalness: 0.1,
        }),
        channelCells.length,
      );
      canalBedInst.receiveShadow = true;

      // Subtle low stone curbing on channel floor edges to accentuate recessed trench
      const curbInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.96, 0.12, 0.96),
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.76,
          metalness: 0.14,
        }),
        channelCells.length,
      );
      curbInst.receiveShadow = true;

      channelCells.forEach((cell, idx) => {
        const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, COURTYARD_FLOOR_Y + bedHeight / 2, w.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        canalBedInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(w.x, COURTYARD_FLOOR_Y + bedHeight + 0.06, w.z);
        dummy.updateMatrix();
        curbInst.setMatrixAt(idx, dummy.matrix);
      });
      canalBedInst.instanceMatrix.needsUpdate = true;
      canalBedInst.computeBoundingSphere();
      curbInst.instanceMatrix.needsUpdate = true;
      curbInst.computeBoundingSphere();
      this.scene.add(canalBedInst);
      this.scene.add(curbInst);

      this.channelTex = createCourtyardWaterTexture(maxAnisotropy, true);
      this.disposableTextures.push(this.channelTex);

      const channelTopInst = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.995, 0.995),
        new THREE.MeshStandardMaterial({
          map: this.channelTex,
          color: 0x60a5fa,
          roughness: 0.16,
          metalness: 0.3,
          transparent: true,
          opacity: 0.84,
          depthWrite: false,
        }),
        channelCells.length,
      );
      channelTopInst.receiveShadow = true;

      channelCells.forEach((cell, idx) => {
        const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, this.board.channelSurfaceY, w.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        channelTopInst.setMatrixAt(idx, dummy.matrix);
      });
      channelTopInst.instanceMatrix.needsUpdate = true;
      channelTopInst.computeBoundingSphere();
      this.scene.add(channelTopInst);
    }

    // 6. Sunken Mechanical Rail Bay under C17:C18 (visible once barge departs west)
    const bayMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
      metalness: 0.35,
    });
    const railBarMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.35,
      metalness: 0.72,
    });
    for (const cell of railBayCells) {
      const w = levelTenGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
      const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(0.99, 1.35, 0.99), bayMat);
      bayFloor.position.set(w.x, COURTYARD_FLOOR_Y + 0.675, w.z);
      bayFloor.receiveShadow = true;
      this.scene.add(bayFloor);

      // Steel rail runners running East-West along the departure slot
      for (const rz of [-0.28, 0.28]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.09), railBarMat);
        rail.position.set(w.x, -0.21, w.z + rz);
        this.scene.add(rail);
      }
    }

    // 7. Animated 1x2 Red Transport Platform (starts at C17:C18, top flush at Y = 1.0)
    const redTex = createRedPlatformTexture(maxAnisotropy);
    this.disposableTextures.push(redTex);

    this.platformGroup = new THREE.Group();
    this.platformGroup.position.set(
      this.platformStartWorldCenter.x,
      0,
      this.platformStartWorldCenter.z,
    );

    const deckMat = new THREE.MeshStandardMaterial({
      map: redTex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.22,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.26, 1.96), deckMat);
    deck.position.set(0, 0.87, 0); // top sits cleanly at Y = 1.0
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.platformGroup.add(deck);

    // Underside dark steel pontoon carriage & brass corner rivets
    const carriage = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.24, 1.82),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.48,
        metalness: 0.55,
      }),
    );
    carriage.position.set(0, 0.62, 0);
    carriage.castShadow = true;
    this.platformGroup.add(carriage);

    const rivetMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.28,
      metalness: 0.78,
    });
    for (const [rx, rz] of [
      [-0.4, -0.88],
      [0.4, -0.88],
      [-0.4, 0.88],
      [0.4, 0.88],
    ]) {
      const rivet = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), rivetMat);
      rivet.position.set(rx, 1.01, rz);
      this.platformGroup.add(rivet);
    }

    // Glowing Crimson Press Tile Pad on the south half (C18 => local z = +0.5)
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.05, 0.84),
      new THREE.MeshStandardMaterial({
        color: 0x450a0a,
        roughness: 0.45,
        metalness: 0.4,
      }),
    );
    bezel.position.set(0, 1.01, 0.5);
    this.platformGroup.add(bezel);

    this.pressPadMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xdc2626,
      emissiveIntensity: 0.95,
      roughness: 0.26,
      metalness: 0.2,
    });
    this.pressPadMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.68), this.pressPadMat);
    this.pressPadMesh.position.set(0, 1.045, 0.5);
    this.pressPadMesh.castShadow = true;
    this.platformGroup.add(this.pressPadMesh);

    this.scene.add(this.platformGroup);

    // 8. Portal Entry Pad at H16 (6, 14, elev=2) & Directional Target Tile at C3 (1, 1, elev=1)
    const spawnElev = this.board.elevations[this.board.spawn.z][this.board.spawn.x];
    const spawnWorld = levelTenGridToWorld(
      this.board.spawn.x,
      this.board.spawn.z,
      this.board.cols,
      this.board.rows,
    );
    const spawnTex = createRunePadTexture('#84CC16', maxAnisotropy);
    this.disposableTextures.push(spawnTex);
    const spawnPad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshStandardMaterial({
        map: spawnTex,
        emissive: 0x84cc16,
        emissiveMap: spawnTex,
        emissiveIntensity: 0.72,
        roughness: 0.42,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    spawnPad.rotation.x = -Math.PI / 2;
    spawnPad.position.set(spawnWorld.x, spawnElev + 0.015, spawnWorld.z);
    this.scene.add(spawnPad);

    const goalElev = this.board.elevations[this.board.goalCoord.z][this.board.goalCoord.x];
    const goalWorld = levelTenGridToWorld(
      this.board.goalCoord.x,
      this.board.goalCoord.z,
      this.board.cols,
      this.board.rows,
    );

    const goalRecess = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.018, 0.94),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.72,
        metalness: 0.25,
      }),
    );
    goalRecess.position.set(goalWorld.x, goalElev + 0.009, goalWorld.z);
    goalRecess.receiveShadow = true;
    this.scene.add(goalRecess);

    const goalTex = createDirectionalTargetTexture(maxAnisotropy);
    this.disposableTextures.push(goalTex);
    this.goalPadMat = new THREE.MeshStandardMaterial({
      map: goalTex,
      emissive: 0x84cc16,
      emissiveMap: goalTex,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.goalPadGroup = new THREE.Group();
    this.goalPadGroup.position.set(goalWorld.x, goalElev, goalWorld.z);

    const padPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.045, 0.84),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        metalness: 0.35,
      }),
    );
    padPlate.position.y = 0.0225;
    padPlate.castShadow = true;
    padPlate.receiveShadow = true;
    this.goalPadGroup.add(padPlate);

    const goalPad = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82), this.goalPadMat);
    goalPad.rotation.x = -Math.PI / 2;
    goalPad.position.y = 0.047;
    this.goalPadGroup.add(goalPad);
    this.scene.add(this.goalPadGroup);

    // Circular 1.0-second press progress track & 36-segment lime-gold charge ring around C3
    const ringTrack = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.64, 48),
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    ringTrack.rotation.x = -Math.PI / 2;
    ringTrack.position.set(goalWorld.x, goalElev + 0.062, goalWorld.z);
    this.scene.add(ringTrack);

    this.goalRingMat = new THREE.MeshStandardMaterial({
      color: 0xd9f99d,
      emissive: 0x84cc16,
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const fullCircle = Math.PI * 2;
    const segArc = fullCircle / GOAL_RING_SEGMENT_COUNT;
    this.goalRingSegments = [];
    for (let i = 0; i < GOAL_RING_SEGMENT_COUNT; i++) {
      // Sweeps clockwise from North (12 o'clock = PI/2)
      const thetaStart = Math.PI / 2 - (i + 1) * segArc;
      const segGeo = new THREE.RingGeometry(0.528, 0.632, 2, 1, thetaStart, segArc * 0.86);
      const segMesh = new THREE.Mesh(segGeo, this.goalRingMat);
      segMesh.rotation.x = -Math.PI / 2;
      segMesh.position.set(goalWorld.x, goalElev + 0.068, goalWorld.z);
      segMesh.visible = false;
      this.scene.add(segMesh);
      this.goalRingSegments.push(segMesh);
    }

    this.goalCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: 0xd9f99d,
        emissive: 0x84cc16,
        emissiveIntensity: 1.35,
        roughness: 0.18,
        metalness: 0.35,
      }),
    );
    this.goalCrystal.position.set(goalWorld.x, goalElev + 1.32, goalWorld.z);
    this.goalCrystal.castShadow = true;
    this.scene.add(this.goalCrystal);
  }

  private initPlayerRig(initialSkin: HubPlayerSkin): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelTenGridToWorld(
      this.gridX,
      this.gridZ,
      this.board.cols,
      this.board.rows,
    );
    const startY = this.board.elevations[this.gridZ][this.gridX];

    this.rollPivot = new THREE.Group();
    this.rollPivot.position.set(startWorld.x, startY, startWorld.z);

    this.cubeGroup = new THREE.Group();
    this.cubeGroup.position.set(0, 0.5, 0);

    this.basaltSkinGroup = createPlayerCubeGroup();
    this.cubeGroup.add(this.basaltSkinGroup);

    const dice = createLambertDiceMesh(maxAnisotropy);
    this.diceSkinMesh = dice.mesh;
    this.disposableTextures.push(...dice.textures);
    this.cubeGroup.add(this.diceSkinMesh);

    const brain = createHubBrainCubeMesh(maxAnisotropy);
    this.brainSkinMesh = brain.mesh;
    this.disposableTextures.push(...brain.textures);
    this.cubeGroup.add(this.brainSkinMesh);

    const honeycomb = createHubHoneycombCubeMesh(maxAnisotropy);
    this.honeycombSkinMesh = honeycomb.mesh;
    this.disposableTextures.push(...honeycomb.textures);
    this.cubeGroup.add(this.honeycombSkinMesh);

    const butterfly = createHubButterflyCubeMesh(maxAnisotropy);
    this.butterflySkinMesh = butterfly.mesh;
    this.disposableTextures.push(...butterfly.textures);
    this.cubeGroup.add(this.butterflySkinMesh);

    const weimar = createHubWeimarTextileCubeMesh(maxAnisotropy);
    this.weimarSkinMesh = weimar.mesh;
    this.disposableTextures.push(...weimar.textures);
    this.cubeGroup.add(this.weimarSkinMesh);

    const zenith = createHubTwilightZenithCubeMesh(maxAnisotropy);
    this.zenithSkinMesh = zenith.mesh;
    this.disposableTextures.push(...zenith.textures);
    this.cubeGroup.add(this.zenithSkinMesh);

    this.setPlayerSkin(initialSkin);

    this.rollPivot.add(this.cubeGroup);
    this.scene.add(this.rollPivot);

    const shadowTex = createContactShadowTexture();
    this.disposableTextures.push(shadowTex);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, startY + 0.025, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 260);
    this.applySphericalCameraPose();
  }

  private applySphericalCameraPose(): void {
    const sinPhi = Math.sin(this.currentPhi);
    const ox = this.currentRadius * sinPhi * Math.sin(this.currentTheta);
    const oy = this.currentRadius * Math.cos(this.currentPhi);
    const oz = this.currentRadius * sinPhi * Math.cos(this.currentTheta);

    this.camera.position.set(ROOM_CENTER.x + ox, ROOM_CENTER.y + oy, ROOM_CENTER.z + oz);
    this.camera.lookAt(ROOM_CENTER);
  }

  private attachEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('auxclick', this.handleAuxClick);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleAuxClick = (e: MouseEvent): void => {
    if (e.button === 1) e.preventDefault();
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 1) e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.paused || this.disposed) return;
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    if (e.button === 1 || e.button === 2) e.preventDefault();

    this.activeOrbitDrag = {
      pointerId: e.pointerId,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
    };
    this.renderer.domElement.style.cursor = 'grabbing';
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.activeOrbitDrag || e.pointerId !== this.activeOrbitDrag.pointerId) return;
    const dx = e.clientX - this.activeOrbitDrag.lastClientX;
    const dy = e.clientY - this.activeOrbitDrag.lastClientY;
    this.activeOrbitDrag.lastClientX = e.clientX;
    this.activeOrbitDrag.lastClientY = e.clientY;

    this.desiredTheta -= dx * 0.0075;
    this.desiredPhi = THREE.MathUtils.clamp(
      this.desiredPhi - dy * 0.0075,
      MIN_ORBIT_PHI,
      MAX_ORBIT_PHI,
    );
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.activeOrbitDrag || e.pointerId !== this.activeOrbitDrag.pointerId) return;
    this.activeOrbitDrag = null;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused || this.disposed) return;
    e.preventDefault();
    const delta = THREE.MathUtils.clamp(e.deltaY, -180, 180);
    const factor = 1 + delta * 0.0012;
    this.desiredRadius = THREE.MathUtils.clamp(
      this.desiredRadius * factor,
      MIN_ORBIT_RADIUS,
      MAX_ORBIT_RADIUS,
    );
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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  resetCameraView(): void {
    this.desiredTheta = DEFAULT_ORBIT_THETA;
    this.desiredPhi = DEFAULT_ORBIT_PHI;
    this.desiredRadius = DEFAULT_ORBIT_RADIUS;
  }

  setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  setPlayerSkin(skin: HubPlayerSkin): void {
    this.basaltSkinGroup.visible = skin === 'basalt';
    this.diceSkinMesh.visible = skin === 'mahjong-dice';
    this.brainSkinMesh.visible = skin === 'halloween-brain';
    this.honeycombSkinMesh.visible = skin === 'golden-honeycomb';
    this.butterflySkinMesh.visible = skin === 'butterfly';
    this.weimarSkinMesh.visible = skin === 'weimar-textile';
    this.zenithSkinMesh.visible = skin === 'twilight-zenith';
  }

  setCanClimbOneUnit(enabled: boolean): void {
    this.canClimbOneUnit = enabled;
  }

  private resolveScreenDirection(inputDir: CardinalDirection): CardinalDirection {
    const sinT = Math.sin(this.currentTheta);
    const cosT = Math.cos(this.currentTheta);
    let vx = 0;
    let vz = 0;
    if (inputDir === 'north') {
      vx = -sinT;
      vz = -cosT;
    } else if (inputDir === 'south') {
      vx = sinT;
      vz = cosT;
    } else if (inputDir === 'east') {
      vx = cosT;
      vz = -sinT;
    } else {
      vx = -cosT;
      vz = sinT;
    }
    if (Math.abs(vx) >= Math.abs(vz)) {
      return vx >= 0 ? 'east' : 'west';
    }
    return vz >= 0 ? 'south' : 'north';
  }

  setHeldDirection(dir: CardinalDirection | null): void {
    this.heldDir = dir;
  }

  requestStep(inputDir: CardinalDirection): void {
    if (this.paused || this.disposed || this.completed || this.isInputBusy()) return;
    const worldDir = this.resolveScreenDirection(inputDir);
    if (this.isRolling) {
      this.bufferedDir = worldDir;
      return;
    }
    this.tryBeginRoll(worldDir);
  }

  private isInputBusy(): boolean {
    return (
      this.isSlidingBack ||
      this.platformState === 'moving-west' ||
      this.platformState === 'moving-north' ||
      this.platformState === 'disembarking'
    );
  }

  private isWalkableCell(x: number, z: number): { walkable: boolean; elev: number; reason: string } {
    if (x < 0 || x >= this.board.cols || z < 0 || z >= this.board.rows) {
      return { walkable: false, elev: 0, reason: 'Courtyard parapet edge' };
    }

    // Platform docked at C17:C18 initially
    if (
      (x === this.board.platformStartNorth.x && z === this.board.platformStartNorth.z) ||
      (x === this.board.platformStartSouth.x && z === this.board.platformStartSouth.z)
    ) {
      if (this.platformState === 'docked-start') {
        return { walkable: true, elev: 1, reason: '' };
      }
      return {
        walkable: false,
        elev: -1,
        reason: 'Transport bay empty — press Reset (R) to recall barge',
      };
    }

    // Platform docked at B4:B5 after ferry ride
    if (
      this.platformState === 'docked-island' &&
      ((x === this.board.platformDockNorth.x && z === this.board.platformDockNorth.z) ||
        (x === this.board.platformDockSouth.x && z === this.board.platformDockSouth.z))
    ) {
      return { walkable: true, elev: 1, reason: '' };
    }

    const kind = this.board.tiles[z][x];
    if (kind === 'channel') {
      return {
        walkable: false,
        elev: -1,
        reason: 'Recessed water channel — ride the red platform at C18 around column B',
      };
    }
    if (kind === 'water') {
      return {
        walkable: false,
        elev: this.board.elevations[z][x],
        reason: 'Deep lagoon water — ride the red platform at C18',
      };
    }

    return { walkable: true, elev: this.board.elevations[z][x], reason: '' };
  }

  private getCurrentElevation(): number {
    if (
      this.platformState === 'docked-island' &&
      ((this.gridX === this.board.platformDockNorth.x &&
        this.gridZ === this.board.platformDockNorth.z) ||
        (this.gridX === this.board.platformDockSouth.x &&
          this.gridZ === this.board.platformDockSouth.z))
    ) {
      return 1;
    }
    return this.board.elevations[this.gridZ][this.gridX];
  }

  resetBoard(): void {
    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.heldDir = null;
    this.rollProgress = 0;
    this.bumpTimer = 0;
    this.isSlidingBack = false;
    this.slideBackProgress = 0;
    this.isPressingGoal = false;
    this.goalPressElapsed = 0;
    this.goalPadDepress = 0;
    this.lastGoalEmitBucket = -1;

    this.platformState = 'docked-start';
    this.platformAnim = 0;
    this.platformPressDepress = 0;
    this.disembarkStepsRemaining = 0;

    this.platformGroup.position.set(
      this.platformStartWorldCenter.x,
      0,
      this.platformStartWorldCenter.z,
    );
    this.pressPadMesh.position.y = 1.045;
    this.pressPadMat.color.setHex(0xf87171);
    this.pressPadMat.emissive.setHex(0xdc2626);
    this.pressPadMat.emissiveIntensity = 0.95;

    const goalElev = this.board.elevations[this.board.goalCoord.z][this.board.goalCoord.x];
    this.goalPadGroup.position.y = goalElev;
    this.goalPadMat.emissive.setHex(0x84cc16);
    this.goalPadMat.emissiveIntensity = 0.75;
    for (const seg of this.goalRingSegments) {
      seg.visible = false;
    }
    this.goalCrystal.visible = true;

    this.gridX = this.board.spawn.x;
    this.gridZ = this.board.spawn.z;
    this.moves = 0;
    this.completed = false;

    const startElev = this.board.elevations[this.gridZ][this.gridX];
    this.rollStartY = startElev;
    this.rollEndY = startElev;

    this.accumulatedQuat.identity();
    const w = levelTenGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(w.x, startElev, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, startElev + 0.025, w.z);
    this.contactShadow.scale.set(1, 1, 1);

    this.sound.playStepImpact();
    this.emitState();
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const delta = DIRECTION_DELTAS[dir];
    const nextX = this.gridX + delta.dx;
    const nextZ = this.gridZ + delta.dz;

    const check = this.isWalkableCell(nextX, nextZ);
    if (!check.walkable) {
      this.triggerBump(delta.dx, delta.dz, check.reason);
      return;
    }

    const currentElev = this.getCurrentElevation();
    const nextElev = check.elev;
    const deltaY = nextElev - currentElev;

    if (!this.canClimbOneUnit && deltaY > 0.05) {
      this.triggerBump(
        delta.dx,
        delta.dz,
        'Climb ability locked — clear Level 01 (Roll the Dice) first',
      );
      return;
    }

    if (Math.abs(deltaY) > 1.05) {
      this.triggerBump(delta.dx, delta.dz, 'Terrace cliff too steep (max 1-unit climb)');
      return;
    }

    this.beginCubeRollStep(dir, nextX, nextZ, currentElev, nextElev);
  }

  private beginCubeRollStep(
    dir: CardinalDirection,
    nextX: number,
    nextZ: number,
    currentElev: number,
    nextElev: number,
  ): void {
    // Stepping off C3 early cancels the 1-second target press charge
    if (this.isPressingGoal) {
      this.isPressingGoal = false;
      this.goalPressElapsed = 0;
      this.lastGoalEmitBucket = -1;
      this.emitState();
    }

    const delta = DIRECTION_DELTAS[dir];
    this.isRolling = true;
    this.rollDir = dir;
    this.rollProgress = 0;
    this.rollStartY = currentElev;
    this.rollEndY = nextElev;

    const currentWorld = levelTenGridToWorld(
      this.gridX,
      this.gridZ,
      this.board.cols,
      this.board.rows,
    );
    const pivotX = currentWorld.x + delta.dx * 0.5;
    const pivotZ = currentWorld.z + delta.dz * 0.5;
    const pivotY = currentElev;

    this.rollPivot.position.set(pivotX, pivotY, pivotZ);
    this.rollPivot.quaternion.identity();
    this.cubeGroup.position.set(-delta.dx * 0.5, 0.5, -delta.dz * 0.5);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);

    if (dir === 'east') {
      this.rollAxis.set(0, 0, 1);
      this.rollTargetAngle = -Math.PI / 2;
    } else if (dir === 'west') {
      this.rollAxis.set(0, 0, 1);
      this.rollTargetAngle = Math.PI / 2;
    } else if (dir === 'north') {
      this.rollAxis.set(1, 0, 0);
      this.rollTargetAngle = -Math.PI / 2;
    } else {
      this.rollAxis.set(1, 0, 0);
      this.rollTargetAngle = Math.PI / 2;
    }

    // Apply 0.6x climbing speed multiplier strictly when climbing upward
    this.currentRollDuration =
      this.rollEndY > this.rollStartY + 0.05 ? CLIMB_DURATION : ROLL_DURATION;
    this.gridX = nextX;
    this.gridZ = nextZ;
  }

  private triggerBump(
    dx: number,
    dz: number,
    message: string,
    duration = 0.16,
    amplitude = 0.12,
    hop = 0,
  ): void {
    this.bumpDuration = duration;
    this.bumpTimer = duration;
    this.bumpAmplitude = amplitude;
    this.bumpHop = hop;
    this.bumpDirVec.set(dx, 0, dz);
    this.bufferedDir = null;
    this.sound.playBlockedBump();
    this.callbacks.onHintNotice(message);
  }

  private completeRoll(): void {
    if (!this.rollDir) return;
    const landedDir = this.rollDir;
    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat).normalize();

    const landedWorld = levelTenGridToWorld(
      this.gridX,
      this.gridZ,
      this.board.cols,
      this.board.rows,
    );
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(landedWorld.x, this.rollEndY, landedWorld.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(landedWorld.x, this.rollEndY + 0.025, landedWorld.z);
    this.contactShadow.scale.set(1, 1, 1);

    this.isRolling = false;
    this.rollDir = null;
    this.rollProgress = 0;

    // If disembarking off the docked barge onto B3, chain remaining automatic north step
    if (this.platformState === 'disembarking') {
      this.disembarkStepsRemaining -= 1;
      if (this.disembarkStepsRemaining > 0) {
        this.sound.playStepImpact();
        this.emitState();
        this.beginCubeRollStep('north', this.gridX, this.gridZ - 1, 1, 1);
        return;
      }

      this.platformState = 'docked-island';
      this.sound.playStepImpact();
      this.callbacks.onHintNotice(
        'Docked at B3! Enter C3 from the north (B3 → B2 → C2 → C3) and stand for 1s.',
      );
      this.emitState();
      return;
    }

    this.moves += 1;

    // Trigger automated west-then-north ride when stepping onto C18 press tile
    if (
      this.platformState === 'docked-start' &&
      this.gridX === this.board.platformStartSouth.x &&
      this.gridZ === this.board.platformStartSouth.z
    ) {
      this.platformState = 'moving-west';
      this.platformAnim = 0;
      this.bufferedDir = null;
      this.heldDir = null;
      this.pressPadMat.color.setHex(0xfbbf24);
      this.pressPadMat.emissive.setHex(0xf59e0b);
      this.pressPadMat.emissiveIntensity = 1.45;
      this.sound.playPortalChime(1);
      this.callbacks.onHintNotice('Press tile activated — gliding west to column B, then north to B3!');
      this.emitState();
      return;
    }

    // Reworked Target Tile C3 behavior:
    // - Entering from any non-north direction (e.g., East from B3) slides cube straight back west to B3
    // - Entering from north (moving south C2 -> C3) starts a 1.0s stand-to-charge target press
    if (this.gridX === this.board.goalCoord.x && this.gridZ === this.board.goalCoord.z) {
      if (landedDir !== 'south') {
        const backW = levelTenGridToWorld(
          this.board.disembarkCoord.x,
          this.board.disembarkCoord.z,
          this.board.cols,
          this.board.rows,
        );
        this.isSlidingBack = true;
        this.slideBackProgress = 0;
        this.slideBackFromWorld.set(landedWorld.x, this.rollEndY, landedWorld.z);
        this.slideBackToWorld.set(backW.x, this.rollEndY, backW.z);
        this.bufferedDir = null;
        this.heldDir = null;
        this.sound.playBlockedBump();
        this.callbacks.onHintNotice(
          'C3 slid you back west to B3 — approach C3 from the north (C2 → C3) and stand for 1s!',
        );
        this.emitState();
        return;
      }

      this.isPressingGoal = true;
      this.goalPressElapsed = 0;
      this.lastGoalEmitBucket = 0;
      this.bufferedDir = null;
      this.sound.playStepImpact();
      this.callbacks.onHintNotice('Pressing target C3 — hold position for 1.0s to finish!');
      this.emitState();
      return;
    }

    this.sound.playStepImpact();
    this.emitState();

    if (!this.completed) {
      const nextQueued =
        this.bufferedDir ?? (this.heldDir ? this.resolveScreenDirection(this.heldDir) : null);
      this.bufferedDir = null;
      if (nextQueued) {
        this.tryBeginRoll(nextQueued);
      }
    }
  }

  private emitState(): void {
    const goalPressProgress = this.completed
      ? 1
      : this.isPressingGoal
        ? Math.min(1, this.goalPressElapsed / GOAL_PRESS_DURATION)
        : 0;
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      elevation: this.getCurrentElevation(),
      moves: this.moves,
      platformState: this.platformState,
      goalPressProgress,
      isSlidingBack: this.isSlidingBack,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    // 1. Animate press tile pad depression
    const pressTarget = this.platformState === 'docked-start' ? 0 : 1;
    if (Math.abs(this.platformPressDepress - pressTarget) > 0.002) {
      this.platformPressDepress = THREE.MathUtils.damp(
        this.platformPressDepress,
        pressTarget,
        14,
        delta,
      );
      this.pressPadMesh.position.y = THREE.MathUtils.lerp(1.045, 1.015, this.platformPressDepress);
    }

    // 2. Automated west -> north barge ride & disembark sequence
    if (this.platformState === 'moving-west') {
      this.platformAnim = Math.min(1, this.platformAnim + delta / WEST_GLIDE_DURATION);
      const eased =
        this.platformAnim < 0.5
          ? 2 * this.platformAnim * this.platformAnim
          : 1 - Math.pow(-2 * this.platformAnim + 2, 2) / 2;

      const cx = THREE.MathUtils.lerp(
        this.platformStartWorldCenter.x,
        this.platformWestWorldCenter.x,
        eased,
      );
      const cz = this.platformStartWorldCenter.z;
      this.platformGroup.position.set(cx, 0, cz);

      // Passenger cube rides on south half (local z = +0.5)
      this.rollPivot.position.set(cx, 1, cz + 0.5);
      this.contactShadow.position.set(cx, 1.025, cz + 0.5);

      if (this.platformAnim >= 1) {
        this.gridX = this.board.platformDockSouth.x;
        this.gridZ = this.board.platformStartSouth.z;
        this.platformState = 'moving-north';
        this.platformAnim = 0;
        this.sound.playStepImpact();
        this.emitState();
      }
    } else if (this.platformState === 'moving-north') {
      this.platformAnim = Math.min(1, this.platformAnim + delta / NORTH_GLIDE_DURATION);
      const eased =
        this.platformAnim < 0.5
          ? 4 * this.platformAnim * this.platformAnim * this.platformAnim
          : 1 - Math.pow(-2 * this.platformAnim + 2, 3) / 2;

      const cx = this.platformDockWorldCenter.x;
      const cz = THREE.MathUtils.lerp(
        this.platformWestWorldCenter.z,
        this.platformDockWorldCenter.z,
        eased,
      );
      this.platformGroup.position.set(cx, 0, cz);

      this.rollPivot.position.set(cx, 1, cz + 0.5);
      this.contactShadow.position.set(cx, 1.025, cz + 0.5);

      if (this.platformAnim >= 1) {
        this.gridX = this.board.platformDockSouth.x; // B5 (0, 3)
        this.gridZ = this.board.platformDockSouth.z;
        this.platformState = 'disembarking';
        this.disembarkStepsRemaining = 2; // B5 -> B4 -> B3
        this.beginCubeRollStep('north', this.gridX, this.gridZ - 1, 1, 1);
        this.emitState();
      }
    }

    // 3. Rolling cube kinematics / straight C3 -> B3 slide-back / bump recoil
    if (this.isRolling && this.rollDir) {
      this.rollProgress += delta / this.currentRollDuration;
      const t = Math.min(this.rollProgress, 1);
      const eased = 1 - Math.pow(1 - t, 2);

      this.rollPivot.quaternion.setFromAxisAngle(this.rollAxis, this.rollTargetAngle * eased);
      const dElev = this.rollEndY - this.rollStartY;
      this.rollPivot.position.y = this.rollStartY + dElev * eased;

      const dirVec = DIRECTION_DELTAS[this.rollDir];
      const wCenter = levelTenGridToWorld(
        this.gridX,
        this.gridZ,
        this.board.cols,
        this.board.rows,
      );
      const prevWorld = {
        x: wCenter.x - dirVec.dx,
        z: wCenter.z - dirVec.dz,
      };
      this.contactShadow.position.set(
        THREE.MathUtils.lerp(prevWorld.x, wCenter.x, eased),
        this.rollStartY + dElev * eased + 0.025,
        THREE.MathUtils.lerp(prevWorld.z, wCenter.z, eased),
      );
      const lift = Math.sin(eased * Math.PI);
      this.contactShadow.scale.set(1 + lift * 0.14, 1 + lift * 0.14, 1);

      if (t >= 1) {
        this.completeRoll();
      }
    } else if (this.isSlidingBack) {
      this.slideBackProgress = Math.min(1, this.slideBackProgress + delta / SLIDE_BACK_DURATION);
      const eased = 1 - Math.pow(1 - this.slideBackProgress, 2);
      const sx = THREE.MathUtils.lerp(this.slideBackFromWorld.x, this.slideBackToWorld.x, eased);
      const sz = THREE.MathUtils.lerp(this.slideBackFromWorld.z, this.slideBackToWorld.z, eased);
      const sy = this.slideBackFromWorld.y;
      this.rollPivot.position.set(sx, sy, sz);
      this.contactShadow.position.set(sx, sy + 0.025, sz);

      if (this.slideBackProgress >= 1) {
        this.isSlidingBack = false;
        this.slideBackProgress = 0;
        this.gridX = this.board.disembarkCoord.x;
        this.gridZ = this.board.disembarkCoord.z;
        this.rollStartY = sy;
        this.rollEndY = sy;
        this.sound.playStepImpact();
        this.emitState();
      }
    } else if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - delta);
      const phase = (this.bumpTimer / this.bumpDuration) * Math.PI;
      const wave = Math.sin(phase) * this.bumpAmplitude;
      const hop = Math.sin(phase) * this.bumpHop;
      const w = levelTenGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
      const elev = this.getCurrentElevation();
      this.rollPivot.position.set(
        w.x + this.bumpDirVec.x * wave,
        elev + hop,
        w.z + this.bumpDirVec.z * wave,
      );
      this.contactShadow.position.set(
        w.x + this.bumpDirVec.x * wave,
        elev + 0.025,
        w.z + this.bumpDirVec.z * wave,
      );
      if (this.bumpTimer === 0) {
        this.rollPivot.position.set(w.x, elev, w.z);
        this.contactShadow.position.set(w.x, elev + 0.025, w.z);
      }
    }

    // 4. 1.0-second Target C3 stand-to-charge timer, pad depression, and radial progress ring
    if (this.isPressingGoal && !this.isRolling && !this.completed) {
      this.goalPressElapsed = Math.min(GOAL_PRESS_DURATION, this.goalPressElapsed + delta);
      const ratio = this.goalPressElapsed / GOAL_PRESS_DURATION;
      const bucket = Math.floor(ratio * 20);
      if (bucket !== this.lastGoalEmitBucket || ratio >= 1) {
        this.lastGoalEmitBucket = bucket;
        this.emitState();
      }
      if (this.goalPressElapsed >= GOAL_PRESS_DURATION) {
        this.completed = true;
        this.isPressingGoal = false;
        this.bufferedDir = null;
        this.heldDir = null;
        this.goalPadMat.emissive.setHex(0xbef264);
        this.goalPadMat.emissiveIntensity = 1.35;
        this.goalCrystal.visible = false;
        this.sound.playPortalChime(4);
        this.callbacks.onHintNotice('Clover Citadel sealed from the north!');
        this.emitState();
      }
    }

    const goalElev = this.board.elevations[this.board.goalCoord.z][this.board.goalCoord.x];
    const chargeRatio = this.completed
      ? 1
      : this.isPressingGoal
        ? Math.min(1, this.goalPressElapsed / GOAL_PRESS_DURATION)
        : 0;

    if (Math.abs(this.goalPadDepress - chargeRatio) > 0.002) {
      this.goalPadDepress = THREE.MathUtils.damp(this.goalPadDepress, chargeRatio, 14, delta);
      this.goalPadGroup.position.y = goalElev - this.goalPadDepress * 0.036;
      if (
        !this.isRolling &&
        !this.isSlidingBack &&
        this.gridX === this.board.goalCoord.x &&
        this.gridZ === this.board.goalCoord.z
      ) {
        this.rollPivot.position.y = goalElev - this.goalPadDepress * 0.036;
      }
    }

    const activeSegments = this.completed
      ? GOAL_RING_SEGMENT_COUNT
      : this.isPressingGoal
        ? Math.ceil(chargeRatio * GOAL_RING_SEGMENT_COUNT)
        : 0;
    for (let i = 0; i < this.goalRingSegments.length; i++) {
      this.goalRingSegments[i].visible = i < activeSegments;
    }
    this.goalRingMat.emissiveIntensity = 1.15 + chargeRatio * 0.75;

    // 5. Flow lagoon & recessed channel water ripples
    if (this.waterTex) {
      this.waterTex.offset.y = (elapsed * 0.16) % 1;
      this.waterTex.offset.x = Math.sin(elapsed * 0.55) * 0.03;
    }
    if (this.channelTex) {
      this.channelTex.offset.y = (elapsed * 0.24) % 1;
    }

    // 6. Floating goal crystal at C3
    if (this.goalCrystal.visible) {
      this.goalCrystal.rotation.y = elapsed * (1.65 + chargeRatio * 5.2);
      this.goalCrystal.position.y =
        goalElev + 1.32 - chargeRatio * 0.3 + Math.sin(elapsed * 2.4) * 0.12 * (1 - chargeRatio * 0.5);
      this.goalPadMat.emissiveIntensity = 0.72 + chargeRatio * 0.55 + Math.sin(elapsed * 3.0) * 0.2;
    }

    // 7. Damp room-centered spherical camera orbit
    this.currentTheta = THREE.MathUtils.damp(this.currentTheta, this.desiredTheta, 10, delta);
    this.currentPhi = THREE.MathUtils.damp(this.currentPhi, this.desiredPhi, 10, delta);
    this.currentRadius = THREE.MathUtils.damp(this.currentRadius, this.desiredRadius, 8.5, delta);
    this.applySphericalCameraPose();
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
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('auxclick', this.handleAuxClick);
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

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
