import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createPlayerCubeGroup, createTwilightSunRig } from '../engine/procedural-meshes';
import {
  createBasaltGridTextures,
  createContactShadowTexture,
  createRunePadTexture,
} from '../engine/procedural-textures';
import { SoundSynth } from '../engine/sound-synth';
import { CardinalDirection, HubPlayerSkin } from '../world/world-types';
import { createHubBrainCubeMesh } from './brain-textures';
import { createHubButterflyCubeMesh } from './butterfly-textures';
import { createLambertDiceMesh } from './dice-textures';
import { createHubHoneycombCubeMesh } from './honeycomb-textures';
import {
  buildLevelFiveBoard,
  LevelFiveBoardData,
  levelFiveGridToWorld,
} from './level-five-data';
import { createHubTwilightZenithCubeMesh } from './twilight-zenith-textures';
import { createHubWeimarTextileCubeMesh } from './weimar-textile-textures';

export interface LevelFiveCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    elevation: number;
    maxElevation: number;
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

const SPIRE_BASE_Y = -4.4;
const ROOM_CENTER = new THREE.Vector3(-0.4, 2.1, -0.4);
const DEFAULT_ORBIT_THETA = 0.62;
const DEFAULT_ORBIT_PHI = 0.96;
const DEFAULT_ORBIT_RADIUS = 21.5;
const MIN_ORBIT_RADIUS = 10.5;
const MAX_ORBIT_RADIUS = 36.0;
const MIN_ORBIT_PHI = 0.25;
const MAX_ORBIT_PHI = 1.42;
const ROLL_DURATION = 0.145;
const CLIMB_DURATION = ROLL_DURATION / 0.6;

const TIER_TRIM_COLORS = [
  0x475569, // 0u
  0x64748b, // 1u
  0xb45309, // 2u
  0xd97706, // 3u
  0xf59e0b, // 4u
  0xfbbf24, // 5u
  0xfde68a, // 6u summit
] as const;

export class LevelFiveEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelFiveCallbacks;
  private readonly board: LevelFiveBoardData = buildLevelFiveBoard();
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

  // Player & climb state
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
  private rollStartY = 0;
  private rollEndY = 0;
  private bufferedDir: CardinalDirection | null = null;
  private heldDir: CardinalDirection | null = null;

  private bumpTimer = 0;
  private bumpDirVec = new THREE.Vector3();

  // Camera
  private currentTheta = DEFAULT_ORBIT_THETA;
  private desiredTheta = DEFAULT_ORBIT_THETA;
  private currentPhi = DEFAULT_ORBIT_PHI;
  private desiredPhi = DEFAULT_ORBIT_PHI;
  private currentRadius = DEFAULT_ORBIT_RADIUS;
  private desiredRadius = DEFAULT_ORBIT_RADIUS;
  private activeOrbitDrag: { pointerId: number; lastClientX: number; lastClientY: number } | null = null;

  // Level visuals
  private cloudLayer!: THREE.Mesh;
  private goalCrystal!: THREE.Mesh;
  private goalPadMat!: THREE.MeshStandardMaterial;
  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSkin: HubPlayerSkin,
    canClimbOneUnit: boolean,
    callbacks: LevelFiveCallbacks,
  ) {
    this.container = container;
    this.canClimbOneUnit = canClimbOneUnit;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initSpireBoard();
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
    this.renderer.toneMappingExposure = 1.18;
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
    canvas.style.cursor = 'grab';
    this.container.appendChild(canvas);
  }

  private initSceneAndLighting(): void {
    this.scene = new THREE.Scene();
    const twilight = new THREE.Color(0x0a1020);
    this.scene.background = twilight;
    this.scene.fog = new THREE.FogExp2(0x0a1020, 0.012);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x7c97cf, 0x101726, 1.35);
    hemi.position.set(0, 32, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffcb77, 2.35);
    this.sunLight.position.set(16, 28, 12);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const sunRig = createTwilightSunRig(new THREE.Vector3(16, 25, 12), false);
    this.scene.add(sunRig);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rim.position.set(-16, 12, -14);
    this.scene.add(rim);
  }

  private createCloudSeaTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#0d1527');
      grad.addColorStop(0.5, '#192744');
      grad.addColorStop(1, '#0e1930');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      let seed = 8847;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 48; i++) {
        const cx = rand() * size;
        const cy = rand() * size;
        const r = 42 + rand() * 88;
        const cloud = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        cloud.addColorStop(0, 'rgba(251, 191, 36, 0.12)');
        cloud.addColorStop(0.5, 'rgba(148, 197, 255, 0.12)');
        cloud.addColorStop(1, 'rgba(13, 21, 39, 0)');
        ctx.fillStyle = cloud;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  private initSpireBoard(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, roughnessMap } = createBasaltGridTextures(maxAnisotropy);
    colorMap.repeat.set(1.5, 1.5);
    roughnessMap.repeat.set(1.5, 1.5);
    this.disposableTextures.push(colorMap, roughnessMap);

    // High-altitude twilight floor & luminous cloud sea below the spire
    const deepFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x050912, roughness: 0.96 }),
    );
    deepFloor.rotation.x = -Math.PI / 2;
    deepFloor.position.y = SPIRE_BASE_Y;
    this.scene.add(deepFloor);

    const cloudTex = this.createCloudSeaTexture(maxAnisotropy);
    this.disposableTextures.push(cloudTex);
    this.cloudLayer = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.cloudLayer.rotation.x = -Math.PI / 2;
    this.cloudLayer.position.y = -2.2;
    this.scene.add(this.cloudLayer);

    const pillarMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      roughnessMap,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.18,
    });

    const tierMaterials = TIER_TRIM_COLORS.map(
      (hex, idx) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: idx >= 2 ? hex : 0x000000,
          emissiveIntensity: idx >= 5 ? 0.45 : idx >= 2 ? 0.18 : 0,
          roughness: 0.45,
          metalness: 0.35,
        }),
    );

    const trimGeo = new THREE.BoxGeometry(0.98, 0.055, 0.98);

    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const h = this.board.elevations[z][x];
        if (h < 0) continue;

        const w = levelFiveGridToWorld(x, z, this.board.size);
        const totalHeight = h - SPIRE_BASE_Y;
        const pillarGeo = new THREE.BoxGeometry(0.96, totalHeight - 0.04, 0.96);
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        pillar.position.set(w.x, SPIRE_BASE_Y + (totalHeight - 0.04) / 2, w.z);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        this.scene.add(pillar);

        // Distinct non-coplanar crown trim slab showing tier elevation cleanly
        const cap = new THREE.Mesh(trimGeo, tierMaterials[h] ?? tierMaterials[0]);
        cap.position.set(w.x, h - 0.028, w.z);
        cap.receiveShadow = true;
        this.scene.add(cap);
      }
    }

    // Spawn marker pad at (5,9)
    const sw = levelFiveGridToWorld(this.board.spawn.x, this.board.spawn.z, this.board.size);
    const spawnTex = createRunePadTexture('#94A3B8', maxAnisotropy);
    this.disposableTextures.push(spawnTex);
    const spawnPad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.86),
      new THREE.MeshStandardMaterial({
        map: spawnTex,
        emissive: 0x64748b,
        emissiveMap: spawnTex,
        emissiveIntensity: 0.55,
        roughness: 0.45,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    spawnPad.rotation.x = -Math.PI / 2;
    spawnPad.position.set(sw.x, 0.015, sw.z);
    this.scene.add(spawnPad);

    // Summit Zenith Gate at (5,5) at 6u
    const gw = levelFiveGridToWorld(this.board.goal.x, this.board.goal.z, this.board.size);
    const goalY = this.board.elevations[this.board.goal.z][this.board.goal.x];
    const goalTex = createRunePadTexture('#F59E0B', maxAnisotropy);
    this.disposableTextures.push(goalTex);

    this.goalPadMat = new THREE.MeshStandardMaterial({
      map: goalTex,
      emissive: 0xf59e0b,
      emissiveMap: goalTex,
      emissiveIntensity: 1.2,
      roughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const goalPad = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.goalPadMat);
    goalPad.rotation.x = -Math.PI / 2;
    goalPad.position.set(gw.x, goalY + 0.018, gw.z);
    this.scene.add(goalPad);

    // Architectural Zenith Gate pillars + lintel framing the summit tile
    const gateMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x92400e,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.6,
    });
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.14), gateMat);
    leftPost.position.set(gw.x, goalY + 0.675, gw.z - 0.44);
    leftPost.castShadow = true;
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.14), gateMat);
    rightPost.position.set(gw.x, goalY + 0.675, gw.z + 0.44);
    rightPost.castShadow = true;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 1.06), gateMat);
    lintel.position.set(gw.x, goalY + 1.38, gw.z);
    lintel.castShadow = true;
    this.scene.add(leftPost, rightPost, lintel);

    this.goalCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.45,
        roughness: 0.15,
        metalness: 0.4,
      }),
    );
    this.goalCrystal.position.set(gw.x, goalY + 0.78, gw.z);
    this.goalCrystal.castShadow = true;
    this.scene.add(this.goalCrystal);
  }

  private initPlayerRig(initialSkin: HubPlayerSkin): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelFiveGridToWorld(this.gridX, this.gridZ, this.board.size);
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
      new THREE.PlaneGeometry(1.48, 1.48),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, startY + 0.024, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.4, 200);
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
    this.completed = false;
    this.rollStartY = 0;
    this.rollEndY = 0;

    this.goalPadMat.emissive.setHex(0xf59e0b);
    this.goalCrystal.visible = true;

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelFiveGridToWorld(this.gridX, this.gridZ, this.board.size);
    const startY = this.board.elevations[this.gridZ][this.gridX];
    this.rollPivot.position.set(w.x, startY, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, startY + 0.024, w.z);

    this.sound.playStepImpact();
    this.emitState();
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nx = this.gridX + dx;
    const nz = this.gridZ + dz;

    if (nx < 0 || nx >= this.board.size || nz < 0 || nz >= this.board.size) {
      this.triggerBlockedBump(dx, dz, 'Spire edge — sheer drop into the cloud sea');
      return;
    }

    const nextTile = this.board.tiles[nz][nx];
    if (nextTile === 'void') {
      this.triggerBlockedBump(dx, dz, 'Abyss gap — follow the ascending spiral path');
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
      this.triggerBlockedBump(dx, dz, 'Sheer spire wall — climb one +1u tier at a time');
      return;
    }

    const cw = levelFiveGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollStartY = currentY;
    this.rollEndY = targetY;
    this.currentRollDuration = deltaY > 0.05 ? CLIMB_DURATION : ROLL_DURATION;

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

    const nw = levelFiveGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, this.rollEndY, nw.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(nw.x, this.rollEndY + 0.024, nw.z);

    this.isRolling = false;
    this.rollDir = null;

    const landedTile = this.board.tiles[this.gridZ][this.gridX];
    let specialChime = false;

    if (landedTile === 'goal' && !this.completed) {
      this.completed = true;
      specialChime = true;
      this.goalPadMat.emissive.setHex(0x34d399);
      this.goalCrystal.visible = false;
      this.sound.playPortalChime(2);
      this.callbacks.onHintNotice('Zenith Spire summit reached — Twilight Zenith skin unlocked!');
    } else if (this.rollEndY > this.rollStartY) {
      specialChime = true;
      this.sound.playPortalChime(0);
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
    const elevation = this.board.elevations[this.gridZ][this.gridX];
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      elevation,
      maxElevation: this.board.maxElevation,
      moves: this.moves,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    // 1. Drift twilight cloud sea texture
    const cloudMat = this.cloudLayer.material as THREE.MeshBasicMaterial;
    if (cloudMat.map) {
      cloudMat.map.offset.x = (elapsed * 0.014) % 1;
      cloudMat.map.offset.y = (elapsed * 0.009) % 1;
    }

    // 2. Float summit crystal
    if (this.goalCrystal.visible) {
      const goalY = this.board.elevations[this.board.goal.z][this.board.goal.x];
      this.goalCrystal.rotation.y = elapsed * 1.4;
      this.goalCrystal.position.y = goalY + 0.78 + Math.sin(elapsed * 2.5) * 0.08;
    }

    // 3. Rolling & +1u climbing kinematics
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
      const base = levelFiveGridToWorld(this.gridX, this.gridZ, this.board.size);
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

    // 4. Damped spherical camera orbit & zoom
    this.currentTheta = THREE.MathUtils.damp(this.currentTheta, this.desiredTheta, 12, delta);
    this.currentPhi = THREE.MathUtils.damp(this.currentPhi, this.desiredPhi, 12, delta);
    this.currentRadius = THREE.MathUtils.damp(this.currentRadius, this.desiredRadius, 10, delta);
    this.applySphericalCameraPose();

    this.sunLight.position.set(16, 28, 12);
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
