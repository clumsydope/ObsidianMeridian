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
  buildLevelNineBoard,
  LevelNineBoardData,
  levelNineGridToWorld,
} from './level-nine-data';

export interface LevelNineCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    elevation: number;
    moves: number;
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

const ISLAND_BASE_Y = -2.4;
const ROOM_CENTER = new THREE.Vector3(0, 1.35, 0);
const DEFAULT_ORBIT_THETA = 0.62;
const DEFAULT_ORBIT_PHI = 0.96;
const DEFAULT_ORBIT_RADIUS = 23.0;
const MIN_ORBIT_RADIUS = 10.0;
const MAX_ORBIT_RADIUS = 38.0;
const ROLL_DURATION = 0.145;

function createVoidSkyDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#38bdf8');
    grad.addColorStop(0.38, '#7dd3fc');
    grad.addColorStop(0.52, '#bae6fd');
    grad.addColorStop(0.62, '#1e3a5f');
    grad.addColorStop(0.78, '#0f172a');
    grad.addColorStop(1.0, '#070b14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLagoonWaterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.5, '#38bdf8');
    grad.addColorStop(1, '#0ea5e9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    let seed = 4817;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 90; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 18 + rand() * 44;
      const w = 2 + rand() * 3;
      ctx.fillStyle =
        rand() > 0.4 ? 'rgba(224, 242, 254, 0.34)' : 'rgba(255, 255, 255, 0.22)';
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

export class LevelNineEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelNineCallbacks;
  private readonly board: LevelNineBoardData = buildLevelNineBoard();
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
  private bumpDirVec = new THREE.Vector3();

  // Ambient floating island visuals
  private waterTex!: THREE.CanvasTexture;
  private waterfallTex!: THREE.CanvasTexture;
  private goalCrystal!: THREE.Mesh;
  private goalPadMat!: THREE.MeshStandardMaterial;
  private cloudWisps: { mesh: THREE.Mesh; baseX: number; speed: number; phase: number }[] = [];

  // Fixed isometric camera with scroll-wheel zoom only
  private currentRadius = DEFAULT_ORBIT_RADIUS;
  private desiredRadius = DEFAULT_ORBIT_RADIUS;

  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSkin: HubPlayerSkin,
    initialCanClimb: boolean,
    callbacks: LevelNineCallbacks,
  ) {
    this.container = container;
    this.canClimbOneUnit = initialCanClimb;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initFloatingVoidIsland();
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
    this.renderer.toneMappingExposure = 1.08;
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
    this.container.appendChild(canvas);
  }

  private initSceneAndLighting(): void {
    this.scene = new THREE.Scene();

    // Open sky-void gradient dome surrounding the floating meadow island (no ground horizon)
    const skyTex = createVoidSkyDomeTexture();
    this.disposableTextures.push(skyTex);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 32, 24),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene.add(skyDome);
    this.scene.fog = new THREE.FogExp2(0x88c9f2, 0.0055);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.42);
    hemi.position.set(0, 35, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff5d1, 2.45);
    this.sunLight.position.set(16, 28, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 65;
    const d = 15;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.target.position.copy(ROOM_CENTER);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.78);
    rim.position.set(-16, 10, -14);
    this.scene.add(rim);

    // Subtle upward void glow illuminating the floating rock underside
    const voidBounce = new THREE.DirectionalLight(0x38bdf8, 0.55);
    voidBounce.position.set(0, -18, 4);
    this.scene.add(voidBounce);

    this.scene.add(createTwilightSunRig(new THREE.Vector3(24, 34, 18), true));
  }

  private initFloatingVoidIsland(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, roughnessMap } = createGrassGridTextures(maxAnisotropy);
    this.disposableTextures.push(colorMap, roughnessMap);

    // 1. Tapered Sculpted Rock Underside beneath the 9x17 island (strictly below y = ISLAND_BASE_Y)
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x57534e,
      roughness: 0.9,
      metalness: 0.06,
    });
    const darkRockMat = new THREE.MeshStandardMaterial({
      color: 0x3f3a36,
      roughness: 0.92,
      metalness: 0.08,
    });

    // Non-overlapping rock strata seated strictly below ISLAND_BASE_Y (no coplanar seams)
    const underStrata: [number, number, number, number, number][] = [
      [8.86, 0.84, 16.86, ISLAND_BASE_Y - 0.016 - 0.42, 0],
      [7.36, 1.08, 14.56, ISLAND_BASE_Y - 0.864 - 0.54, 0],
      [5.36, 1.24, 11.16, ISLAND_BASE_Y - 1.952 - 0.62, 1],
      [3.1, 1.3, 6.96, ISLAND_BASE_Y - 3.2 - 0.65, 1],
      [1.4, 1.2, 3.2, ISLAND_BASE_Y - 4.508 - 0.6, 1],
    ];
    for (const [w, h, d, cy, dark] of underStrata) {
      const rock = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        dark ? darkRockMat : rockMat,
      );
      rock.position.set(0, cy, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
    }

    // Asymmetrical suspended rock crags beneath the island silhouette
    const crags: [number, number, number, number, number][] = [
      [-2.3, ISLAND_BASE_Y - 2.95, -4.6, 1.5, 2.0],
      [2.2, ISLAND_BASE_Y - 3.15, 3.8, 1.7, 2.2],
      [-1.4, ISLAND_BASE_Y - 4.05, 2.2, 1.25, 1.9],
      [1.6, ISLAND_BASE_Y - 3.85, -2.5, 1.35, 2.0],
    ];
    for (const [x, y, z, w, h] of crags) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(w * 0.72, h, 5), darkRockMat);
      spike.rotation.x = Math.PI;
      spike.position.set(x, y, z);
      this.scene.add(spike);
    }

    // 2. Partition 9x17 grid cells into stepped grass tiers (1..4) and recessed water (-1, -2)
    const grassCellsByElev = new Map<number, { x: number; z: number }[]>();
    const waterCells: { x: number; z: number; elev: number }[] = [];

    for (let z = 0; z < this.board.rows; z++) {
      for (let x = 0; x < this.board.cols; x++) {
        const elev = this.board.elevations[z][x];
        if (elev < 0) {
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

    // 3. Build Z-fighting-free Stepped Meadow Grass Columns (soil body stops below turf cap)
    const capThickness = 0.14;
    const turfPalettes: Record<number, [number, number]> = {
      1: [0x4ade80, 0x38b967],
      2: [0x65d46e, 0x4fc45c],
      3: [0x86efac, 0x5eead4],
      4: [0xbef264, 0xa3e635],
    };
    const soilTones: Record<number, number> = {
      1: 0x6b4f35,
      2: 0x5e442d,
      3: 0x523a25,
      4: 0x47321f,
    };

    for (const [elev, coords] of grassCellsByElev.entries()) {
      if (coords.length === 0) continue;
      const bodyHeight = elev - ISLAND_BASE_Y - capThickness - 0.016;

      const bodyInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.975, bodyHeight, 0.975),
        new THREE.MeshStandardMaterial({
          color: soilTones[elev] ?? 0x6b4f35,
          roughness: 0.9,
          metalness: 0.04,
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

      const [evenHex, oddHex] = turfPalettes[elev] ?? [0x4ade80, 0x38b967];

      coords.forEach((cell, idx) => {
        const w = levelNineGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, ISLAND_BASE_Y + bodyHeight / 2, w.z);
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

    // 4. Recessed Lagoon Shelves (-1, -2) & Crystal Water Surface
    if (waterCells.length > 0) {
      const shelfGroups = new Map<number, { x: number; z: number }[]>();
      for (const wc of waterCells) {
        const arr = shelfGroups.get(wc.elev) ?? [];
        arr.push({ x: wc.x, z: wc.z });
        shelfGroups.set(wc.elev, arr);
      }

      for (const [elev, coords] of shelfGroups.entries()) {
        const shelfHeight = elev - ISLAND_BASE_Y;
        const shelfInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(0.985, shelfHeight, 0.985),
          new THREE.MeshStandardMaterial({
            color: elev === -1 ? 0x1e4e68 : 0x132f48,
            roughness: 0.86,
            metalness: 0.08,
          }),
          coords.length,
        );
        shelfInst.receiveShadow = true;
        coords.forEach((cell, idx) => {
          const w = levelNineGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
          dummy.position.set(w.x, ISLAND_BASE_Y + shelfHeight / 2, w.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          shelfInst.setMatrixAt(idx, dummy.matrix);
        });
        shelfInst.instanceMatrix.needsUpdate = true;
        shelfInst.computeBoundingSphere();
        this.scene.add(shelfInst);
      }

      // Shimmering water surface plane covering every -1 and -2 lagoon tile
      this.waterTex = createLagoonWaterTexture(maxAnisotropy);
      this.disposableTextures.push(this.waterTex);

      const waterTopInst = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.99, 0.99),
        new THREE.MeshStandardMaterial({
          map: this.waterTex,
          color: 0xbae6fd,
          roughness: 0.14,
          metalness: 0.25,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        }),
        waterCells.length,
      );
      waterTopInst.receiveShadow = true;

      waterCells.forEach((cell, idx) => {
        const w = levelNineGridToWorld(cell.x, cell.z, this.board.cols, this.board.rows);
        dummy.position.set(w.x, this.board.waterSurfaceY, w.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        waterTopInst.setMatrixAt(idx, dummy.matrix);
      });
      waterTopInst.instanceMatrix.needsUpdate = true;
      waterTopInst.computeBoundingSphere();
      this.scene.add(waterTopInst);

      // Cascading void waterfall sheet pouring off the West edge of Column B (x = 0)
      this.waterfallTex = createLagoonWaterTexture(maxAnisotropy);
      this.waterfallTex.repeat.set(6, 2.5);
      this.disposableTextures.push(this.waterfallTex);

      const westEdgeX = levelNineGridToWorld(0, 0, this.board.cols, this.board.rows).x - 0.502;
      const waterfallSheet = new THREE.Mesh(
        new THREE.PlaneGeometry(this.board.rows * 0.98, 6.2),
        new THREE.MeshStandardMaterial({
          map: this.waterfallTex,
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.56,
          roughness: 0.15,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      waterfallSheet.rotation.y = -Math.PI / 2;
      waterfallSheet.position.set(westEdgeX, this.board.waterSurfaceY - 3.1, 0);
      this.scene.add(waterfallSheet);
    }

    // 5. Drifting Void Mist & Cloud Wisps beneath the floating island
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.42,
      roughness: 0.95,
      depthWrite: false,
    });
    const cloudOffsets: [number, number, number, number, number][] = [
      [-11, -7.2, -5, 5.5, 0.25],
      [9, -8.5, 4, 6.2, -0.22],
      [-5, -9.8, 9, 4.8, 0.18],
      [13, -6.5, -8, 4.4, -0.3],
      [0, -11.4, -1, 7.5, 0.14],
    ];
    cloudOffsets.forEach(([cx, cy, cz, scale, speed], idx) => {
      const cloud = new THREE.Mesh(new THREE.BoxGeometry(scale, 0.55, scale * 0.65), cloudMat);
      cloud.position.set(cx, cy, cz);
      this.scene.add(cloud);
      this.cloudWisps.push({
        mesh: cloud,
        baseX: cx,
        speed,
        phase: idx * 1.4,
      });
    });

    // 6. Portal Entry Pad at H16 (6, 14, elev=2) & Target Tile Goal at D3 (2, 1, elev=1)
    const spawnElev = this.board.elevations[this.board.spawn.z][this.board.spawn.x];
    const spawnWorld = levelNineGridToWorld(
      this.board.spawn.x,
      this.board.spawn.z,
      this.board.cols,
      this.board.rows,
    );
    const spawnTex = createRunePadTexture('#EC4899', maxAnisotropy);
    this.disposableTextures.push(spawnTex);
    const spawnPad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshStandardMaterial({
        map: spawnTex,
        emissive: 0xec4899,
        emissiveMap: spawnTex,
        emissiveIntensity: 0.72,
        roughness: 0.42,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    spawnPad.rotation.x = -Math.PI / 2;
    spawnPad.position.set(spawnWorld.x, spawnElev + 0.026, spawnWorld.z);
    this.scene.add(spawnPad);

    const goalElev = this.board.elevations[this.board.goalCoord.z][this.board.goalCoord.x];
    const goalWorld = levelNineGridToWorld(
      this.board.goalCoord.x,
      this.board.goalCoord.z,
      this.board.cols,
      this.board.rows,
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
    goalPad.position.set(goalWorld.x, goalElev + 0.026, goalWorld.z);
    this.scene.add(goalPad);

    this.goalCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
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
    const startWorld = levelNineGridToWorld(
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
    this.contactShadow.position.set(startWorld.x, startY + 0.044, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.6, 160);
    this.applySphericalCameraPose();
  }

  private applySphericalCameraPose(): void {
    const sinPhi = Math.sin(DEFAULT_ORBIT_PHI);
    const ox = this.currentRadius * sinPhi * Math.sin(DEFAULT_ORBIT_THETA);
    const oy = this.currentRadius * Math.cos(DEFAULT_ORBIT_PHI);
    const oz = this.currentRadius * sinPhi * Math.cos(DEFAULT_ORBIT_THETA);

    this.camera.position.set(ROOM_CENTER.x + ox, ROOM_CENTER.y + oy, ROOM_CENTER.z + oz);
    this.camera.lookAt(ROOM_CENTER);
  }

  private attachEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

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
    const sinT = Math.sin(DEFAULT_ORBIT_THETA);
    const cosT = Math.cos(DEFAULT_ORBIT_THETA);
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
    if (this.paused || this.disposed || this.completed) return;
    const worldDir = this.resolveScreenDirection(inputDir);
    if (this.isRolling) {
      this.bufferedDir = worldDir;
      return;
    }
    this.tryBeginRoll(worldDir);
  }

  resetBoard(): void {
    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.heldDir = null;
    this.rollProgress = 0;
    this.bumpTimer = 0;

    this.gridX = this.board.spawn.x;
    this.gridZ = this.board.spawn.z;
    this.moves = 0;
    this.completed = false;

    const startElev = this.board.elevations[this.gridZ][this.gridX];
    this.rollStartY = startElev;
    this.rollEndY = startElev;

    this.accumulatedQuat.identity();
    const w = levelNineGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(w.x, startElev, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, startElev + 0.044, w.z);
    this.contactShadow.scale.set(1, 1, 1);

    this.sound.playStepImpact();
    this.emitState();
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const delta = DIRECTION_DELTAS[dir];
    const nextX = this.gridX + delta.dx;
    const nextZ = this.gridZ + delta.dz;

    if (nextX < 0 || nextX >= this.board.cols || nextZ < 0 || nextZ >= this.board.rows) {
      this.triggerBump(delta.dx, delta.dz, 'Floating island edge — open sky void');
      return;
    }

    const nextKind = this.board.tiles[nextZ][nextX];
    if (nextKind === 'water') {
      this.triggerBump(delta.dx, delta.dz, 'Crystal lagoon basin — impassable water');
      return;
    }

    const currentElev = this.board.elevations[this.gridZ][this.gridX];
    const nextElev = this.board.elevations[nextZ][nextX];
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

    this.isRolling = true;
    this.rollDir = dir;
    this.rollProgress = 0;
    this.rollStartY = currentElev;
    this.rollEndY = nextElev;

    const currentWorld = levelNineGridToWorld(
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
      this.rollAxis.set(0, 0, -1);
      this.rollTargetAngle = Math.PI / 2;
    } else if (dir === 'west') {
      this.rollAxis.set(0, 0, 1);
      this.rollTargetAngle = Math.PI / 2;
    } else if (dir === 'north') {
      this.rollAxis.set(1, 0, 0);
      this.rollTargetAngle = Math.PI / 2;
    } else {
      this.rollAxis.set(-1, 0, 0);
      this.rollTargetAngle = Math.PI / 2;
    }

    this.currentRollDuration =
      this.rollEndY > this.rollStartY + 0.05 ? ROLL_DURATION / 0.6 : ROLL_DURATION;
    this.gridX = nextX;
    this.gridZ = nextZ;
  }

  private triggerBump(dx: number, dz: number, message: string): void {
    this.bumpTimer = 0.16;
    this.bumpDirVec.set(dx, 0, dz);
    this.bufferedDir = null;
    this.sound.playBlockedBump();
    this.callbacks.onHintNotice(message);
  }

  private completeRoll(): void {
    if (!this.rollDir) return;
    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat);
    this.accumulatedQuat.normalize();

    const landedWorld = levelNineGridToWorld(
      this.gridX,
      this.gridZ,
      this.board.cols,
      this.board.rows,
    );
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(landedWorld.x, this.rollEndY, landedWorld.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(landedWorld.x, this.rollEndY + 0.044, landedWorld.z);
    this.contactShadow.scale.set(1, 1, 1);

    this.isRolling = false;
    this.rollDir = null;
    this.rollProgress = 0;
    this.moves += 1;

    if (this.gridX === this.board.goalCoord.x && this.gridZ === this.board.goalCoord.z) {
      this.completed = true;
      this.bufferedDir = null;
      this.heldDir = null;
      this.sound.playPortalChime(4);
    } else {
      this.sound.playStepImpact();
    }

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
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      elevation: this.board.elevations[this.gridZ][this.gridX],
      moves: this.moves,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    if (this.isRolling && this.rollDir) {
      this.rollProgress += delta / this.currentRollDuration;
      const t = Math.min(this.rollProgress, 1);
      const eased = 1 - Math.pow(1 - t, 2);

      this.rollPivot.quaternion.setFromAxisAngle(this.rollAxis, this.rollTargetAngle * eased);
      const dElev = this.rollEndY - this.rollStartY;
      this.rollPivot.position.y = this.rollStartY + dElev * eased;

      const dirVec = DIRECTION_DELTAS[this.rollDir];
      const wCenter = levelNineGridToWorld(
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
        this.rollStartY + dElev * eased + 0.044,
        THREE.MathUtils.lerp(prevWorld.z, wCenter.z, eased),
      );
      const lift = Math.sin(eased * Math.PI);
      this.contactShadow.scale.set(1 + lift * 0.14, 1 + lift * 0.14, 1);

      if (t >= 1) {
        this.completeRoll();
      }
    } else if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - delta);
      const wave = Math.sin((this.bumpTimer / 0.16) * Math.PI) * 0.12;
      const w = levelNineGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
      const elev = this.board.elevations[this.gridZ][this.gridX];
      this.rollPivot.position.set(
        w.x + this.bumpDirVec.x * wave,
        elev,
        w.z + this.bumpDirVec.z * wave,
      );
    }

    // Flow lagoon ripples & waterfall curtain
    if (this.waterTex) {
      this.waterTex.offset.y = (elapsed * 0.18) % 1;
      this.waterTex.offset.x = Math.sin(elapsed * 0.6) * 0.04;
    }
    if (this.waterfallTex) {
      this.waterfallTex.offset.y = (elapsed * 0.85) % 1;
    }

    // Drift mist clouds slowly through the void below
    for (const c of this.cloudWisps) {
      c.mesh.position.x = c.baseX + Math.sin(elapsed * Math.abs(c.speed) * 0.35 + c.phase) * 3.5;
    }

    // Bobbing goal crystal at D3
    const goalElev = this.board.elevations[this.board.goalCoord.z][this.board.goalCoord.x];
    this.goalCrystal.rotation.y = elapsed * 1.65;
    this.goalCrystal.position.y = goalElev + 1.32 + Math.sin(elapsed * 2.4) * 0.12;
    this.goalPadMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 3.2) * 0.28;

    // Damp scroll zoom at fixed isometric angle (camera rotation intentionally disabled)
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
