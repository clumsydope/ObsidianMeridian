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
  buildLevelFourBoard,
  EchoChimeBridge,
  EchoRingPair,
  LevelFourBoardData,
  levelFourGridToWorld,
} from './level-four-data';
import { createHubTwilightZenithCubeMesh } from './twilight-zenith-textures';
import { createHubWeimarTextileCubeMesh } from './weimar-textile-textures';

export interface LevelFourCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    moves: number;
    raisedBridgeCount: number;
    totalBridges: number;
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface RingVisual {
  pair: EchoRingPair;
  endpoint: 'a' | 'b';
  x: number;
  z: number;
  haloMesh: THREE.Mesh;
  pulseTimer: number;
}

interface BridgeVisual {
  bridge: EchoChimeBridge;
  raised: boolean;
  anim: number;
  spanMeshes: THREE.Mesh[];
  switchCrystal: THREE.Mesh;
  switchMat: THREE.MeshStandardMaterial;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const ROOM_CENTER = new THREE.Vector3(0, 0.25, 0);
const DEFAULT_ORBIT_THETA = 0.48;
const DEFAULT_ORBIT_PHI = 0.94;
const DEFAULT_ORBIT_RADIUS = 21.5;
const MIN_ORBIT_RADIUS = 10.0;
const MAX_ORBIT_RADIUS = 36.0;
const MIN_ORBIT_PHI = 0.28;
const MAX_ORBIT_PHI = 1.42;
const ROLL_DURATION = 0.145;
const TELEPORT_DURATION = 0.28;

export class LevelFourEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelFourCallbacks;
  private readonly board: LevelFourBoardData = buildLevelFourBoard();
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
  private raisedBridgeIds = new Set<string>();

  // Teleport animation state
  private isTeleporting = false;
  private teleportTimer = 0;
  private teleportFromWorld = new THREE.Vector3();
  private teleportToCoord = { x: 0, z: 0 };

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
  private rollDir: CardinalDirection | null = null;
  private rollTargetAngle = 0;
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
  private ringVisuals: RingVisual[] = [];
  private bridgeVisuals: BridgeVisual[] = [];
  private mistMesh!: THREE.Mesh;
  private goalRingMesh!: THREE.Mesh;
  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSkin: HubPlayerSkin,
    callbacks: LevelFourCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initCausewayBoard();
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
    this.renderer.toneMappingExposure = 1.15;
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
    const twilight = new THREE.Color(0x0b101b);
    this.scene.background = twilight;
    this.scene.fog = new THREE.FogExp2(0x0b101b, 0.014);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x6b84ba, 0x0f1624, 1.3);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffcb77, 2.25);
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

    const sunRig = createTwilightSunRig(new THREE.Vector3(16, 22, 12), false);
    this.scene.add(sunRig);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.6);
    rim.position.set(-16, 10, -14);
    this.scene.add(rim);
  }

  private createMistTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, '#172542');
      grad.addColorStop(1, '#0e1b33');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      let seed = 6213;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 42; i++) {
        const cx = rand() * size;
        const cy = rand() * size;
        const r = 45 + rand() * 90;
        const cloud = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        cloud.addColorStop(0, 'rgba(148, 197, 255, 0.16)');
        cloud.addColorStop(1, 'rgba(15, 23, 42, 0)');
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

  private initCausewayBoard(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, roughnessMap } = createBasaltGridTextures(maxAnisotropy);
    colorMap.repeat.set(2.4, 2.4);
    roughnessMap.repeat.set(2.4, 2.4);
    this.disposableTextures.push(colorMap, roughnessMap);

    // Abyss basin + drifting luminous twilight mist layer
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x060911, roughness: 0.96 }),
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -3.8;
    this.scene.add(abyss);

    const mistTex = this.createMistTexture(maxAnisotropy);
    this.disposableTextures.push(mistTex);
    this.mistMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(75, 75),
      new THREE.MeshBasicMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    this.mistMesh.rotation.x = -Math.PI / 2;
    this.mistMesh.position.y = -0.58;
    this.scene.add(this.mistMesh);

    // Basalt island blocks (floating columns extending beneath mist)
    const islandGeo = new THREE.BoxGeometry(0.95, 1.4, 0.95);
    const islandMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      roughnessMap,
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.16,
    });

    for (let z = 0; z < this.board.rows; z++) {
      for (let x = 0; x < this.board.cols; x++) {
        const kind = this.board.tiles[z][x];
        if (kind === 'mist' || kind === 'bridge') continue;
        const w = levelFourGridToWorld(x, z, this.board.cols, this.board.rows);
        const block = new THREE.Mesh(islandGeo, islandMat);
        block.position.set(w.x, -0.7, w.z);
        block.castShadow = true;
        block.receiveShadow = true;
        this.scene.add(block);
      }
    }

    // Paired Resonant Teleport Stone Rings
    for (const pair of this.board.rings) {
      const padTex = createRunePadTexture(pair.accentHex, maxAnisotropy);
      this.disposableTextures.push(padTex);

      const endpoints: { ep: 'a' | 'b'; coord: { x: number; z: number } }[] = [
        { ep: 'a', coord: pair.a },
        { ep: 'b', coord: pair.b },
      ];

      for (const { ep, coord } of endpoints) {
        const w = levelFourGridToWorld(coord.x, coord.z, this.board.cols, this.board.rows);
        const padMat = new THREE.MeshStandardMaterial({
          map: padTex,
          emissive: new THREE.Color(pair.accentNum),
          emissiveMap: padTex,
          emissiveIntensity: 0.95,
          roughness: 0.4,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(w.x, 0.015, w.z);
        this.scene.add(pad);

        // Upright resonant stone ring framing the pad edge cleanly
        const haloMat = new THREE.MeshStandardMaterial({
          color: pair.accentNum,
          emissive: pair.accentNum,
          emissiveIntensity: 0.85,
          roughness: 0.25,
          metalness: 0.4,
        });
        const haloMesh = new THREE.Mesh(
          new THREE.TorusGeometry(0.46, 0.045, 10, 28),
          haloMat,
        );
        haloMesh.rotation.x = Math.PI / 2;
        haloMesh.position.set(w.x, 0.08, w.z);
        this.scene.add(haloMesh);

        this.ringVisuals.push({
          pair,
          endpoint: ep,
          x: coord.x,
          z: coord.z,
          haloMesh,
          pulseTimer: 0,
        });
      }
    }

    // Chime Bridge Switches & Submerged Mist Causeway Spans
    const bridgeGeo = new THREE.BoxGeometry(0.92, 0.42, 0.92);
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x2d3b52,
      emissive: 0x0f766e,
      emissiveIntensity: 0.24,
      roughness: 0.62,
      metalness: 0.25,
    });

    for (const b of this.board.bridges) {
      const spanMeshes: THREE.Mesh[] = [];
      for (const s of b.spans) {
        const sw = levelFourGridToWorld(s.x, s.z, this.board.cols, this.board.rows);
        const span = new THREE.Mesh(bridgeGeo, bridgeMat.clone());
        span.position.set(sw.x, -1.35, sw.z);
        span.castShadow = true;
        span.receiveShadow = true;
        this.scene.add(span);
        spanMeshes.push(span);
      }

      const cw = levelFourGridToWorld(
        b.switchCoord.x,
        b.switchCoord.z,
        this.board.cols,
        this.board.rows,
      );
      const switchMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xd97706,
        emissiveIntensity: 0.8,
        roughness: 0.3,
        metalness: 0.45,
      });
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.42, 0.06, 16),
        switchMat,
      );
      disc.position.set(cw.x, 0.03, cw.z);
      this.scene.add(disc);

      const switchCrystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        switchMat,
      );
      switchCrystal.position.set(cw.x, 0.28, cw.z);
      this.scene.add(switchCrystal);

      this.bridgeVisuals.push({
        bridge: b,
        raised: false,
        anim: 0,
        spanMeshes,
        switchCrystal,
        switchMat,
      });
    }

    // Final Echo Monolith Altar Goal Pad
    const gw = levelFourGridToWorld(this.board.goal.x, this.board.goal.z, this.board.cols, this.board.rows);
    const goalTex = createRunePadTexture('#34D399', maxAnisotropy);
    this.disposableTextures.push(goalTex);
    const goalPad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshStandardMaterial({
        map: goalTex,
        emissive: new THREE.Color(0x10b981),
        emissiveMap: goalTex,
        emissiveIntensity: 1.15,
        roughness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    goalPad.rotation.x = -Math.PI / 2;
    goalPad.position.set(gw.x, 0.016, gw.z);
    this.scene.add(goalPad);

    this.goalRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.48, 4),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x34d399,
        emissiveIntensity: 1.0,
      }),
    );
    this.goalRingMesh.rotation.x = -Math.PI / 2;
    this.goalRingMesh.rotation.z = Math.PI / 4;
    this.goalRingMesh.position.set(gw.x, 0.022, gw.z);
    this.scene.add(this.goalRingMesh);
  }

  private initPlayerRig(initialSkin: HubPlayerSkin): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelFourGridToWorld(
      this.gridX,
      this.gridZ,
      this.board.cols,
      this.board.rows,
    );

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
    this.contactShadow.position.set(startWorld.x, 0.018, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.4, 180);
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

  setHeldDirection(dir: CardinalDirection | null): void {
    this.heldDir = dir;
  }

  requestStep(dir: CardinalDirection): void {
    if (this.paused || this.disposed || this.completed || this.isTeleporting) return;
    if (this.isRolling) {
      this.bufferedDir = dir;
      return;
    }
    this.tryBeginRoll(dir);
  }

  resetBoard(): void {
    this.isRolling = false;
    this.isTeleporting = false;
    this.teleportTimer = 0;
    this.rollDir = null;
    this.bufferedDir = null;
    this.rollProgress = 0;

    this.gridX = this.board.spawn.x;
    this.gridZ = this.board.spawn.z;
    this.moves = 0;
    this.completed = false;
    this.raisedBridgeIds.clear();

    for (const bv of this.bridgeVisuals) {
      bv.raised = false;
      bv.anim = 0;
      bv.switchCrystal.visible = true;
      bv.switchMat.color.setHex(0xfbbf24);
      bv.switchMat.emissive.setHex(0xd97706);
      for (const sm of bv.spanMeshes) {
        sm.position.y = -1.35;
      }
    }

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelFourGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
    this.rollPivot.position.set(w.x, 0, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.scale.set(1, 1, 1);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, 0.018, w.z);
    this.contactShadow.scale.set(1, 1, 1);

    this.sound.playStepImpact();
    this.emitState();
  }

  private isTileWalkable(x: number, z: number): boolean {
    if (x < 0 || x >= this.board.cols || z < 0 || z >= this.board.rows) return false;
    const kind = this.board.tiles[z][x];
    if (kind === 'mist') return false;
    if (kind === 'bridge') {
      return this.bridgeVisuals.some(
        (bv) => bv.raised && bv.bridge.spans.some((s) => s.x === x && s.z === z),
      );
    }
    return true;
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

  private tryBeginRoll(inputDir: CardinalDirection): void {
    const dir = this.resolveScreenDirection(inputDir);
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nx = this.gridX + dx;
    const nz = this.gridZ + dz;

    if (!this.isTileWalkable(nx, nz)) {
      const isUnraisedBridge =
        nx >= 0 &&
        nx < this.board.cols &&
        nz >= 0 &&
        nz < this.board.rows &&
        this.board.tiles[nz][nx] === 'bridge';
      this.triggerBlockedBump(
        dx,
        dz,
        isUnraisedBridge ? 'Causeway submerged — chime its switch first' : 'Basin mist abyss ahead',
      );
      return;
    }

    const cw = levelFourGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(cw.x + dx * 0.5, 0, cw.z + dz * 0.5);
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

    const nw = levelFourGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, 0, nw.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(nw.x, 0.018, nw.z);

    this.isRolling = false;
    this.rollDir = null;

    // 1. Check Chime Switch
    const chimeBridge = this.bridgeVisuals.find(
      (bv) => bv.bridge.switchCoord.x === this.gridX && bv.bridge.switchCoord.z === this.gridZ,
    );
    if (chimeBridge && !chimeBridge.raised) {
      chimeBridge.raised = true;
      this.raisedBridgeIds.add(chimeBridge.bridge.id);
      chimeBridge.switchMat.color.setHex(0x34d399);
      chimeBridge.switchMat.emissive.setHex(0x10b981);
      this.sound.playPortalChime(3);
      this.callbacks.onHintNotice(`${chimeBridge.bridge.label} raised from the mist!`);
      this.emitState();
    } else if (this.gridX === this.board.goal.x && this.gridZ === this.board.goal.z) {
      // 2. Check Echo Goal
      this.completed = true;
      this.sound.playPortalChime(4);
      this.callbacks.onHintNotice('Echo Causeway crossed — sanctum reached!');
      this.emitState();
      this.bufferedDir = null;
      return;
    } else {
      // 3. Check Paired Resonant Teleport Ring
      const landedRing = this.ringVisuals.find(
        (rv) => rv.x === this.gridX && rv.z === this.gridZ,
      );
      if (landedRing) {
        const partner = landedRing.endpoint === 'a' ? landedRing.pair.b : landedRing.pair.a;
        landedRing.pulseTimer = 1;
        this.isTeleporting = true;
        this.teleportTimer = 0;
        this.teleportFromWorld.set(nw.x, 0, nw.z);
        this.teleportToCoord = { x: partner.x, z: partner.z };
        this.bufferedDir = null;
        this.sound.playPortalChime(1);
        this.callbacks.onHintNotice(`${landedRing.pair.label} resonated across the mist`);
        this.emitState();
        return;
      }
      this.sound.playStepImpact();
      this.emitState();
    }

    if (!this.completed && !this.isTeleporting) {
      const queued = this.bufferedDir ?? this.heldDir;
      this.bufferedDir = null;
      if (queued) {
        this.tryBeginRoll(queued);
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
      raisedBridgeCount: this.raisedBridgeIds.size,
      totalBridges: this.board.bridges.length,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    if (this.mistMesh.material instanceof THREE.MeshBasicMaterial && this.mistMesh.material.map) {
      this.mistMesh.material.map.offset.x = (elapsed * 0.018) % 1;
      this.mistMesh.material.map.offset.y = (elapsed * 0.011) % 1;
    }

    if (this.isTeleporting) {
      this.teleportTimer = Math.min(1, this.teleportTimer + delta / TELEPORT_DURATION);
      const t = this.teleportTimer;
      const toWorld = levelFourGridToWorld(
        this.teleportToCoord.x,
        this.teleportToCoord.z,
        this.board.cols,
        this.board.rows,
      );

      if (t < 0.5) {
        const shrink = 1 - t * 2;
        this.cubeGroup.scale.setScalar(Math.max(0.05, shrink));
        this.cubeGroup.position.y = 0.5 + t * 1.4;
      } else {
        this.gridX = this.teleportToCoord.x;
        this.gridZ = this.teleportToCoord.z;
        this.rollPivot.position.set(toWorld.x, 0, toWorld.z);
        this.contactShadow.position.set(toWorld.x, 0.018, toWorld.z);
        const grow = (t - 0.5) * 2;
        this.cubeGroup.scale.setScalar(Math.max(0.05, grow));
        this.cubeGroup.position.y = 0.5 + (1 - grow) * 0.7;
      }

      if (this.teleportTimer >= 1) {
        this.isTeleporting = false;
        this.cubeGroup.scale.set(1, 1, 1);
        this.cubeGroup.position.y = 0.5;
        this.emitState();
      }
    } else if (this.isRolling && this.rollDir) {
      this.rollProgress = Math.min(1, this.rollProgress + delta / ROLL_DURATION);
      const t = this.rollProgress;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.rollPivot.quaternion.setFromAxisAngle(
        this.rollAxis,
        eased * this.rollTargetAngle,
      );

      const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
      const base = levelFourGridToWorld(this.gridX, this.gridZ, this.board.cols, this.board.rows);
      const ix = base.x + dx * eased;
      const iz = base.z + dz * eased;
      this.contactShadow.position.set(ix, 0.018, iz);

      if (this.rollProgress >= 1) {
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

    // Animate resonant rings & chime causeway bridges rising from the mist
    for (const rv of this.ringVisuals) {
      rv.haloMesh.position.y = 0.08 + Math.sin(elapsed * 2.5 + rv.x) * 0.025;
      if (rv.pulseTimer > 0) {
        rv.pulseTimer = Math.max(0, rv.pulseTimer - delta * 2.5);
        rv.haloMesh.scale.setScalar(1 + Math.sin(rv.pulseTimer * Math.PI) * 0.35);
      } else {
        rv.haloMesh.scale.set(1, 1, 1);
      }
    }

    for (const bv of this.bridgeVisuals) {
      const target = bv.raised ? 1 : 0;
      bv.anim = THREE.MathUtils.damp(bv.anim, target, 7.5, delta);
      const bridgeY = THREE.MathUtils.lerp(-1.35, -0.21, bv.anim);
      for (const sm of bv.spanMeshes) {
        sm.position.y = bridgeY;
      }
      bv.switchCrystal.rotation.y += delta * (bv.raised ? 3.2 : 1.3);
      bv.switchCrystal.position.y = 0.28 + Math.sin(elapsed * 2.8) * 0.04;
    }

    this.goalRingMesh.scale.setScalar(1 + Math.sin(elapsed * 2.8) * 0.06);

    this.currentTheta = THREE.MathUtils.damp(this.currentTheta, this.desiredTheta, 9, delta);
    this.currentPhi = THREE.MathUtils.damp(this.currentPhi, this.desiredPhi, 9, delta);
    this.currentRadius = THREE.MathUtils.damp(this.currentRadius, this.desiredRadius, 9, delta);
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
