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
  buildLevelThreeBoard,
  directionToYawRadians,
  LevelThreeBoardData,
  levelThreeGridToWorld,
  QuarryPrismConfig,
  rotateDirectionClockwise,
  traceAmberQuarryBeams,
} from './level-three-data';
import { createHubTwilightZenithCubeMesh } from './twilight-zenith-textures';
import { createHubWeimarTextileCubeMesh } from './weimar-textile-textures';

export interface LevelThreeCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    moves: number;
    litCount: number;
    totalReceptors: number;
    altarUnlocked: boolean;
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface PrismVisual {
  config: QuarryPrismConfig;
  turretGroup: THREE.Group;
  crystalMat: THREE.MeshStandardMaterial;
  dialRingMat: THREE.MeshStandardMaterial;
  dialPadMesh: THREE.Mesh;
  currentDir: CardinalDirection;
  currentYaw: number;
  targetYaw: number;
  pressAnim: number;
}

interface ReceptorVisual {
  id: string;
  crystalMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const ROOM_CENTER = new THREE.Vector3(0, 0.35, 0);
const DEFAULT_ORBIT_THETA = 0.58;
const DEFAULT_ORBIT_PHI = 0.94;
const DEFAULT_ORBIT_RADIUS = 19.5;
const MIN_ORBIT_RADIUS = 9.5;
const MAX_ORBIT_RADIUS = 32.0;
const MIN_ORBIT_PHI = 0.28;
const MAX_ORBIT_PHI = 1.42;
const ROLL_DURATION = 0.145;
const BEAM_HEIGHT_Y = 0.56;

export class LevelThreeEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelThreeCallbacks;
  private readonly board: LevelThreeBoardData = buildLevelThreeBoard();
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
  private altarUnlocked = false;
  private completed = false;
  private litCount = 0;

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

  // Quarry beam visuals
  private prismVisuals: PrismVisual[] = [];
  private receptorVisuals: ReceptorVisual[] = [];
  private beamGroup!: THREE.Group;
  private goalPadMat!: THREE.MeshStandardMaterial;
  private goalRingMat!: THREE.MeshStandardMaterial;
  private goalRingMesh!: THREE.Mesh;
  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSkin: HubPlayerSkin,
    callbacks: LevelThreeCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initQuarryBoard();
    this.initPlayerRig(initialSkin);
    this.initCamera();
    this.attachEvents();
    this.refreshBeams(false);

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
    const twilight = new THREE.Color(0x0d111a);
    this.scene.background = twilight;
    this.scene.fog = new THREE.FogExp2(0x0d111a, 0.012);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x647db0, 0x0f141e, 1.25);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffb86b, 2.35);
    this.sunLight.position.set(-18, 24, 10);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 75;
    const d = 12;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const sunRig = createTwilightSunRig(new THREE.Vector3(-18, 22, 10), false);
    this.scene.add(sunRig);

    const rim = new THREE.DirectionalLight(0x637db5, 0.65);
    rim.position.set(16, 12, -16);
    this.scene.add(rim);
  }

  private initQuarryBoard(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, roughnessMap } = createBasaltGridTextures(maxAnisotropy);
    colorMap.repeat.set(2.2, 2.2);
    roughnessMap.repeat.set(2.2, 2.2);
    this.disposableTextures.push(colorMap, roughnessMap);

    // Deep quarry bedrock floor beneath stepped pits
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x080b12, roughness: 0.96 }),
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -3.4;
    this.scene.add(abyss);

    // Stepped excavation pit under-slab so sunken prism/lens pits have layered walls
    const pitBed = new THREE.Mesh(
      new THREE.BoxGeometry(11.6, 0.8, 11.6),
      new THREE.MeshStandardMaterial({ color: 0x131823, roughness: 0.9, metalness: 0.14 }),
    );
    pitBed.position.set(0, -1.4, 0);
    pitBed.receiveShadow = true;
    this.scene.add(pitBed);

    const basaltWalkMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      roughnessMap,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.14,
    });
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0x262f40,
      roughness: 0.76,
      metalness: 0.2,
    });
    const pitStepMat = new THREE.MeshStandardMaterial({
      color: 0x1a212e,
      roughness: 0.85,
      metalness: 0.15,
    });

    const walkGeo = new THREE.BoxGeometry(0.96, 1.0, 0.96);
    const pitGeo = new THREE.BoxGeometry(0.96, 0.65, 0.96);

    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const kind = this.board.tiles[z][x];
        const w = levelThreeGridToWorld(x, z, this.board.size);

        if (kind === 'cliff') {
          const h = this.board.cliffHeights[z][x];
          const cliffMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.96, h + 1.0, 0.96),
            cliffMat,
          );
          cliffMesh.position.set(w.x, (h - 1.0) * 0.5, w.z);
          cliffMesh.castShadow = true;
          cliffMesh.receiveShadow = true;
          this.scene.add(cliffMesh);
          continue;
        }

        if (kind === 'pit-prism' || kind === 'pit-lens') {
          // Stepped excavation recess (-0.68u below walkway)
          const pitMesh = new THREE.Mesh(pitGeo, pitStepMat);
          pitMesh.position.set(w.x, -1.0, w.z);
          pitMesh.receiveShadow = true;
          this.scene.add(pitMesh);
          continue;
        }

        if (kind === 'emitter' || kind === 'receptor') {
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.0, 0.96), cliffMat);
          plinth.position.set(w.x, 0.0, w.z);
          plinth.castShadow = true;
          plinth.receiveShadow = true;
          this.scene.add(plinth);
          continue;
        }

        const block = new THREE.Mesh(walkGeo, basaltWalkMat);
        block.position.set(w.x, -0.5, w.z);
        block.receiveShadow = true;
        block.castShadow = true;
        this.scene.add(block);
      }
    }

    // Solar Emitter Brazier
    const emWorld = levelThreeGridToWorld(
      this.board.emitter.x,
      this.board.emitter.z,
      this.board.size,
    );
    const emitterOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf97316,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      }),
    );
    emitterOrb.position.set(emWorld.x + 0.16, BEAM_HEIGHT_Y, emWorld.z);
    this.scene.add(emitterOrb);

    // 4 Sunken Amber Crystal Prisms + Carved Floor Dials
    const prismCrystalGeo = new THREE.OctahedronGeometry(0.36, 0);
    const pointerGeo = new THREE.ConeGeometry(0.14, 0.38, 4);
    pointerGeo.rotateX(Math.PI / 2);

    for (const p of this.board.prisms) {
      const pw = levelThreeGridToWorld(p.gridX, p.gridZ, this.board.size);

      // Stepped basalt pedestal rising from sunken excavation pit
      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.44, 0.92, 6),
        cliffMat,
      );
      pedestal.position.set(pw.x, -0.22, pw.z);
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      this.scene.add(pedestal);

      const turretGroup = new THREE.Group();
      turretGroup.position.set(pw.x, BEAM_HEIGHT_Y, pw.z);

      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0xfb923c,
        emissive: 0xea580c,
        emissiveIntensity: 0.9,
        roughness: 0.18,
        metalness: 0.25,
      });
      const crystal = new THREE.Mesh(prismCrystalGeo, crystalMat);
      crystal.castShadow = true;
      turretGroup.add(crystal);

      // Directional beam nozzle pointing along turret local +Z
      const pointer = new THREE.Mesh(
        pointerGeo,
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.1,
          roughness: 0.25,
        }),
      );
      pointer.position.set(0, 0, 0.4);
      turretGroup.add(pointer);

      const initYaw = directionToYawRadians(p.initialDir);
      turretGroup.rotation.y = initYaw;
      this.scene.add(turretGroup);

      // Floor Dial on walkable quarry ledge
      const dw = levelThreeGridToWorld(p.dialX, p.dialZ, this.board.size);
      const dialRingMat = new THREE.MeshStandardMaterial({
        color: 0xfb923c,
        emissive: 0xea580c,
        emissiveIntensity: 0.75,
        roughness: 0.35,
        metalness: 0.45,
      });
      const dialPadMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.42, 0.06, 16),
        dialRingMat,
      );
      dialPadMesh.position.set(dw.x, 0.03, dw.z);
      dialPadMesh.receiveShadow = true;
      this.scene.add(dialPadMesh);

      const dialInner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.075, 4),
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.6,
          metalness: 0.3,
        }),
      );
      dialInner.position.set(dw.x, 0.032, dw.z);
      dialInner.rotation.y = Math.PI / 4;
      this.scene.add(dialInner);

      this.prismVisuals.push({
        config: p,
        turretGroup,
        crystalMat,
        dialRingMat,
        dialPadMesh,
        currentDir: p.initialDir,
        currentYaw: initYaw,
        targetYaw: initYaw,
        pressAnim: 0,
      });
    }

    // 3 Quarry Receptor Crystals (2 sunken pit pass-through lenses + 1 east collector)
    for (const r of this.board.receptors) {
      const rw = levelThreeGridToWorld(r.gridX, r.gridZ, this.board.size);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0x475569,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.3,
      });
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0x475569,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      });

      if (r.passThrough) {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.9, 6), cliffMat);
        ped.position.set(rw.x, -0.22, rw.z);
        this.scene.add(ped);

        const torus = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 10, 24), ringMat);
        torus.position.set(rw.x, BEAM_HEIGHT_Y, rw.z);
        this.scene.add(torus);

        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), crystalMat);
        core.position.set(rw.x, BEAM_HEIGHT_Y, rw.z);
        this.scene.add(core);
      } else {
        const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), crystalMat);
        lens.position.set(rw.x - 0.14, BEAM_HEIGHT_Y, rw.z);
        this.scene.add(lens);

        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 24), ringMat);
        collar.rotation.y = Math.PI / 2;
        collar.position.set(rw.x - 0.18, BEAM_HEIGHT_Y, rw.z);
        this.scene.add(collar);
      }

      this.receptorVisuals.push({ id: r.id, crystalMat, ringMat });
    }

    // Exit Seal Goal Pad (locked until all 3 sunbeam receptors are lit)
    const gw = levelThreeGridToWorld(this.board.goal.x, this.board.goal.z, this.board.size);
    const goalTex = createRunePadTexture('#fb923c', maxAnisotropy);
    this.disposableTextures.push(goalTex);
    this.goalPadMat = new THREE.MeshStandardMaterial({
      map: goalTex,
      emissive: new THREE.Color(0x475569),
      emissiveMap: goalTex,
      emissiveIntensity: 0.3,
      roughness: 0.5,
      metalness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const goalPad = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), this.goalPadMat);
    goalPad.rotation.x = -Math.PI / 2;
    goalPad.position.set(gw.x, 0.014, gw.z);
    goalPad.receiveShadow = true;
    this.scene.add(goalPad);

    this.goalRingMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0x475569,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    this.goalRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 4), this.goalRingMat);
    this.goalRingMesh.rotation.x = -Math.PI / 2;
    this.goalRingMesh.rotation.z = Math.PI / 4;
    this.goalRingMesh.position.set(gw.x, 0.02, gw.z);
    this.scene.add(this.goalRingMesh);

    this.beamGroup = new THREE.Group();
    this.scene.add(this.beamGroup);
  }

  private initPlayerRig(initialSkin: HubPlayerSkin): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelThreeGridToWorld(this.gridX, this.gridZ, this.board.size);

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
    this.contactShadow.position.set(startWorld.x, 0.016, startWorld.z);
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
    if (this.paused || this.disposed || this.completed) return;
    if (this.isRolling) {
      this.bufferedDir = dir;
      return;
    }
    this.tryBeginRoll(dir);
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

    for (const pv of this.prismVisuals) {
      pv.currentDir = pv.config.initialDir;
      const yaw = directionToYawRadians(pv.currentDir);
      pv.currentYaw = yaw;
      pv.targetYaw = yaw;
      pv.turretGroup.rotation.y = yaw;
      pv.pressAnim = 0;
      pv.dialPadMesh.position.y = 0.03;
    }

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelThreeGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.position.set(w.x, 0, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.identity();
    this.contactShadow.position.set(w.x, 0.016, w.z);

    this.refreshBeams(false);
    this.sound.playStepImpact();
    this.emitState();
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

    if (nx < 0 || nx >= this.board.size || nz < 0 || nz >= this.board.size) {
      this.triggerBlockedBump(dx, dz, 'Quarry rim ahead');
      return;
    }

    const kind = this.board.tiles[nz][nx];
    if (kind === 'cliff' || kind === 'emitter' || kind === 'receptor') {
      this.triggerBlockedBump(dx, dz, 'Stepped basalt cliff ahead');
      return;
    }
    if (kind === 'pit-prism' || kind === 'pit-lens') {
      this.triggerBlockedBump(dx, dz, 'Sunken prism pit — use floor dials to rotate');
      return;
    }

    const cw = levelThreeGridToWorld(this.gridX, this.gridZ, this.board.size);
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

    const nw = levelThreeGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, 0, nw.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(nw.x, 0.016, nw.z);

    this.isRolling = false;
    this.rollDir = null;

    const dialPrism = this.prismVisuals.find(
      (pv) => pv.config.dialX === this.gridX && pv.config.dialZ === this.gridZ,
    );

    if (dialPrism) {
      dialPrism.currentDir = rotateDirectionClockwise(dialPrism.currentDir);
      dialPrism.targetYaw -= Math.PI / 2;
      dialPrism.pressAnim = 1;
      this.refreshBeams(true);
    } else if (this.gridX === this.board.goal.x && this.gridZ === this.board.goal.z) {
      if (this.altarUnlocked) {
        this.completed = true;
        this.sound.playPortalChime(4);
        this.callbacks.onHintNotice('Amber Quarry beams aligned — exit seal cleared!');
      } else {
        this.sound.playStepImpact();
        this.callbacks.onHintNotice(
          `Exit seal locked (${this.litCount}/${this.board.receptors.length} collectors lit)`,
        );
      }
    } else {
      this.sound.playStepImpact();
    }

    this.emitState();

    if (!this.completed) {
      const queued = this.bufferedDir ?? this.heldDir;
      this.bufferedDir = null;
      if (queued) {
        this.tryBeginRoll(queued);
      }
    } else {
      this.bufferedDir = null;
    }
  }

  private refreshBeams(playChimeOnChange: boolean): void {
    // Clear existing beam meshes cleanly
    while (this.beamGroup.children.length > 0) {
      const child = this.beamGroup.children[0];
      this.beamGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material?.dispose();
        }
      }
    }

    const dirMap = new Map<string, CardinalDirection>();
    for (const pv of this.prismVisuals) {
      dirMap.set(pv.config.id, pv.currentDir);
    }

    const prevUnlocked = this.altarUnlocked;
    const prevLit = this.litCount;
    const trace = traceAmberQuarryBeams(this.board, dirMap);
    this.litCount = trace.litReceptorIds.length;
    this.altarUnlocked = trace.allLit;

    // Build luminous golden-orange volumetric sunbeam cylinders
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    for (const seg of trace.segments) {
      const a = levelThreeGridToWorld(seg.fromX, seg.fromZ, this.board.size);
      const b = levelThreeGridToWorld(seg.toX, seg.toZ, this.board.size);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;

      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;

      const coreGeo = new THREE.CylinderGeometry(0.06, 0.06, len, 8);
      coreGeo.rotateX(Math.PI / 2);
      const coreMesh = new THREE.Mesh(coreGeo, coreMat.clone());
      coreMesh.position.set(midX, BEAM_HEIGHT_Y, midZ);
      coreMesh.lookAt(b.x, BEAM_HEIGHT_Y, b.z);
      this.beamGroup.add(coreMesh);

      const glowGeo = new THREE.CylinderGeometry(0.16, 0.16, len, 10);
      glowGeo.rotateX(Math.PI / 2);
      const glowMesh = new THREE.Mesh(glowGeo, glowMat.clone());
      glowMesh.position.set(midX, BEAM_HEIGHT_Y, midZ);
      glowMesh.lookAt(b.x, BEAM_HEIGHT_Y, b.z);
      this.beamGroup.add(glowMesh);
    }
    coreMat.dispose();
    glowMat.dispose();

    // Update receptor glow state
    for (const rv of this.receptorVisuals) {
      const lit = trace.litReceptorIds.includes(rv.id);
      rv.crystalMat.color.setHex(lit ? 0xfef08a : 0x64748b);
      rv.crystalMat.emissive.setHex(lit ? 0xf59e0b : 0x475569);
      rv.crystalMat.emissiveIntensity = lit ? 1.5 : 0.35;
      rv.ringMat.color.setHex(lit ? 0xfbbf24 : 0x94a3b8);
      rv.ringMat.emissive.setHex(lit ? 0xf59e0b : 0x475569);
      rv.ringMat.emissiveIntensity = lit ? 1.15 : 0.35;
    }

    // Update goal altar lock/unlock state
    if (this.altarUnlocked) {
      this.goalPadMat.emissive.setHex(0x34d399);
      this.goalPadMat.emissiveIntensity = 1.25;
      this.goalRingMat.color.setHex(0x34d399);
      this.goalRingMat.emissive.setHex(0x34d399);
      this.goalRingMat.emissiveIntensity = 1.1;
    } else {
      this.goalPadMat.emissive.setHex(0xfb923c);
      this.goalPadMat.emissiveIntensity = 0.32;
      this.goalRingMat.color.setHex(0x64748b);
      this.goalRingMat.emissive.setHex(0x475569);
      this.goalRingMat.emissiveIntensity = 0.35;
    }

    if (playChimeOnChange) {
      if (this.altarUnlocked && !prevUnlocked) {
        this.sound.playPortalChime(3);
        this.callbacks.onHintNotice('All 3 collectors energized — step onto the green Exit Altar!');
      } else if (this.litCount > prevLit) {
        this.sound.playPortalChime(Math.min(this.litCount, 2));
        this.callbacks.onHintNotice(
          `Sunbeam rotated (${this.litCount}/${this.board.receptors.length} collectors lit)`,
        );
      } else {
        this.sound.playPortalChime(0);
      }
    }
  }

  private emitState(): void {
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      moves: this.moves,
      litCount: this.litCount,
      totalReceptors: this.board.receptors.length,
      altarUnlocked: this.altarUnlocked,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    if (this.isRolling && this.rollDir) {
      this.rollProgress = Math.min(1, this.rollProgress + delta / ROLL_DURATION);
      const t = this.rollProgress;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.rollPivot.quaternion.setFromAxisAngle(
        this.rollAxis,
        eased * this.rollTargetAngle,
      );

      const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
      const base = levelThreeGridToWorld(this.gridX, this.gridZ, this.board.size);
      const ix = base.x + dx * eased;
      const iz = base.z + dz * eased;
      this.contactShadow.position.set(ix, 0.016, iz);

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

    for (const pv of this.prismVisuals) {
      pv.currentYaw = THREE.MathUtils.damp(pv.currentYaw, pv.targetYaw, 10, delta);
      pv.turretGroup.rotation.y = pv.currentYaw;
      if (pv.pressAnim > 0) {
        pv.pressAnim = Math.max(0, pv.pressAnim - delta * 3.5);
        pv.dialPadMesh.position.y = 0.03 - Math.sin(pv.pressAnim * Math.PI) * 0.02;
      }
    }

    if (this.altarUnlocked) {
      this.goalRingMesh.scale.setScalar(1 + Math.sin(elapsed * 3.2) * 0.06);
    }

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
