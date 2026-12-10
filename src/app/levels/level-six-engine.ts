import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundSynth } from '../engine/sound-synth';
import { UndoHistory } from '../engine/undo-history';
import {
  createLevelSixAxisBlockMesh,
  createLevelSixHoneycombMesh,
} from './honeycomb-textures';
import { createLevelTwoBrainMesh } from './brain-textures';
import { buildLevelSixBoard } from './level-six-data';
import {
  BlockAxis3D,
  FloatingCageBoardData,
  FloatingBlockSpec,
  getBlockInitialAndFixed,
  gridBlockCenterToWorld,
  RapierCagePhysics,
  RapierCageDimensions,
} from './rapier-cage-physics';

export interface LevelSixCallbacks {
  onPhysicsReadyChange: (ready: boolean) => void;
  onStateChange: (payload: {
    moves: number;
    selectedId: string;
    selectedLabel: string;
    selectedAxis: BlockAxis3D;
    canSlideNeg: boolean;
    canSlidePos: boolean;
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface FloatingBlockRuntime {
  spec: FloatingBlockSpec;
  index: number;
  initialPos: number;
  fixedA: number;
  fixedB: number;
  pos: number;
  visualPos: number;
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  baseEmissive: number;
  baseEmissiveIntensity: number;
}

interface LevelSixMoveSnapshot {
  positions: number[];
  moves: number;
  selectedIndex: number;
}

const DEFAULT_ORBIT_THETA = 0.72;
const DEFAULT_ORBIT_PHI = 1.12;
const DEFAULT_ORBIT_RADIUS = 14.4;
const MIN_ORBIT_RADIUS = 7.6;
const MAX_ORBIT_RADIUS = 26.0;
const MIN_ORBIT_PHI = 0.22;
const MAX_ORBIT_PHI = Math.PI - 0.22;

export interface FloatingCageEngineOptions {
  board?: FloatingCageBoardData;
  targetAsset?: 'honeycomb' | 'brain';
  escapeTargetX?: number;
}

export class FloatingCageEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelSixCallbacks;
  private readonly board: FloatingCageBoardData;
  private readonly targetAsset: 'honeycomb' | 'brain';
  private readonly roomCenter = new THREE.Vector3();
  private readonly escapeTargetX: number;
  private readonly sound = new SoundSynth();

  private physics: RapierCagePhysics | null = null;
  private physicsReady = false;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private exitBeaconLight!: THREE.PointLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private paused = false;

  private moves = 0;
  private readonly undoHistory = new UndoHistory<LevelSixMoveSnapshot>();
  private completed = false;
  private escaping = false;
  private selectedIndex = 0;
  private blockRuntimes: FloatingBlockRuntime[] = [];
  private blockMeshes: THREE.Mesh[] = [];
  private selectionOutline!: THREE.LineSegments;

  // Center-anchored spherical camera orbit
  private currentTheta = DEFAULT_ORBIT_THETA;
  private desiredTheta = DEFAULT_ORBIT_THETA;
  private currentPhi = DEFAULT_ORBIT_PHI;
  private desiredPhi = DEFAULT_ORBIT_PHI;
  private currentRadius = DEFAULT_ORBIT_RADIUS;
  private desiredRadius = DEFAULT_ORBIT_RADIUS;

  // Pointer interaction state: either sliding a 2x1 block via Rapier or orbiting around room center
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private activeBlockDrag: {
    blockIdx: number;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startGridPos: number;
    startWorldScalar: number;
    minGridPos: number;
    maxGridPos: number;
    screenAxisX: number;
    screenAxisY: number;
    screenAxisLenSq: number;
    currentFloatPos: number;
    lastBumpAt: number;
    wasColliding: boolean;
  } | null = null;

  private activeOrbitDrag: {
    pointerId: number;
    lastClientX: number;
    lastClientY: number;
  } | null = null;

  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    callbacks: LevelSixCallbacks,
    options: FloatingCageEngineOptions = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.board = options.board ?? buildLevelSixBoard();
    this.targetAsset = options.targetAsset ?? 'honeycomb';
    this.escapeTargetX = options.escapeTargetX ?? 6.7;
    this.roomCenter.set(0, this.board.dimensions.y / 2, 0);

    this.initRenderer();
    this.initSceneAndLighting();
    this.initRoomAndFloatingCage();
    this.initFloatingBlocks();
    this.initCamera();
    this.attachEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.updateSelectionVisual();
    this.emitState();
    this.startLoop();
    void this.initRapierPhysics();
  }

  private async initRapierPhysics(): Promise<void> {
    try {
      const physics = await RapierCagePhysics.create(
        this.board.blocks,
        this.board.exitY,
        this.board.exitZ,
        this.board.dimensions,
      );
      if (this.disposed) {
        physics.dispose();
        return;
      }
      this.physics = physics;
      this.physicsReady = true;
      this.callbacks.onPhysicsReadyChange(true);
      this.emitState();
    } catch {
      if (!this.disposed) {
        this.callbacks.onHintNotice('Physics collision engine failed to initialize');
      }
    }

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
    const skyColor = new THREE.Color(0x87ceeb);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x9be0fb, 0.0095);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x365314, 1.38);
    hemi.position.set(0, 28, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff4cc, 2.35);
    this.sunLight.position.set(16, 26, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 9;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.target.copy(new THREE.Object3D());
    this.sunLight.target.position.copy(this.roomCenter);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.8);
    rim.position.set(-16, 14, -14);
    this.scene.add(rim);

    // Golden-emerald exit beacon centered at the floating East escape doorway (y=2, z=2)
    this.exitBeaconLight = new THREE.PointLight(0xfbbf24, 2.6, 9, 1.5);
    this.exitBeaconLight.position.set(
      this.board.dimensions.x / 2 + 0.55,
      this.board.exitY + 0.5,
      this.board.exitZ - (this.board.dimensions.z - 1) / 2,
    );
    this.scene.add(this.exitBeaconLight);
  }

  private initRoomAndFloatingCage(): void {
    const { x: sizeX, y: sizeY, z: sizeZ } = this.board.dimensions;
    const cageSizeX = sizeX + 0.16;
    const cageSizeY = sizeY + 0.16;
    const cageSizeZ = sizeZ + 0.16;
    const halfX = cageSizeX / 2;
    const halfY = cageSizeY / 2;
    const halfZ = cageSizeZ / 2;
    const centerY = this.roomCenter.y;
    const exitCenterZ = this.board.exitZ - (sizeZ - 1) / 2;
    const exitMinZ = exitCenterZ - 0.5;
    const exitMaxZ = exitCenterZ + 0.5;

    // Sunny meadow horizon plane far below the floating glass sanctuary
    const meadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({
        color: 0x3f7d38,
        roughness: 0.94,
        metalness: 0.03,
      }),
    );
    meadowFloor.rotation.x = -Math.PI / 2;
    meadowFloor.position.y = -2.8;
    meadowFloor.receiveShadow = true;
    this.scene.add(meadowFloor);

    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(sizeX + 0.6, 0.9, sizeZ + 0.6),
      new THREE.MeshStandardMaterial({
        color: 0xd6d3cb,
        roughness: 0.86,
        metalness: 0.05,
      }),
    );
    basePlinth.position.set(0, -0.49, 0);
    basePlinth.receiveShadow = true;
    this.scene.add(basePlinth);

    const tileGeo = new THREE.BoxGeometry(0.95, 0.03, 0.95);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.06,
    });
    const floorTiles = new THREE.InstancedMesh(tileGeo, tileMat, sizeX * sizeZ);
    floorTiles.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        const wx = x - (sizeX - 1) / 2;
        const wz = z - (sizeZ - 1) / 2;
        dummy.position.set(wx, -0.02, wz);
        dummy.updateMatrix();
        floorTiles.setMatrixAt(idx, dummy.matrix);

        if (z === this.board.exitZ) {
          color.setHex((x + z) % 2 === 0 ? 0xfef08a : 0xfde68a);
        } else {
          color.setHex((x + z) % 2 === 0 ? 0xdbe6cf : 0xcbd9be);
        }
        floorTiles.setColorAt(idx, color);
        idx++;
      }
    }
    floorTiles.instanceMatrix.needsUpdate = true;
    if (floorTiles.instanceColor) floorTiles.instanceColor.needsUpdate = true;
    this.scene.add(floorTiles);

    const runwayX = sizeX / 2 + 1.42;
    const runwayY = this.board.exitY - 0.08;
    const exitRunway = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 1.28),
      new THREE.MeshStandardMaterial({
        color: 0x3b4d36,
        roughness: 0.72,
        metalness: 0.14,
      }),
    );
    exitRunway.position.set(runwayX, runwayY, exitCenterZ);
    exitRunway.receiveShadow = true;
    this.scene.add(exitRunway);

    const exitLaneGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.84),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.34,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    exitLaneGlow.rotation.x = -Math.PI / 2;
    exitLaneGlow.position.set(runwayX, this.board.exitY, exitCenterZ);
    this.scene.add(exitLaneGlow);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.09,
      roughness: 0.16,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const addGlassPanel = (
      w: number,
      h: number,
      x: number,
      y: number,
      z: number,
      rotX: number,
      rotY: number,
    ) => {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
      panel.position.set(x, y, z);
      panel.rotation.set(rotX, rotY, 0);
      panel.renderOrder = 2;
      this.scene.add(panel);
    };

    addGlassPanel(cageSizeX, cageSizeY, 0, centerY, -halfZ, 0, 0);
    addGlassPanel(cageSizeX, cageSizeY, 0, centerY, halfZ, 0, 0);
    addGlassPanel(cageSizeZ, cageSizeY, -halfX, centerY, 0, 0, Math.PI / 2);
    addGlassPanel(cageSizeX, cageSizeZ, 0, centerY + halfY, 0, Math.PI / 2, 0);

    const northWingWidth = exitMinZ + halfZ;
    const southWingWidth = halfZ - exitMaxZ;
    if (northWingWidth > 0) {
      addGlassPanel(
        northWingWidth,
        cageSizeY,
        halfX,
        centerY,
        -halfZ + northWingWidth / 2,
        0,
        Math.PI / 2,
      );
    }
    if (southWingWidth > 0) {
      addGlassPanel(
        southWingWidth,
        cageSizeY,
        halfX,
        centerY,
        exitMaxZ + southWingWidth / 2,
        0,
        Math.PI / 2,
      );
    }
    const lowerPanelHeight = this.board.exitY + 0.08;
    const upperPanelHeight = sizeY + 0.08 - (this.board.exitY + 1);
    if (lowerPanelHeight > 0) {
      addGlassPanel(1.04, lowerPanelHeight, halfX, (this.board.exitY - 0.08) / 2, exitCenterZ, 0, Math.PI / 2);
    }
    if (upperPanelHeight > 0) {
      addGlassPanel(
        1.04,
        upperPanelHeight,
        halfX,
        this.board.exitY + 1 + upperPanelHeight / 2,
        exitCenterZ,
        0,
        Math.PI / 2,
      );
    }

    const cageEdgesGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(cageSizeX, cageSizeY, cageSizeZ),
    );
    const cageEdgesMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
    });
    const cageWireframe = new THREE.LineSegments(cageEdgesGeo, cageEdgesMat);
    cageWireframe.position.copy(this.roomCenter);
    cageWireframe.renderOrder = 3;
    this.scene.add(cageWireframe);

    // Corner & perimeter anodized struts + 1u elevation ticks along posts
    const strutMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.62,
    });
    const postGeo = new THREE.BoxGeometry(0.085, cageSizeY, 0.085);
    const tickGeo = new THREE.BoxGeometry(0.15, 0.03, 0.15);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.35,
      metalness: 0.4,
    });

    const corners: [number, number][] = [
      [-halfX, -halfZ],
      [halfX, -halfZ],
      [-halfX, halfZ],
      [halfX, halfZ],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(postGeo, strutMat);
      post.position.set(cx, centerY, cz);
      this.scene.add(post);

      for (let layer = 1; layer < sizeY; layer++) {
        const tick = new THREE.Mesh(tickGeo, tickMat);
        tick.position.set(cx, layer, cz);
        this.scene.add(tick);
      }
    }

    const barXGeo = new THREE.BoxGeometry(cageSizeX + 0.09, 0.085, 0.085);
    const barZGeo = new THREE.BoxGeometry(0.085, 0.085, cageSizeZ + 0.09);
    for (const yPos of [centerY - halfY, centerY + halfY]) {
      for (const zPos of [-halfZ, halfZ]) {
        const barX = new THREE.Mesh(barXGeo, strutMat);
        barX.position.set(0, yPos, zPos);
        this.scene.add(barX);
      }
      for (const xPos of [-halfX, halfX]) {
        const barZ = new THREE.Mesh(barZGeo, strutMat);
        barZ.position.set(xPos, yPos, 0);
        this.scene.add(barZ);
      }
    }

    const gateMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 1.25,
      roughness: 0.24,
    });
    const jambGeo = new THREE.BoxGeometry(0.11, 1.12, 0.08);
    const northJamb = new THREE.Mesh(jambGeo, gateMat);
    northJamb.position.set(halfX, this.board.exitY + 0.5, exitMinZ - 0.04);
    this.scene.add(northJamb);

    const southJamb = new THREE.Mesh(jambGeo, gateMat);
    southJamb.position.set(halfX, this.board.exitY + 0.5, exitMaxZ + 0.04);
    this.scene.add(southJamb);

    const lintelGeo = new THREE.BoxGeometry(0.11, 0.08, 1.16);
    const topLintel = new THREE.Mesh(lintelGeo, gateMat);
    topLintel.position.set(halfX, this.board.exitY + 1.04, exitCenterZ);
    this.scene.add(topLintel);

    const sill = new THREE.Mesh(lintelGeo, gateMat);
    sill.position.set(halfX, this.board.exitY - 0.04, exitCenterZ);
    this.scene.add(sill);
  }

  private initFloatingBlocks(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.blockRuntimes = this.board.blocks.map((spec, idx) => {
      const built = spec.isTarget
        ? this.targetAsset === 'brain'
          ? createLevelTwoBrainMesh(maxAnisotropy)
          : createLevelSixHoneycombMesh(maxAnisotropy)
        : createLevelSixAxisBlockMesh(spec.axis, idx, maxAnisotropy);

      this.disposableTextures.push(...built.textures);
      const { initialPos, fixedA, fixedB } = getBlockInitialAndFixed(spec);
      const worldPos = gridBlockCenterToWorld(
        spec.axis,
        initialPos,
        fixedA,
        fixedB,
        this.board.dimensions,
      );

      built.mesh.position.set(worldPos.x, worldPos.y, worldPos.z);
      built.mesh.userData['blockIndex'] = idx;
      this.scene.add(built.mesh);
      this.blockMeshes.push(built.mesh);

      return {
        spec,
        index: idx,
        initialPos,
        fixedA,
        fixedB,
        pos: initialPos,
        visualPos: initialPos,
        mesh: built.mesh,
        materials: built.materials,
        baseEmissive: spec.isTarget ? 0x92400e : 0x000000,
        baseEmissiveIntensity: spec.isTarget ? 0.3 : 0,
      };
    });

    const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const outlineMat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.96,
    });
    this.selectionOutline = new THREE.LineSegments(outlineGeo, outlineMat);
    this.selectionOutline.renderOrder = 4;
    this.scene.add(this.selectionOutline);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 200);
    this.applySphericalCameraPose();
  }

  private applySphericalCameraPose(): void {
    const sinPhi = Math.sin(this.currentPhi);
    const ox = this.currentRadius * sinPhi * Math.sin(this.currentTheta);
    const oy = this.currentRadius * Math.cos(this.currentPhi);
    const oz = this.currentRadius * sinPhi * Math.cos(this.currentTheta);

    this.camera.position.set(this.roomCenter.x + ox, this.roomCenter.y + oy, this.roomCenter.z + oz);
    this.camera.lookAt(this.roomCenter);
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

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
  }

  private beginOrbitDrag(e: PointerEvent): void {
    this.activeOrbitDrag = {
      pointerId: e.pointerId,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
    };
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.paused || this.disposed) return;

    // Middle-click anywhere orbits the camera with cage center as pivot
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      this.beginOrbitDrag(e);
      return;
    }

    if (e.button !== 0) return;

    // Left-click: hit a 2x1 floating cube to slide along its constrained axis; miss -> orbit camera
    if (!this.completed && !this.escaping && this.physicsReady && this.physics) {
      this.updatePointerNdc(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.blockMeshes, false);

      if (hits.length > 0) {
        const hitIdx = hits[0].object.userData['blockIndex'] as number | undefined;
        if (hitIdx !== undefined) {
          this.selectedIndex = hitIdx;
          this.updateSelectionVisual();

          const block = this.blockRuntimes[hitIdx];
          const bounds = this.physics.computeSlideBounds(hitIdx);

          const rect = this.renderer.domElement.getBoundingClientRect();
          const centerWorld = block.mesh.position.clone();
          const axisOffset =
            block.spec.axis === 'x'
              ? new THREE.Vector3(1, 0, 0)
              : block.spec.axis === 'y'
                ? new THREE.Vector3(0, 1, 0)
                : new THREE.Vector3(0, 0, 1);

          const axisWorld = centerWorld.clone().add(axisOffset);
          const p0 = centerWorld.project(this.camera);
          const p1 = axisWorld.project(this.camera);

          const sx = ((p1.x - p0.x) * rect.width) / 2;
          const sy = -((p1.y - p0.y) * rect.height) / 2;
          const lenSq = Math.max(sx * sx + sy * sy, 1);

          const t = this.physics.getBlockWorldTranslation(hitIdx);
          const startWorldScalar =
            block.spec.axis === 'x' ? t.x : block.spec.axis === 'y' ? t.y : t.z;

          this.activeBlockDrag = {
            blockIdx: hitIdx,
            pointerId: e.pointerId,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startGridPos: block.pos,
            startWorldScalar,
            minGridPos: bounds.minGridPos,
            maxGridPos: bounds.maxGridPos,
            screenAxisX: sx,
            screenAxisY: sy,
            screenAxisLenSq: lenSq,
            currentFloatPos: block.pos,
            lastBumpAt: 0,
            wasColliding: false,
          };

          try {
            this.renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }

          this.emitState();
          return;
        }
      }
    }

    // Left-click drag on empty background orbits around center of the room
    this.beginOrbitDrag(e);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activeOrbitDrag && e.pointerId === this.activeOrbitDrag.pointerId) {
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
      return;
    }

    if (!this.activeBlockDrag || e.pointerId !== this.activeBlockDrag.pointerId || !this.physics) {
      return;
    }

    const drag = this.activeBlockDrag;
    const block = this.blockRuntimes[drag.blockIdx];
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const deltaGrid = (dx * drag.screenAxisX + dy * drag.screenAxisY) / drag.screenAxisLenSq;

    const desiredFloatPos = THREE.MathUtils.clamp(
      drag.startGridPos + deltaGrid,
      0,
      this.maxGridPosition(block.spec.axis),
    );
    const deltaFromCurrent = desiredFloatPos - drag.currentFloatPos;

    if (Math.abs(deltaFromCurrent) < 0.001) return;

    // Feed continuous drag delta into Rapier swept collision solver
    const moveRes = this.physics.moveBlockByDelta(drag.blockIdx, deltaFromCurrent);
    drag.currentFloatPos = THREE.MathUtils.clamp(
      moveRes.floatGridPos,
      0,
      this.maxGridPosition(block.spec.axis),
    );
    block.visualPos = drag.currentFloatPos;
    block.mesh.position.set(
      moveRes.worldTranslation.x,
      moveRes.worldTranslation.y,
      moveRes.worldTranslation.z,
    );
    this.selectionOutline.position.copy(block.mesh.position);

    if (moveRes.hitObstacle) {
      const now = performance.now();
      if (!drag.wasColliding && now - drag.lastBumpAt > 360) {
        drag.lastBumpAt = now;
        this.sound.playBlockedBump();
      }
      drag.wasColliding = true;
    } else {
      drag.wasColliding = false;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activeOrbitDrag && e.pointerId === this.activeOrbitDrag.pointerId) {
      this.activeOrbitDrag = null;
      return;
    }

    if (!this.activeBlockDrag || e.pointerId !== this.activeBlockDrag.pointerId) return;
    const drag = this.activeBlockDrag;
    this.activeBlockDrag = null;

    const block = this.blockRuntimes[drag.blockIdx];
    const snapped = THREE.MathUtils.clamp(
      Math.round(drag.currentFloatPos),
      drag.minGridPos,
      drag.maxGridPos,
    );

    if (snapped !== drag.startGridPos) {
      this.recordMoveSnapshot();
    }

    if (this.physics) {
      this.physics.setBlockGridPosition(drag.blockIdx, snapped);
    }

    if (snapped !== drag.startGridPos) {
      block.pos = snapped;
      this.moves += 1;
      this.checkWinOrPlayStep(block);
    } else if (drag.minGridPos === drag.maxGridPos) {
      this.sound.playBlockedBump();
      this.callbacks.onHintNotice(`${block.spec.label} collision-blocked on both ends`);
    }

    this.emitState();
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

  setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  resetCameraView(): void {
    this.desiredTheta = DEFAULT_ORBIT_THETA;
    this.desiredPhi = DEFAULT_ORBIT_PHI;
    this.desiredRadius = DEFAULT_ORBIT_RADIUS;
  }

  cycleSelection(step = 1): void {
    if (this.completed || this.escaping) return;
    const total = this.blockRuntimes.length;
    this.selectedIndex = (this.selectedIndex + step + total) % total;
    this.updateSelectionVisual();
    this.emitState();
  }

  slideSelectedAlongAxis(requestAxis: BlockAxis3D, delta: -1 | 1): void {
    if (!this.physicsReady || this.paused || this.disposed || this.completed || this.escaping) {
      return;
    }
    const block = this.blockRuntimes[this.selectedIndex];
    if (block.spec.axis !== requestAxis) {
      this.sound.playBlockedBump();
      const lockedLabel =
        block.spec.axis === 'x'
          ? 'East/West (A/D)'
          : block.spec.axis === 'y'
            ? 'Up/Down (Q/E)'
            : 'North/South (W/S)';
      this.callbacks.onHintNotice(`${block.spec.label} is axis-locked to ${lockedLabel}`);
      return;
    }

    this.slideSelected(delta);
  }

  slideSelected(delta: -1 | 1): void {
    if (!this.physicsReady || !this.physics || this.paused || this.disposed || this.completed || this.escaping) {
      return;
    }
    const block = this.blockRuntimes[this.selectedIndex];
    const bounds = this.physics.computeSlideBounds(this.selectedIndex);
    const nextPos = block.pos + delta;

    if (nextPos < bounds.minGridPos || nextPos > bounds.maxGridPos) {
      this.sound.playBlockedBump();
      this.callbacks.onHintNotice('Collision detected with cage frame or adjacent floating block');
      return;
    }

    this.recordMoveSnapshot();
    this.physics.setBlockGridPosition(this.selectedIndex, nextPos);
    block.pos = nextPos;
    this.moves += 1;
    this.checkWinOrPlayStep(block);
    this.emitState();
  }

  resetBoard(): void {
    this.activeBlockDrag = null;
    this.undoHistory.clear();
    this.moves = 0;
    this.completed = false;
    this.escaping = false;

    this.physics?.resetAllBlocks();

    this.blockRuntimes.forEach((b) => {
      b.pos = b.initialPos;
      b.visualPos = b.initialPos;
      this.syncBlockMeshToFloatPos(b);
    });

    this.selectedIndex = 0;
    this.updateSelectionVisual();
    this.sound.playStepImpact();
    this.emitState();
  }

  undoLastMove(): boolean {
    if (
      !this.physicsReady ||
      !this.physics ||
      this.paused ||
      this.disposed ||
      this.activeBlockDrag
    ) {
      return false;
    }
    const snapshot = this.undoHistory.pop();
    if (!snapshot) return false;

    this.moves = snapshot.moves;
    this.completed = false;
    this.escaping = false;
    this.selectedIndex = snapshot.selectedIndex;
    this.physics.setEscapeDoorwayOpen(false);

    this.blockRuntimes.forEach((block, index) => {
      const position = snapshot.positions[index];
      this.physics?.setBlockGridPosition(index, position);
      block.pos = position;
      block.visualPos = position;
      this.syncBlockMeshToFloatPos(block);
    });

    this.updateSelectionVisual();
    this.sound.playStepImpact();
    this.emitState();
    return true;
  }

  private recordMoveSnapshot(): void {
    this.undoHistory.push({
      positions: this.blockRuntimes.map((block) => block.pos),
      moves: this.moves,
      selectedIndex: this.selectedIndex,
    });
  }

  private checkWinOrPlayStep(block: FloatingBlockRuntime): void {
    if (block.spec.isTarget && block.pos === this.board.winTargetX) {
      this.physics?.setEscapeDoorwayOpen(true);
      this.escaping = true;
      this.sound.playPortalChime(2);
      this.callbacks.onHintNotice(`${block.spec.label} aligned with escape gate — sliding free!`);
    } else {
      this.sound.playStepImpact();
    }
  }

  private syncBlockMeshToFloatPos(block: FloatingBlockRuntime): void {
    const w = gridBlockCenterToWorld(
      block.spec.axis,
      block.visualPos,
      block.fixedA,
      block.fixedB,
      this.board.dimensions,
    );
    block.mesh.position.set(w.x, w.y, w.z);
  }

  private maxGridPosition(axis: BlockAxis3D): number {
    const dimension =
      axis === 'x'
        ? this.board.dimensions.x
        : axis === 'y'
          ? this.board.dimensions.y
          : this.board.dimensions.z;
    return dimension - 2;
  }

  private updateSelectionVisual(): void {
    this.blockRuntimes.forEach((b, idx) => {
      const selected = idx === this.selectedIndex;
      for (const mat of b.materials) {
        if (selected) {
          mat.emissive.setHex(b.spec.isTarget ? 0xb45309 : 0x0284c7);
          mat.emissiveIntensity = b.spec.isTarget ? 0.52 : 0.26;
        } else {
          mat.emissive.setHex(b.baseEmissive);
          mat.emissiveIntensity = b.baseEmissiveIntensity;
        }
      }
    });

    const selected = this.blockRuntimes[this.selectedIndex];
    const sx = selected.spec.axis === 'x' ? 2.0 : 1.0;
    const sy = selected.spec.axis === 'y' ? 2.0 : 1.0;
    const sz = selected.spec.axis === 'z' ? 2.0 : 1.0;
    this.selectionOutline.scale.set(sx, sy, sz);
    this.selectionOutline.position.copy(selected.mesh.position);
  }

  private emitState(): void {
    const selected = this.blockRuntimes[this.selectedIndex];
    const bounds = this.physics
      ? this.physics.computeSlideBounds(this.selectedIndex)
      : { minGridPos: selected.pos, maxGridPos: selected.pos };

    this.callbacks.onStateChange({
      moves: this.moves,
      selectedId: selected.spec.id,
      selectedLabel: selected.spec.label,
      selectedAxis: selected.spec.axis,
      canSlideNeg:
        this.physicsReady && !this.completed && !this.escaping && selected.pos > bounds.minGridPos,
      canSlidePos:
        this.physicsReady && !this.completed && !this.escaping && selected.pos < bounds.maxGridPos,
      completed: this.completed,
    });
  }

  private updateScene(delta: number, elapsed: number): void {
    if (this.escaping) {
      const targetBlock = this.blockRuntimes[0];
      targetBlock.visualPos = THREE.MathUtils.damp(
        targetBlock.visualPos,
        this.escapeTargetX,
        4.2,
        delta,
      );
      this.syncBlockMeshToFloatPos(targetBlock);
      this.selectionOutline.position.copy(targetBlock.mesh.position);

      if (Math.abs(targetBlock.visualPos - this.escapeTargetX) < 0.06) {
        this.escaping = false;
        this.completed = true;
        this.sound.playPortalChime(4);
        this.emitState();
      }
    } else {
      for (const b of this.blockRuntimes) {
        if (this.activeBlockDrag && this.activeBlockDrag.blockIdx === b.index) continue;
        if (Math.abs(b.visualPos - b.pos) > 0.002) {
          b.visualPos = THREE.MathUtils.damp(b.visualPos, b.pos, 18, delta);
          this.syncBlockMeshToFloatPos(b);
        }
      }
      const selected = this.blockRuntimes[this.selectedIndex];
      this.selectionOutline.position.copy(selected.mesh.position);
    }

    // Damp center-anchored spherical camera orbit and zoom
    this.currentTheta = THREE.MathUtils.damp(this.currentTheta, this.desiredTheta, 10, delta);
    this.currentPhi = THREE.MathUtils.damp(this.currentPhi, this.desiredPhi, 10, delta);
    this.currentRadius = THREE.MathUtils.damp(this.currentRadius, this.desiredRadius, 8.5, delta);
    this.applySphericalCameraPose();

    this.exitBeaconLight.intensity = 2.2 + Math.sin(elapsed * 3.0) * 0.45;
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

    this.physics?.dispose();
    this.physics = null;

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

export { FloatingCageEngine as LevelSixEngine };
