import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createContactShadowTexture } from '../engine/procedural-textures';
import { SoundSynth } from '../engine/sound-synth';
import { CardinalDirection } from '../world/world-types';
import {
  buildLevelFourteenBoard,
  formatWeimarThreadLabel,
  INITIAL_WEIMAR_ORIENTATION,
  LevelFourteenBoardData,
  LevelFourteenLoomTarget,
  levelFourteenGridToWorld,
  rollWeimarOrientation,
  WeimarCubeOrientation,
  WeimarThreadColor,
} from './level-fourteen-data';
import {
  createDraftingCuttingMatTexture,
  createWeimarShuttleCubeMesh,
  createWeimarTileTexture,
} from './weimar-textile-textures';

export interface LevelFourteenCallbacks {
  onStateChange: (payload: {
    gridX: number;
    gridZ: number;
    moves: number;
    orientation: WeimarCubeOrientation;
    wovenIds: string[];
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface LoomTileVisual {
  target: LevelFourteenLoomTarget;
  mesh: THREE.Mesh;
  topMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
  frameMesh: THREE.Mesh;
  woven: boolean;
  pulseTimer: number;
  mismatchTimer: number;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const DEFAULT_ZOOM = 6.2;
const MIN_ZOOM = 3.8;
const MAX_ZOOM = 11.5;
const CAMERA_OFFSET = new THREE.Vector3(11.5, 16.5, 14.5);
const ROLL_DURATION = 0.15;
const CUBE_HALF = 0.48;

export class LevelFourteenEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelFourteenCallbacks;
  private readonly board: LevelFourteenBoardData = buildLevelFourteenBoard();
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

  // Shuttle cube state
  private gridX = this.board.spawn.x;
  private gridZ = this.board.spawn.z;
  private moves = 0;
  private orientation: WeimarCubeOrientation = { ...INITIAL_WEIMAR_ORIENTATION };
  private wovenIds = new Set<string>();
  private completed = false;

  private rollPivot!: THREE.Group;
  private shuttleMesh!: THREE.Mesh;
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

  // Textures & interactive loom tile visuals
  private loomVisuals: LoomTileVisual[] = [];
  private unwovenTextures!: Record<WeimarThreadColor, THREE.CanvasTexture>;
  private wovenTextures!: Record<WeimarThreadColor, THREE.CanvasTexture>;
  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: LevelFourteenCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initDraftingTableAndLoom();
    this.initShuttleRig();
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
    this.container.appendChild(canvas);
  }

  private initSceneAndLighting(): void {
    this.scene = new THREE.Scene();
    const studioVellum = new THREE.Color(0xeae3d5);
    this.scene.background = studioVellum;
    this.scene.fog = new THREE.FogExp2(0xeae3d5, 0.008);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x8b6f52, 1.15);
    hemi.position.set(0, 28, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff3de, 1.95);
    this.sunLight.position.set(13, 22, 11);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    const d = 11;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const coolRim = new THREE.DirectionalLight(0xbfdbfe, 0.58);
    coolRim.position.set(-14, 10, -14);
    this.scene.add(coolRim);
  }

  private initDraftingTableAndLoom(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Warm oak architectural drafting table surface extending across the studio view
    const oakTable = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x8b5e3c,
        roughness: 0.72,
        metalness: 0.05,
      }),
    );
    oakTable.position.set(0, -0.82, 0);
    oakTable.receiveShadow = true;
    this.scene.add(oakTable);

    // 2. Bauhaus charcoal cutting mat resting on the drafting table
    const cuttingMatTex = createDraftingCuttingMatTexture(maxAnisotropy);
    this.disposableTextures.push(cuttingMatTex);
    const cuttingMat = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 0.16, 10.2),
      new THREE.MeshStandardMaterial({
        map: cuttingMatTex,
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.06,
      }),
    );
    cuttingMat.position.set(0, -0.34, 0);
    cuttingMat.receiveShadow = true;
    this.scene.add(cuttingMat);

    // Masking-tape drafting corner tabs pinning the cutting mat to the oak table
    const tapeMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const tapeCorners: [number, number, number][] = [
      [-4.95, -4.95, Math.PI / 4],
      [4.95, -4.95, -Math.PI / 4],
      [-4.95, 4.95, -Math.PI / 4],
      [4.95, 4.95, Math.PI / 4],
    ];
    for (const [tx, tz, rot] of tapeCorners) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.024, 0.42), tapeMat);
      tape.position.set(tx, -0.245, tz);
      tape.rotation.y = rot;
      tape.receiveShadow = true;
      this.scene.add(tape);
    }

    // 3. Recessed textile loom backing mat inside the timber loom frame
    const linenBed = new THREE.Mesh(
      new THREE.BoxGeometry(7.24, 0.14, 7.24),
      new THREE.MeshStandardMaterial({
        color: 0xc9beab,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    linenBed.position.set(0, -0.2, 0);
    linenBed.receiveShadow = true;
    this.scene.add(linenBed);

    // 4. Timber loom outer frame (4 joined walnut rails) + brushed brass tension pins + warp strings
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      roughness: 0.56,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.28,
      metalness: 0.82,
    });

    const northRail = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.42, 0.52), walnutMat);
    northRail.position.set(0, -0.04, -3.86);
    northRail.castShadow = true;
    northRail.receiveShadow = true;
    this.scene.add(northRail);

    const southRail = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.42, 0.52), walnutMat);
    southRail.position.set(0, -0.04, 3.86);
    southRail.castShadow = true;
    southRail.receiveShadow = true;
    this.scene.add(southRail);

    const westRail = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 7.2), walnutMat);
    westRail.position.set(-3.86, -0.04, 0);
    westRail.castShadow = true;
    westRail.receiveShadow = true;
    this.scene.add(westRail);

    const eastRail = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 7.2), walnutMat);
    eastRail.position.set(3.86, -0.04, 0);
    eastRail.castShadow = true;
    eastRail.receiveShadow = true;
    this.scene.add(eastRail);

    // Corner brass brackets & tension pins along north/south rails
    const cornerOffsets: [number, number][] = [
      [-3.86, -3.86],
      [3.86, -3.86],
      [-3.86, 3.86],
      [3.86, 3.86],
    ];
    for (const [cx, cz] of cornerOffsets) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.58), brassMat);
      bracket.position.set(cx, -0.04, cz);
      bracket.castShadow = true;
      this.scene.add(bracket);
    }

    const pinGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 12);
    const warpPositions: number[] = [];
    for (let x = 0; x < this.board.size; x++) {
      const worldX = levelFourteenGridToWorld(x, 0, this.board.size).x;
      for (const offset of [-0.24, 0.24]) {
        const px = worldX + offset;
        const northPin = new THREE.Mesh(pinGeo, brassMat);
        northPin.position.set(px, 0.21, -3.86);
        northPin.castShadow = true;
        this.scene.add(northPin);

        const southPin = new THREE.Mesh(pinGeo, brassMat);
        southPin.position.set(px, 0.21, 3.86);
        southPin.castShadow = true;
        this.scene.add(southPin);

        warpPositions.push(px, -0.105, -3.6, px, -0.105, 3.6);
      }
    }
    const warpGeo = new THREE.BufferGeometry();
    warpGeo.setAttribute('position', new THREE.Float32BufferAttribute(warpPositions, 3));
    const warpLines = new THREE.LineSegments(
      warpGeo,
      new THREE.LineBasicMaterial({ color: 0xf4efe6, transparent: true, opacity: 0.55 }),
    );
    this.scene.add(warpLines);

    // 5. Drafting table props around the cutting mat (Bauhaus Architect studio feel)
    this.addDraftingTableProps();

    // 6. 7x7 Textile Grid Tiles (Linen walkways, Spawn Dock, Loom Rule Tiles, Timber Pegs)
    const linenTex = createWeimarTileTexture('linen', false, maxAnisotropy);
    const spawnTex = createWeimarTileTexture('spawn', false, maxAnisotropy);
    this.unwovenTextures = {
      ivory: createWeimarTileTexture('ivory', false, maxAnisotropy),
      crimson: createWeimarTileTexture('crimson', false, maxAnisotropy),
      charcoal: createWeimarTileTexture('charcoal', false, maxAnisotropy),
    };
    this.wovenTextures = {
      ivory: createWeimarTileTexture('ivory', true, maxAnisotropy),
      crimson: createWeimarTileTexture('crimson', true, maxAnisotropy),
      charcoal: createWeimarTileTexture('charcoal', true, maxAnisotropy),
    };
    this.disposableTextures.push(
      linenTex,
      spawnTex,
      this.unwovenTextures.ivory,
      this.unwovenTextures.crimson,
      this.unwovenTextures.charcoal,
      this.wovenTextures.ivory,
      this.wovenTextures.crimson,
      this.wovenTextures.charcoal,
    );

    const tileSideMat = new THREE.MeshStandardMaterial({
      color: 0x9b8973,
      roughness: 0.82,
      metalness: 0.04,
    });
    const linenTopMat = new THREE.MeshStandardMaterial({
      map: linenTex,
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.03,
    });
    const spawnTopMat = new THREE.MeshStandardMaterial({
      map: spawnTex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.08,
    });

    const tileGeo = new THREE.BoxGeometry(0.93, 0.14, 0.93);
    const pegBaseGeo = new THREE.BoxGeometry(0.7, 0.72, 0.7);
    const pegCapGeo = new THREE.BoxGeometry(0.44, 0.12, 0.44);
    const targetMap = new Map<string, LevelFourteenLoomTarget>();
    for (const target of this.board.targets) {
      targetMap.set(`${target.gridX},${target.gridZ}`, target);
    }

    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const kind = this.board.tiles[z][x];
        const w = levelFourteenGridToWorld(x, z, this.board.size);

        if (kind === 'peg') {
          // Base linen pad underneath the timber peg so grid stays continuous
          const basePad = new THREE.Mesh(tileGeo, [
            tileSideMat,
            tileSideMat,
            linenTopMat,
            tileSideMat,
            tileSideMat,
            tileSideMat,
          ]);
          basePad.position.set(w.x, -0.07, w.z);
          basePad.receiveShadow = true;
          this.scene.add(basePad);

          const pegMesh = new THREE.Mesh(pegBaseGeo, walnutMat);
          pegMesh.position.set(w.x, 0.36, w.z);
          pegMesh.castShadow = true;
          pegMesh.receiveShadow = true;
          this.scene.add(pegMesh);

          const capMesh = new THREE.Mesh(pegCapGeo, brassMat);
          capMesh.position.set(w.x, 0.78, w.z);
          capMesh.castShadow = true;
          this.scene.add(capMesh);
          continue;
        }

        if (kind === 'loom') {
          const target = targetMap.get(`${x},${z}`);
          if (!target) continue;

          const topMat = new THREE.MeshStandardMaterial({
            map: this.unwovenTextures[target.rule],
            color: 0xffffff,
            roughness: 0.76,
            metalness: 0.05,
            emissive: new THREE.Color(
              target.rule === 'ivory'
                ? 0xf4efe6
                : target.rule === 'crimson'
                  ? 0xdc2626
                  : 0x38bdf8,
            ),
            emissiveIntensity: 0.08,
          });
          const loomMesh = new THREE.Mesh(tileGeo, [
            tileSideMat,
            tileSideMat,
            topMat,
            tileSideMat,
            tileSideMat,
            tileSideMat,
          ]);
          loomMesh.position.set(w.x, -0.07, w.z);
          loomMesh.receiveShadow = true;
          this.scene.add(loomMesh);

          const frameColor =
            target.rule === 'ivory'
              ? 0xf4efe6
              : target.rule === 'crimson'
                ? 0xdc2626
                : 0x1e2430;
          const frameMat = new THREE.MeshStandardMaterial({
            color: frameColor,
            emissive: frameColor,
            emissiveIntensity: 0.25,
            roughness: 0.45,
          });
          const frameMesh = new THREE.Mesh(
            new THREE.RingGeometry(0.42, 0.47, 4),
            frameMat,
          );
          frameMesh.rotation.x = -Math.PI / 2;
          frameMesh.rotation.z = Math.PI / 4;
          frameMesh.position.set(w.x, 0.012, w.z);
          this.scene.add(frameMesh);

          this.loomVisuals.push({
            target,
            mesh: loomMesh,
            topMat,
            frameMat,
            frameMesh,
            woven: false,
            pulseTimer: 0,
            mismatchTimer: 0,
          });
        } else {
          const topMat = kind === 'spawn' ? spawnTopMat : linenTopMat;
          const tileMesh = new THREE.Mesh(tileGeo, [
            tileSideMat,
            tileSideMat,
            topMat,
            tileSideMat,
            tileSideMat,
            tileSideMat,
          ]);
          tileMesh.position.set(w.x, -0.07, w.z);
          tileMesh.receiveShadow = true;
          this.scene.add(tileMesh);
        }
      }
    }
  }

  private addDraftingTableProps(): void {
    const mahoganyMat = new THREE.MeshStandardMaterial({
      color: 0x5c2c1d,
      roughness: 0.48,
      metalness: 0.1,
    });
    const mapleMat = new THREE.MeshStandardMaterial({
      color: 0xe6d3b3,
      roughness: 0.44,
      metalness: 0.06,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.28,
      metalness: 0.8,
    });

    // West Architect T-Square resting alongside the timber loom
    const tHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.24, 3.6), mahoganyMat);
    tHead.position.set(-5.7, -0.14, 0);
    tHead.castShadow = true;
    tHead.receiveShadow = true;
    this.scene.add(tHead);

    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 8.8), mapleMat);
    tBlade.position.set(-5.58, -0.19, 0);
    tBlade.castShadow = true;
    tBlade.receiveShadow = true;
    this.scene.add(tBlade);

    const tBrass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 8.8), brassMat);
    tBrass.position.set(-5.32, -0.18, 0);
    this.scene.add(tBrass);

    // East Bauhaus Yellow 30-60 Drafting Set Square
    const triShape = new THREE.Shape();
    triShape.moveTo(0, 0);
    triShape.lineTo(1.85, 0);
    triShape.lineTo(0, 3.2);
    triShape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(0.4, 0.4);
    hole.lineTo(1.05, 0.4);
    hole.lineTo(0.4, 1.65);
    hole.closePath();
    triShape.holes.push(hole);

    const setSquare = new THREE.Mesh(
      new THREE.ExtrudeGeometry(triShape, { depth: 0.08, bevelEnabled: false }),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.34,
        metalness: 0.12,
        transparent: true,
        opacity: 0.9,
      }),
    );
    setSquare.rotation.x = -Math.PI / 2;
    setSquare.rotation.z = 0.28;
    setSquare.position.set(5.45, -0.24, 1.5);
    setSquare.castShadow = true;
    this.scene.add(setSquare);

    // East Crimson Carpenter Pencil
    const pencilBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 2.8, 6),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }),
    );
    pencilBody.rotation.x = Math.PI / 2;
    pencilBody.rotation.z = -0.24;
    pencilBody.position.set(5.75, -0.17, -2.1);
    pencilBody.castShadow = true;
    this.scene.add(pencilBody);

    const pencilTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.36, 6),
      mapleMat,
    );
    pencilTip.rotation.x = -Math.PI / 2;
    pencilTip.rotation.z = 0.24;
    pencilTip.position.set(5.38, -0.17, -3.62);
    this.scene.add(pencilTip);

    // South Cobalt Blueprint Scroll
    const blueprintScroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 4.4, 20),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.46, metalness: 0.12 }),
    );
    blueprintScroll.rotation.z = Math.PI / 2;
    blueprintScroll.position.set(-1.6, -0.12, 5.75);
    blueprintScroll.castShadow = true;
    this.scene.add(blueprintScroll);
  }

  private initShuttleRig(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);

    this.rollPivot = new THREE.Group();
    this.rollPivot.position.set(startWorld.x, 0, startWorld.z);

    const shuttle = createWeimarShuttleCubeMesh(maxAnisotropy);
    this.shuttleMesh = shuttle.mesh;
    this.shuttleMesh.position.set(0, CUBE_HALF, 0);
    this.disposableTextures.push(...shuttle.textures);
    this.rollPivot.add(this.shuttleMesh);
    this.scene.add(this.rollPivot);

    const shadowTex = createContactShadowTexture();
    this.disposableTextures.push(shadowTex);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 1.42),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, 0.015, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const h = this.currentZoomHalfHeight;

    this.camera = new THREE.OrthographicCamera(-h * aspect, h * aspect, h, -h, 0.1, 120);
    const startWorld = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.currentTarget.set(startWorld.x * 0.25, 0, startWorld.z * 0.25);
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

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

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

  setHeldDirection(dir: CardinalDirection | null): void {
    this.heldDir = dir;
  }

  resetCameraView(): void {
    this.desiredZoomHalfHeight = DEFAULT_ZOOM;
    const w = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.desiredTarget.set(w.x * 0.25, 0, w.z * 0.25);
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
    this.orientation = { ...INITIAL_WEIMAR_ORIENTATION };
    this.wovenIds.clear();
    this.completed = false;

    this.accumulatedQuat.identity();
    this.rollPivot.quaternion.identity();
    const w = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.position.set(w.x, 0, w.z);
    this.shuttleMesh.position.set(0, CUBE_HALF, 0);
    this.shuttleMesh.quaternion.identity();
    this.contactShadow.position.set(w.x, 0.015, w.z);
    this.desiredTarget.set(w.x * 0.25, 0, w.z * 0.25);

    for (const lv of this.loomVisuals) {
      lv.woven = false;
      lv.pulseTimer = 0;
      lv.mismatchTimer = 0;
      lv.mesh.position.y = -0.07;
      lv.topMat.map = this.unwovenTextures[lv.target.rule];
      lv.topMat.emissive.setHex(
        lv.target.rule === 'ivory'
          ? 0xf4efe6
          : lv.target.rule === 'crimson'
            ? 0xdc2626
            : 0x38bdf8,
      );
      lv.topMat.emissiveIntensity = 0.08;
      lv.topMat.needsUpdate = true;

      const frameHex =
        lv.target.rule === 'ivory'
          ? 0xf4efe6
          : lv.target.rule === 'crimson'
            ? 0xdc2626
            : 0x1e2430;
      lv.frameMat.color.setHex(frameHex);
      lv.frameMat.emissive.setHex(frameHex);
      lv.frameMat.emissiveIntensity = 0.25;
      lv.frameMesh.position.y = 0.012;
      lv.frameMesh.scale.set(1, 1, 1);
    }

    this.sound.playStepImpact();
    this.emitState();
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nx = this.gridX + dx;
    const nz = this.gridZ + dz;

    if (nx < 0 || nx >= this.board.size || nz < 0 || nz >= this.board.size) {
      this.triggerBlockedBump(dx, dz, 'Timber loom rail ahead');
      return;
    }

    if (this.board.tiles[nz][nx] === 'peg') {
      this.triggerBlockedBump(dx, dz, 'Blocked by timber heddle peg');
      return;
    }

    const cw = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(cw.x + dx * CUBE_HALF, 0, cw.z + dz * CUBE_HALF);
    this.shuttleMesh.position.set(-dx * CUBE_HALF, CUBE_HALF, -dz * CUBE_HALF);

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
    this.orientation = rollWeimarOrientation(this.orientation, this.rollDir);

    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat).normalize();

    const nw = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(nw.x, 0, nw.z);
    this.shuttleMesh.position.set(0, CUBE_HALF, 0);
    this.shuttleMesh.quaternion.copy(this.accumulatedQuat);

    this.desiredTarget.set(nw.x * 0.25, 0, nw.z * 0.25);
    this.contactShadow.position.set(nw.x, 0.015, nw.z);

    this.isRolling = false;
    const justWoveTile = this.checkLoomTile();
    this.rollDir = null;

    if (!justWoveTile) {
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

  private checkLoomTile(): boolean {
    const lv = this.loomVisuals.find(
      (item) => item.target.gridX === this.gridX && item.target.gridZ === this.gridZ,
    );
    if (!lv || lv.woven) return false;

    if (this.orientation.bottom === lv.target.rule) {
      lv.woven = true;
      lv.pulseTimer = 1;
      lv.mesh.position.y = -0.055;
      lv.topMat.map = this.wovenTextures[lv.target.rule];
      lv.topMat.emissive.setHex(0x10b981);
      lv.topMat.emissiveIntensity = 0.12;
      lv.topMat.needsUpdate = true;

      lv.frameMat.color.setHex(0xd4af37);
      lv.frameMat.emissive.setHex(0xd4af37);
      lv.frameMat.emissiveIntensity = 0.65;
      lv.frameMesh.position.y = 0.024;

      this.wovenIds.add(lv.target.id);
      this.sound.playPortalChime((this.wovenIds.size - 1) % 5);

      if (this.wovenIds.size === this.board.targets.length) {
        this.completed = true;
        for (const item of this.loomVisuals) {
          item.pulseTimer = 1;
        }
        this.callbacks.onHintNotice('Weimar tapestry woven — all 12 pattern tiles locked!');
      } else {
        this.callbacks.onHintNotice(
          `${formatWeimarThreadLabel(lv.target.rule)} thread woven (${this.wovenIds.size}/${this.board.targets.length})`,
        );
      }
      return true;
    }

    lv.mismatchTimer = 1;
    this.callbacks.onHintNotice(
      `Bottom face is ${formatWeimarThreadLabel(this.orientation.bottom)} — ${formatWeimarThreadLabel(lv.target.rule)} weave required`,
    );
    return false;
  }

  private emitState(): void {
    this.callbacks.onStateChange({
      gridX: this.gridX,
      gridZ: this.gridZ,
      moves: this.moves,
      orientation: { ...this.orientation },
      wovenIds: Array.from(this.wovenIds),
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
      const base = levelFourteenGridToWorld(this.gridX, this.gridZ, this.board.size);
      const ix = base.x + dx * eased;
      const iz = base.z + dz * eased;
      this.contactShadow.position.set(ix, 0.015, iz);
      const s = 1 + Math.sin(t * Math.PI) * 0.14;
      this.contactShadow.scale.set(s, s, 1);
      this.desiredTarget.set(ix * 0.25, 0, iz * 0.25);

      if (this.rollProgress >= 1) {
        this.contactShadow.scale.set(1, 1, 1);
        this.finishRoll();
      }
    } else if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - delta * 7.5);
      const nudge = Math.sin(this.bumpTimer * Math.PI) * 0.12;
      this.shuttleMesh.position.set(
        this.bumpDirVec.x * nudge,
        CUBE_HALF,
        this.bumpDirVec.z * nudge,
      );
      if (this.bumpTimer === 0) {
        this.shuttleMesh.position.set(0, CUBE_HALF, 0);
      }
    }

    // Smooth camera follow and zoom
    this.currentTarget.x = THREE.MathUtils.damp(
      this.currentTarget.x,
      this.desiredTarget.x,
      8.0,
      delta,
    );
    this.currentTarget.z = THREE.MathUtils.damp(
      this.currentTarget.z,
      this.desiredTarget.z,
      8.0,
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

    this.camera.position.copy(this.currentTarget).add(CAMERA_OFFSET);
    this.camera.lookAt(this.currentTarget);

    for (const lv of this.loomVisuals) {
      if (lv.pulseTimer > 0) {
        lv.pulseTimer = Math.max(0, lv.pulseTimer - delta * 2.1);
        const pulse = 1 + Math.sin(lv.pulseTimer * Math.PI) * 0.22;
        lv.frameMesh.scale.set(pulse, pulse, 1);
      } else if (lv.mismatchTimer > 0) {
        lv.mismatchTimer = Math.max(0, lv.mismatchTimer - delta * 2.5);
        lv.topMat.emissiveIntensity = 0.08 + Math.sin(lv.mismatchTimer * Math.PI) * 0.35;
      } else if (!lv.woven) {
        lv.frameMat.emissiveIntensity = 0.22 + Math.sin(elapsed * 2.2) * 0.08;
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
