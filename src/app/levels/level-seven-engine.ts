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
  buildLevelSevenBoard,
  LevelSevenBoardData,
  levelSevenGridToWorld,
} from './level-seven-data';

export interface LevelSevenCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    moves: number;
    bridgeExtended: boolean;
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

const ROOM_CENTER = new THREE.Vector3(0, 0.5, 0);
const DEFAULT_ORBIT_THETA = 0.54;
const DEFAULT_ORBIT_PHI = 0.96;
const DEFAULT_ORBIT_RADIUS = 23.5;
const MIN_ORBIT_RADIUS = 10.5;
const MAX_ORBIT_RADIUS = 38.0;
const MIN_ORBIT_PHI = 0.24;
const MAX_ORBIT_PHI = 1.46;
const ROLL_DURATION = 0.145;

function createRiverWaterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 256;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#2563eb');
    grad.addColorStop(0.25, '#3b82f6');
    grad.addColorStop(0.5, '#60a5fa');
    grad.addColorStop(0.75, '#3b82f6');
    grad.addColorStop(1, '#2563eb');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle sunlit flowing water streaks
    let seed = 7719;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 95; i++) {
      const x = 18 + rand() * (width - 36);
      const y = rand() * height;
      const len = 28 + rand() * 58;
      const w = 2 + rand() * 3.5;
      ctx.fillStyle =
        rand() > 0.35 ? 'rgba(191, 219, 254, 0.34)' : 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(x, y, w, len);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRiverBedTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(0, 0, size, size);

    let seed = 3191;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 420; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 2 + rand() * 6;
      const roll = rand();
      ctx.fillStyle =
        roll < 0.4
          ? 'rgba(15, 23, 42, 0.42)'
          : roll < 0.78
            ? 'rgba(51, 65, 85, 0.45)'
            : 'rgba(100, 116, 139, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.2, r * 0.85, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7.5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRedBridgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, width, height);

    // Metallic safety border
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(0, 0, width, 24);
    ctx.fillRect(0, height - 24, width, 24);

    // Plank / tread seams
    ctx.fillStyle = 'rgba(69, 10, 10, 0.45)';
    for (let x = 0; x < width; x += 32) {
      ctx.fillRect(x, 24, 3, height - 48);
    }

    // Subtle ivory chevrons pointing West (crossing direction)
    ctx.strokeStyle = 'rgba(254, 226, 226, 0.42)';
    ctx.lineWidth = 6;
    for (let x = 96; x < width - 48; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x + 26, height * 0.32);
      ctx.lineTo(x, height * 0.5);
      ctx.lineTo(x + 26, height * 0.68);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export class LevelSevenEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelSevenCallbacks;
  private readonly board: LevelSevenBoardData = buildLevelSevenBoard();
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
  private bridgeExtended = false;
  private bridgeAnim = 0;
  private switchDepressAnim = 0;
  private completed = false;
  private canClimbOneUnit = false;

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
  private rollStartY = 0;
  private rollEndY = 0;
  private bufferedDir: CardinalDirection | null = null;
  private heldDir: CardinalDirection | null = null;

  private bumpTimer = 0;
  private bumpDirVec = new THREE.Vector3();

  // Interactive level visuals
  private waterTex!: THREE.CanvasTexture;
  private bridgeLeafGroup!: THREE.Group;
  private bridgeCapMesh!: THREE.Mesh;
  private switchPlateMesh!: THREE.Mesh;
  private switchMat!: THREE.MeshStandardMaterial;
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
    callbacks: LevelSevenCallbacks,
  ) {
    this.container = container;
    this.canClimbOneUnit = initialCanClimb;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initBoardGeometry();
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
    const skyColor = new THREE.Color(0x87ceeb);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x9be0fb, 0.0085);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 1.35);
    hemi.position.set(0, 35, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff4cc, 2.45);
    this.sunLight.position.set(16, 26, 12);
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
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.72);
    rim.position.set(-18, 14, -16);
    this.scene.add(rim);

    this.scene.add(createTwilightSunRig(new THREE.Vector3(24, 34, 18), true));
  }

  private initBoardGeometry(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Distant sunlit meadow basin so the 15x15 island stays naturally grounded
    const meadowHorizon = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.94, metalness: 0.04 }),
    );
    meadowHorizon.rotation.x = -Math.PI / 2;
    meadowHorizon.position.y = -2.4;
    meadowHorizon.receiveShadow = true;
    this.scene.add(meadowHorizon);

    // Outer stone foundation apron
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(16.6, 1.5, 16.6),
      new THREE.MeshStandardMaterial({ color: 0x2e5e2b, roughness: 0.9, metalness: 0.05 }),
    );
    foundation.position.y = -1.65;
    foundation.receiveShadow = true;
    this.scene.add(foundation);

    // 2. Grass Grid Texture shared across West (2u wide) and East (11u wide) bank slabs
    const { colorMap, roughnessMap } = createGrassGridTextures(maxAnisotropy);
    colorMap.repeat.set(3, 3);
    roughnessMap.repeat.set(3, 3);
    this.disposableTextures.push(colorMap, roughnessMap);

    // Build West Bank (cols 0..1 -> world x=-7..-6, width 2, depth 15) & East Bank (cols 4..14 -> world x=-3..+7, width 11, depth 15)
    // Top surfaces sit cleanly at y = 0; river recess sits 0.65u lower at y = -0.65
    const bankGeoWest = new THREE.BoxGeometry(2, 0.9, 15);
    const westMat = new THREE.MeshStandardMaterial({
      map: this.createRepeatedGrassSlice(2 / 15, 1, colorMap),
      roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
    });
    const westBank = new THREE.Mesh(bankGeoWest, westMat);
    westBank.position.set(-6.5, -0.45, 0);
    westBank.receiveShadow = true;
    westBank.castShadow = true;
    this.scene.add(westBank);

    const bankGeoEast = new THREE.BoxGeometry(11, 0.9, 15);
    const eastMat = new THREE.MeshStandardMaterial({
      map: this.createRepeatedGrassSlice(11 / 15, 1, colorMap),
      roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
    });
    const eastBank = new THREE.Mesh(bankGeoEast, eastMat);
    eastBank.position.set(2.0, -0.45, 0);
    eastBank.receiveShadow = true;
    eastBank.castShadow = true;
    this.scene.add(eastBank);

    // Stone retaining walls lining the 0.65u riverbanks along x = -5.5 and x = -3.5
    const embankmentMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.78,
      metalness: 0.1,
    });
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 15.02), embankmentMat);
    westWall.position.set(-5.51, -0.36, 0);
    westWall.receiveShadow = true;
    this.scene.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 15.02), embankmentMat);
    eastWall.position.set(-3.49, -0.36, 0);
    eastWall.receiveShadow = true;
    this.scene.add(eastWall);

    // Subtle 1x1 mowed-grass tile trim on every flat bank cell for crisp grid readability
    const grassTileCoords: { x: number; z: number }[] = [];
    const terraceOneCoords: { x: number; z: number }[] = [];
    const terraceTwoCoords: { x: number; z: number }[] = [];
    const wallCoords: { x: number; z: number }[] = [];

    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const kind = this.board.tiles[z][x];
        const elev = this.board.elevations[z][x];
        if (kind === 'grass') {
          grassTileCoords.push({ x, z });
        } else if (kind === 'terrace') {
          if (elev >= 1.8) terraceTwoCoords.push({ x, z });
          else terraceOneCoords.push({ x, z });
        } else if (kind === 'wall') {
          wallCoords.push({ x, z });
        }
      }
    }

    const dummy = new THREE.Object3D();
    if (grassTileCoords.length > 0) {
      const grassCap = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.92, 0.016, 0.92),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.85,
          metalness: 0.03,
        }),
        grassTileCoords.length,
      );
      grassCap.receiveShadow = true;
      const tint = new THREE.Color();
      grassTileCoords.forEach((cell, i) => {
        const w = levelSevenGridToWorld(cell.x, cell.z, this.board.size);
        dummy.position.set(w.x, 0.012, w.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        grassCap.setMatrixAt(i, dummy.matrix);
        tint.setHex((cell.x + cell.z) % 2 === 0 ? 0x4ade80 : 0x38b967);
        grassCap.setColorAt(i, tint);
      });
      grassCap.instanceMatrix.needsUpdate = true;
      if (grassCap.instanceColor) grassCap.instanceColor.needsUpdate = true;
      grassCap.computeBoundingSphere();
      this.scene.add(grassCap);
    }

    // 3. Recessed 0.65-Unit River Basin & Animated Translucent Water Surface
    const bedTex = createRiverBedTexture(maxAnisotropy);
    this.disposableTextures.push(bedTex);
    const riverBed = new THREE.Mesh(
      new THREE.BoxGeometry(2.02, 0.25, 15.02),
      new THREE.MeshStandardMaterial({
        map: bedTex,
        roughness: 0.92,
        metalness: 0.08,
      }),
    );
    riverBed.position.set(-4.5, this.board.riverBedDepth - 0.125, 0);
    riverBed.receiveShadow = true;
    this.scene.add(riverBed);

    this.waterTex = createRiverWaterTexture(maxAnisotropy);
    this.disposableTextures.push(this.waterTex);
    const waterRibbon = new THREE.Mesh(
      new THREE.PlaneGeometry(1.98, 15.0, 8, 32),
      new THREE.MeshStandardMaterial({
        map: this.waterTex,
        color: 0x93c5fd,
        roughness: 0.16,
        metalness: 0.28,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    waterRibbon.rotation.x = -Math.PI / 2;
    waterRibbon.position.set(-4.5, this.board.waterSurfaceY, 0);
    waterRibbon.receiveShadow = true;
    this.scene.add(waterRibbon);

    // 4. Climbable 1u & 2u Terraces (body stops strictly below cap bottom to eliminate Z-fighting)
    const addTerraceBatch = (
      coords: { x: number; z: number }[],
      height: number,
      baseHex: number,
      capHex: number,
    ) => {
      if (coords.length === 0) return;
      const capThickness = 0.08;
      const bodyHeight = height - capThickness - 0.004;

      const bodyInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.94, bodyHeight, 0.94),
        new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.78, metalness: 0.08 }),
        coords.length,
      );
      bodyInst.castShadow = true;
      bodyInst.receiveShadow = true;

      const capInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.96, capThickness, 0.96),
        new THREE.MeshStandardMaterial({ color: capHex, roughness: 0.72, metalness: 0.05 }),
        coords.length,
      );
      capInst.castShadow = true;
      capInst.receiveShadow = true;

      coords.forEach((cell, i) => {
        const w = levelSevenGridToWorld(cell.x, cell.z, this.board.size);
        dummy.position.set(w.x, bodyHeight / 2, w.z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(w.x, height - capThickness / 2, w.z);
        dummy.updateMatrix();
        capInst.setMatrixAt(i, dummy.matrix);
      });

      bodyInst.instanceMatrix.needsUpdate = true;
      bodyInst.computeBoundingSphere();
      capInst.instanceMatrix.needsUpdate = true;
      capInst.computeBoundingSphere();
      this.scene.add(bodyInst);
      this.scene.add(capInst);
    };

    addTerraceBatch(terraceOneCoords, 1.0, 0x3b7a36, 0x22c55e);
    addTerraceBatch(terraceTwoCoords, 2.0, 0x2c5e2c, 0x86efac);

    // 5. Blocked Limestone Garden Walls (height 2.6 + cornice cap -> impassable)
    if (wallCoords.length > 0) {
      const wallInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.88, 2.55, 0.88),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.68, metalness: 0.12 }),
        wallCoords.length,
      );
      wallInst.castShadow = true;
      wallInst.receiveShadow = true;

      const crownInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.95, 0.14, 0.95),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.56, metalness: 0.16 }),
        wallCoords.length,
      );
      crownInst.castShadow = true;
      crownInst.receiveShadow = true;

      wallCoords.forEach((cell, i) => {
        const w = levelSevenGridToWorld(cell.x, cell.z, this.board.size);
        dummy.position.set(w.x, 1.275, w.z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        wallInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(w.x, 2.62, w.z);
        dummy.updateMatrix();
        crownInst.setMatrixAt(i, dummy.matrix);
      });

      wallInst.instanceMatrix.needsUpdate = true;
      wallInst.computeBoundingSphere();
      crownInst.instanceMatrix.needsUpdate = true;
      crownInst.computeBoundingSphere();
      this.scene.add(wallInst);
      this.scene.add(crownInst);
    }

    // 6. Blue Pressure Switch Tile at H3 (6, 1)
    const switchWorld = levelSevenGridToWorld(
      this.board.switchCoord.x,
      this.board.switchCoord.z,
      this.board.size,
    );
    const switchBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.08, 0.94),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 }),
    );
    switchBezel.position.set(switchWorld.x, 0.04, switchWorld.z);
    switchBezel.receiveShadow = true;
    this.scene.add(switchBezel);

    this.switchMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.72,
      roughness: 0.28,
      metalness: 0.22,
    });
    this.switchPlateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.14, 0.74),
      this.switchMat,
    );
    this.switchPlateMesh.position.set(switchWorld.x, 0.1, switchWorld.z);
    this.switchPlateMesh.castShadow = true;
    this.switchPlateMesh.receiveShadow = true;
    this.scene.add(this.switchPlateMesh);

    // 7. Red Retractable Bridge at D15:E15 (cols 2..3, row z=13 -> world x=-5..-4, z=6)
    const bridgeZ = levelSevenGridToWorld(3, 13, this.board.size).z;
    const redBridgeTex = createRedBridgeTexture(maxAnisotropy);
    this.disposableTextures.push(redBridgeTex);

    // East bank mounting housing bracket
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      roughness: 0.42,
      metalness: 0.52,
    });
    const bridgeDock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 1.02), housingMat);
    bridgeDock.position.set(-3.46, -0.05, bridgeZ);
    bridgeDock.castShadow = true;
    bridgeDock.receiveShadow = true;
    this.scene.add(bridgeDock);

    // Sliding Red Bridge Deck pivoted from East river edge (wx = -3.5) extending to -5.5
    this.bridgeLeafGroup = new THREE.Group();
    this.bridgeLeafGroup.position.set(-3.5, 0, bridgeZ);

    const bridgeMat = new THREE.MeshStandardMaterial({
      map: redBridgeTex,
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.18,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.2, 0.94), bridgeMat);
    deck.position.set(-1.0, -0.1, 0); // local x in [-2.02, +0.02]
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.bridgeLeafGroup.add(deck);

    // Crimson side rails along North and South deck edges
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      roughness: 0.35,
      metalness: 0.35,
    });
    const northRail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.07), railMat);
    northRail.position.set(-1.0, 0.04, -0.44);
    this.bridgeLeafGroup.add(northRail);

    const southRail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.07), railMat);
    southRail.position.set(-1.0, 0.04, 0.44);
    this.bridgeLeafGroup.add(southRail);

    // Red leading bumper tip (always visible at river lip even when retracted)
    this.bridgeCapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.22, 0.98),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      }),
    );
    this.bridgeCapMesh.position.set(-3.56, -0.06, bridgeZ);
    this.bridgeCapMesh.castShadow = true;
    this.scene.add(this.bridgeCapMesh);

    this.bridgeLeafGroup.scale.x = 0.04;
    this.scene.add(this.bridgeLeafGroup);

    // 8. Portal Entrance Pad at P15 (14, 13) & Completion Goal Pad at B2 (0, 0)
    const spawnWorld = levelSevenGridToWorld(
      this.board.spawn.x,
      this.board.spawn.z,
      this.board.size,
    );
    const spawnTex = createRunePadTexture('#4ADE80', maxAnisotropy);
    this.disposableTextures.push(spawnTex);
    const spawnPad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshStandardMaterial({
        map: spawnTex,
        emissive: 0x22c55e,
        emissiveMap: spawnTex,
        emissiveIntensity: 0.65,
        roughness: 0.45,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    spawnPad.rotation.x = -Math.PI / 2;
    spawnPad.position.set(spawnWorld.x, 0.022, spawnWorld.z);
    this.scene.add(spawnPad);

    const goalWorld = levelSevenGridToWorld(
      this.board.goalCoord.x,
      this.board.goalCoord.z,
      this.board.size,
    );
    const goalTex = createRunePadTexture('#FACC15', maxAnisotropy);
    this.disposableTextures.push(goalTex);
    this.goalPadMat = new THREE.MeshStandardMaterial({
      map: goalTex,
      emissive: 0xfacc15,
      emissiveMap: goalTex,
      emissiveIntensity: 1.05,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const goalPad = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), this.goalPadMat);
    goalPad.rotation.x = -Math.PI / 2;
    goalPad.position.set(goalWorld.x, 0.022, goalWorld.z);
    this.scene.add(goalPad);

    this.goalCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.35,
        roughness: 0.18,
        metalness: 0.35,
      }),
    );
    this.goalCrystal.position.set(goalWorld.x, 1.32, goalWorld.z);
    this.goalCrystal.castShadow = true;
    this.scene.add(this.goalCrystal);
  }

  private createRepeatedGrassSlice(
    repeatX: number,
    repeatY: number,
    sourceTex: THREE.CanvasTexture,
  ): THREE.CanvasTexture {
    const cloned = sourceTex.clone();
    cloned.repeat.set(repeatX * 3, repeatY * 3);
    cloned.needsUpdate = true;
    this.disposableTextures.push(cloned);
    return cloned;
  }

  private initPlayerRig(initialSkin: HubPlayerSkin): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelSevenGridToWorld(this.gridX, this.gridZ, this.board.size);

    this.rollPivot = new THREE.Group();
    this.rollPivot.position.set(startWorld.x, 0, startWorld.z);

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
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, 0.024, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 220);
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
    e.preventDefault();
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
    if (this.activeOrbitDrag && e.pointerId === this.activeOrbitDrag.pointerId) {
      this.activeOrbitDrag = null;
      this.renderer.domElement.style.cursor = 'grab';
    }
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
    // Map screen-up/down/left/right (W/S/A/D) to nearest grid axis relative to camera yaw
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

  requestStep(dir: CardinalDirection): void {
    if (this.paused || this.disposed || this.completed) return;
    if (this.isRolling) {
      this.bufferedDir = dir;
      return;
    }
    this.tryBeginRoll(this.resolveScreenDirection(dir));
  }

  resetBoard(): void {
    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.rollProgress = 0;

    this.gridX = this.board.spawn.x;
    this.gridZ = this.board.spawn.z;
    this.moves = 0;
    this.bridgeExtended = false;
    this.bridgeAnim = 0;
    this.switchDepressAnim = 0;
    this.completed = false;
    this.rollStartY = 0;
    this.rollEndY = 0;

    this.bridgeLeafGroup.scale.x = 0.04;
    this.bridgeCapMesh.position.x = -3.56;
    this.switchPlateMesh.position.y = 0.1;
    this.switchMat.color.setHex(0x2563eb);
    this.switchMat.emissive.setHex(0x1d4ed8);
    this.switchMat.emissiveIntensity = 0.72;
    this.goalPadMat.emissive.setHex(0xfacc15);
    this.goalCrystal.visible = true;

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelSevenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.position.set(w.x, 0, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, 0.024, w.z);

    this.sound.playStepImpact();
    this.emitState();
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nx = this.gridX + dx;
    const nz = this.gridZ + dz;

    if (nx < 0 || nx >= this.board.size || nz < 0 || nz >= this.board.size) {
      this.triggerBlockedBump(dx, dz, 'Meadow terrace edge');
      return;
    }

    const nextTile = this.board.tiles[nz][nx];
    if (nextTile === 'river') {
      this.triggerBlockedBump(dx, dz, 'Recessed river (-0.65u) — cross via red bridge at row 15');
      return;
    }
    if (nextTile === 'bridge' && !this.bridgeExtended) {
      this.triggerBlockedBump(dx, dz, 'Bridge retracted — press the blue tile at H3 first');
      return;
    }
    if (nextTile === 'wall') {
      this.triggerBlockedBump(dx, dz, 'Blocked by limestone wall');
      return;
    }

    const currentY = this.board.elevations[this.gridZ][this.gridX];
    const targetY = this.board.elevations[nz][nx];
    const deltaY = targetY - currentY;

    if (!this.canClimbOneUnit && deltaY > 0.05) {
      this.triggerBlockedBump(
        dx,
        dz,
        'Climb ability locked — clear Level 01 (Roll the Dice) first',
      );
      return;
    }

    if (deltaY > 1.05) {
      this.triggerBlockedBump(dx, dz, 'Too high — climb an adjacent 1-unit terrace first');
      return;
    }

    const cw = levelSevenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollStartY = currentY;
    this.rollEndY = targetY;
    this.currentRollDuration = deltaY > 0.05 ? ROLL_DURATION / 0.6 : ROLL_DURATION;

    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(cw.x + dx * 0.5, currentY, cw.z + dz * 0.5);
    this.cubeGroup.position.set(-dx * 0.5, 0.5, -dz * 0.5);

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
    const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
    this.gridX += dx;
    this.gridZ += dz;
    this.moves += 1;

    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat).normalize();

    const nw = levelSevenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, this.rollEndY, nw.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);

    this.contactShadow.position.set(nw.x, this.rollEndY + 0.024, nw.z);

    this.isRolling = false;
    this.rollDir = null;

    const landedTile = this.board.tiles[this.gridZ][this.gridX];
    let specialChime = false;

    if (landedTile === 'switch' && !this.bridgeExtended) {
      this.bridgeExtended = true;
      specialChime = true;
      this.switchMat.color.setHex(0x38bdf8);
      this.switchMat.emissive.setHex(0x0ea5e9);
      this.switchMat.emissiveIntensity = 1.45;
      this.sound.playPortalChime(1);
      this.callbacks.onHintNotice('Blue tile H3 pressed — red bridge extended across D15:E15!');
    } else if (landedTile === 'goal' && !this.completed) {
      this.completed = true;
      specialChime = true;
      this.goalPadMat.emissive.setHex(0x34d399);
      this.goalCrystal.visible = false;
      this.sound.playPortalChime(2);
      this.callbacks.onHintNotice('Sunbeam Crossing complete!');
    }

    if (!specialChime) {
      this.sound.playStepImpact();
    }

    this.emitState();

    if (!this.completed) {
      const queued = this.bufferedDir ?? this.heldDir;
      this.bufferedDir = null;
      if (queued) {
        this.tryBeginRoll(this.resolveScreenDirection(queued));
      }
    } else {
      this.bufferedDir = null;
    }
  }

  private emitState(): void {
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      moves: this.moves,
      bridgeExtended: this.bridgeExtended,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    // 1. Animate scrolling river ripples
    this.waterTex.offset.y = (elapsed * 0.24) % 1;

    // 2. Animate blue switch depression & crimson bridge extension
    const switchTarget = this.bridgeExtended ? 1 : 0;
    if (Math.abs(this.switchDepressAnim - switchTarget) > 0.002) {
      this.switchDepressAnim = THREE.MathUtils.damp(
        this.switchDepressAnim,
        switchTarget,
        14,
        delta,
      );
      this.switchPlateMesh.position.y = THREE.MathUtils.lerp(0.1, 0.035, this.switchDepressAnim);
    }

    const bridgeTarget = this.bridgeExtended ? 1 : 0;
    if (Math.abs(this.bridgeAnim - bridgeTarget) > 0.001) {
      this.bridgeAnim = Math.min(1, this.bridgeAnim + delta * 1.9);
      const eased = 1 - Math.pow(1 - this.bridgeAnim, 3);
      const scaleX = THREE.MathUtils.lerp(0.04, 1.0, eased);
      this.bridgeLeafGroup.scale.x = scaleX;
      this.bridgeCapMesh.position.x = -3.5 - 2.02 * eased;
    }

    // 3. Floating goal crystal animation
    if (this.goalCrystal.visible) {
      this.goalCrystal.rotation.y = elapsed * 1.3;
      this.goalCrystal.position.y = 1.25 + Math.sin(elapsed * 2.4) * 0.12;
    }

    // 4. Rolling & climbing cube kinematics
    if (this.isRolling && this.rollDir) {
      this.rollProgress = Math.min(1, this.rollProgress + delta / this.currentRollDuration);
      const t = this.rollProgress;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.rollPivot.quaternion.setFromAxisAngle(
        this.rollAxis,
        eased * this.rollTargetAngle,
      );

      let interpY = this.rollStartY;
      if (this.rollEndY > this.rollStartY) {
        interpY =
          THREE.MathUtils.lerp(this.rollStartY, this.rollEndY, eased) +
          Math.sin(t * Math.PI) * 0.55;
      } else if (this.rollEndY < this.rollStartY) {
        interpY =
          THREE.MathUtils.lerp(this.rollStartY, this.rollEndY, eased) +
          Math.sin(t * Math.PI) * 0.32;
      }
      this.rollPivot.position.y = interpY;

      const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
      const base = levelSevenGridToWorld(this.gridX, this.gridZ, this.board.size);
      const ix = base.x + dx * eased;
      const iz = base.z + dz * eased;
      const shadowY = t > 0.5 ? this.rollEndY : this.rollStartY;
      this.contactShadow.position.set(ix, shadowY + 0.024, iz);
      const s = 1 + Math.sin(t * Math.PI) * 0.14;
      this.contactShadow.scale.set(s, s, 1);

      if (this.rollProgress >= 1) {
        this.contactShadow.scale.set(1, 1, 1);
        this.finishRoll();
      }
    } else if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - delta * 7.5);
      const nudge = Math.sin(this.bumpTimer * Math.PI) * 0.12;
      this.cubeGroup.position.set(
        this.bumpDirVec.x * nudge,
        0.5,
        this.bumpDirVec.z * nudge,
      );
      if (this.bumpTimer === 0) {
        this.cubeGroup.position.set(0, 0.5, 0);
      }
    }

    // 5. Damped room-centered spherical camera orbit & wheel zoom
    this.currentTheta = THREE.MathUtils.damp(this.currentTheta, this.desiredTheta, 12, delta);
    this.currentPhi = THREE.MathUtils.damp(this.currentPhi, this.desiredPhi, 12, delta);
    this.currentRadius = THREE.MathUtils.damp(this.currentRadius, this.desiredRadius, 10, delta);
    this.applySphericalCameraPose();

    this.sunLight.position.set(16, 26, 12);
    this.sunLight.target.position.copy(ROOM_CENTER);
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
