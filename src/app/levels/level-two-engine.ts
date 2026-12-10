import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundSynth } from '../engine/sound-synth';
import { UndoHistory } from '../engine/undo-history';
import {
  createLevelTwoBrainMesh,
  createLevelTwoObstacleMesh,
} from './brain-textures';
import {
  BlockAxis,
  buildLevelTwoBoard,
  computeSlideBounds,
  LevelTwoBlockDef,
  LevelTwoBoardData,
  levelTwoBlockToWorld,
} from './level-two-data';

export interface LevelTwoCallbacks {
  onStateChange: (payload: {
    moves: number;
    selectedId: string;
    selectedLabel: string;
    selectedAxis: BlockAxis;
    canSlideNeg: boolean;
    canSlidePos: boolean;
    completed: boolean;
  }) => void;
  onHintNotice: (message: string) => void;
  onWheelZoom?: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

interface BlockRuntime {
  def: LevelTwoBlockDef;
  index: number;
  pos: number;
  visualPos: number;
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  baseEmissive: number;
  baseEmissiveIntensity: number;
}

interface LevelTwoMoveSnapshot {
  positions: number[];
  moves: number;
  selectedIndex: number;
}

const DEFAULT_ZOOM = 6.4;
const MIN_ZOOM = 3.8;
const MAX_ZOOM = 12.0;
const CAMERA_OFFSET = new THREE.Vector3(14, 16, 19);

export class LevelTwoEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: LevelTwoCallbacks;
  private readonly board: LevelTwoBoardData = buildLevelTwoBoard();
  private readonly sound = new SoundSynth();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private sunLight!: THREE.DirectionalLight;
  private exitBeaconLight!: THREE.PointLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private paused = false;

  private moves = 0;
  private readonly undoHistory = new UndoHistory<LevelTwoMoveSnapshot>();
  private completed = false;
  private escaping = false;
  private escapeTargetX = 6.7;
  private selectedIndex = 0;
  private blockRuntimes: BlockRuntime[] = [];
  private blockMeshes: THREE.Mesh[] = [];
  private selectionOutline!: THREE.LineSegments;

  // Pointer drag state along constrained block axis
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private activeDrag: {
    blockIdx: number;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startGridPos: number;
    minGridPos: number;
    maxGridPos: number;
    screenAxisX: number;
    screenAxisY: number;
    screenAxisLenSq: number;
    currentFloatPos: number;
  } | null = null;

  // Camera
  private readonly lookTarget = new THREE.Vector3(0.35, 1.35, 0);
  private currentZoomHalfHeight = DEFAULT_ZOOM;
  private desiredZoomHalfHeight = DEFAULT_ZOOM;

  private disposableTextures: THREE.Texture[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: LevelTwoCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.initRoomAndCubeCage();
    this.initBlocks();
    this.initCamera();
    this.attachEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.updateSelectionVisual();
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
    canvas.style.touchAction = 'none';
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

    const hemi = new THREE.HemisphereLight(0x6d84b8, 0x0f141e, 1.25);
    hemi.position.set(0, 26, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffb86b, 2.3);
    this.sunLight.position.set(14, 22, 12);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    const d = 10;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0x7c97cf, 0.72);
    rim.position.set(-16, 12, -14);
    this.scene.add(rim);

    // Subtle Halloween exit beacon illuminating the East escape doorway
    this.exitBeaconLight = new THREE.PointLight(0xa3e635, 2.5, 8, 1.6);
    this.exitBeaconLight.position.set(3.55, 1.15, -0.5);
    this.scene.add(this.exitBeaconLight);
  }

  private initRoomAndCubeCage(): void {
    // Deep twilight outer floor
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.96 }),
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -3.2;
    this.scene.add(abyss);

    // Basalt plinth supporting the 6x6 puzzle chamber
    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 0.9, 6.5),
      new THREE.MeshStandardMaterial({
        color: 0x131924,
        roughness: 0.88,
        metalness: 0.14,
      }),
    );
    basePlinth.position.set(0, -0.45, 0);
    basePlinth.receiveShadow = true;
    this.scene.add(basePlinth);

    // 6x6 carved interior floor tiles (top surface at y = 0.02)
    const tileGeo = new THREE.BoxGeometry(0.95, 0.04, 0.95);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.15,
    });
    const floorTiles = new THREE.InstancedMesh(tileGeo, tileMat, 36);
    floorTiles.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;
    for (let z = 0; z < this.board.size; z++) {
      for (let x = 0; x < this.board.size; x++) {
        const wx = x - (this.board.size - 1) / 2;
        const wz = z - (this.board.size - 1) / 2;
        dummy.position.set(wx, 0.01, wz);
        dummy.updateMatrix();
        floorTiles.setMatrixAt(idx, dummy.matrix);

        if (z === this.board.exitZ) {
          color.setHex((x + z) % 2 === 0 ? 0x293326 : 0x222b20);
        } else {
          color.setHex((x + z) % 2 === 0 ? 0x202736 : 0x1a202d);
        }
        floorTiles.setColorAt(idx, color);
        idx++;
      }
    }
    floorTiles.instanceMatrix.needsUpdate = true;
    if (floorTiles.instanceColor) floorTiles.instanceColor.needsUpdate = true;
    this.scene.add(floorTiles);

    // Exterior East escape bridge & landing pad at z = 2 (worldZ = -0.5)
    const exitBridge = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.36, 1.32),
      new THREE.MeshStandardMaterial({
        color: 0x1e2920,
        roughness: 0.72,
        metalness: 0.2,
      }),
    );
    exitBridge.position.set(4.52, -0.18, -0.5);
    exitBridge.receiveShadow = true;
    this.scene.add(exitBridge);

    const exitMarker = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.88),
      new THREE.MeshBasicMaterial({
        color: 0x84cc16,
        transparent: true,
        opacity: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    exitMarker.rotation.x = -Math.PI / 2;
    exitMarker.position.set(4.52, 0.012, -0.5);
    this.scene.add(exitMarker);

    // Visible Transparent Cube Cage (6.16 x 6.16 x 6.16 centered at y = 3.08)
    const cageSize = 6.16;
    const half = cageSize / 2; // 3.08
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.11,
      roughness: 0.14,
      metalness: 0.15,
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

    // North (-Z), South (+Z), West (-X), and Top (+Y) transparent cube walls
    addGlassPanel(cageSize, cageSize, 0, half, -half, 0, 0);
    addGlassPanel(cageSize, cageSize, 0, half, half, 0, 0);
    addGlassPanel(cageSize, cageSize, -half, half, 0, 0, Math.PI / 2);
    addGlassPanel(cageSize, cageSize, 0, cageSize, 0, Math.PI / 2, 0);

    // East (+X) transparent wall carved around the Brain exit portal (z in [-1.02, +0.02], y in [0, 1.08])
    // North wing: z from -3.08 to -1.02 (width 2.06, center -2.05)
    addGlassPanel(2.06, cageSize, half, half, -2.05, 0, Math.PI / 2);
    // South wing: z from +0.02 to +3.08 (width 3.06, center +1.55)
    addGlassPanel(3.06, cageSize, half, half, 1.55, 0, Math.PI / 2);
    // Upper transom above exit opening: z from -1.02 to +0.02 (width 1.04), y from 1.08 to 6.16 (height 5.08, center 3.62)
    addGlassPanel(1.04, 5.08, half, 3.62, -0.5, 0, Math.PI / 2);

    // Crisp outer wireframe edges defining the transparent cube cage
    const cageEdgesGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(cageSize, cageSize, cageSize),
    );
    const cageEdgesMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.55,
    });
    const cageWireframe = new THREE.LineSegments(cageEdgesGeo, cageEdgesMat);
    cageWireframe.position.set(0, half, 0);
    cageWireframe.renderOrder = 3;
    this.scene.add(cageWireframe);

    // Architectural corner & perimeter struts so the transparent cube cage has unmistakable 3D depth
    const strutMat = new THREE.MeshStandardMaterial({
      color: 0x3b4963,
      roughness: 0.42,
      metalness: 0.65,
    });
    const postGeo = new THREE.BoxGeometry(0.09, cageSize, 0.09);
    const corners: [number, number][] = [
      [-half, -half],
      [half, -half],
      [-half, half],
      [half, half],
    ];
    for (const [cx, cz] of corners) {
      const post = new THREE.Mesh(postGeo, strutMat);
      post.position.set(cx, half, cz);
      this.scene.add(post);
    }

    const barXGeo = new THREE.BoxGeometry(cageSize + 0.09, 0.09, 0.09);
    const barZGeo = new THREE.BoxGeometry(0.09, 0.09, cageSize + 0.09);
    for (const yPos of [0.045, cageSize]) {
      for (const zPos of [-half, half]) {
        const barX = new THREE.Mesh(barXGeo, strutMat);
        barX.position.set(0, yPos, zPos);
        this.scene.add(barX);
      }
      for (const xPos of [-half, half]) {
        const barZ = new THREE.Mesh(barZGeo, strutMat);
        barZ.position.set(xPos, yPos, 0);
        this.scene.add(barZ);
      }
    }

    // Glowing lime-amber Escape Gate Portal Frame on the East cage wall at z = 2 (worldZ = -0.5)
    const gateMat = new THREE.MeshStandardMaterial({
      color: 0xa3e635,
      emissive: 0x84cc16,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    const jambGeo = new THREE.BoxGeometry(0.11, 1.12, 0.08);
    const northJamb = new THREE.Mesh(jambGeo, gateMat);
    northJamb.position.set(half, 0.56, -1.04);
    this.scene.add(northJamb);

    const southJamb = new THREE.Mesh(jambGeo, gateMat);
    southJamb.position.set(half, 0.56, 0.04);
    this.scene.add(southJamb);

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 1.16), gateMat);
    lintel.position.set(half, 1.12, -0.5);
    this.scene.add(lintel);
  }

  private initBlocks(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.blockRuntimes = this.board.blocks.map((def, idx) => {
      const built = def.isTarget
        ? createLevelTwoBrainMesh(maxAnisotropy)
        : createLevelTwoObstacleMesh(def.axis, idx, maxAnisotropy);

      this.disposableTextures.push(...built.textures);
      const pos = def.axis === 'x' ? def.x : def.z;
      const fixed = def.axis === 'x' ? def.z : def.x;
      const w = levelTwoBlockToWorld(pos, fixed, def.axis, this.board.size);

      built.mesh.position.set(w.x, 0.49, w.z);
      built.mesh.userData['blockIndex'] = idx;
      this.scene.add(built.mesh);
      this.blockMeshes.push(built.mesh);

      return {
        def,
        index: idx,
        pos,
        visualPos: pos,
        mesh: built.mesh,
        materials: built.materials,
        baseEmissive: def.isTarget ? 0x3f0b1b : 0x000000,
        baseEmissiveIntensity: def.isTarget ? 0.35 : 0,
      };
    });

    // Selection wireframe ring around the active 2x1 cube
    const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const outlineMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.95,
    });
    this.selectionOutline = new THREE.LineSegments(outlineGeo, outlineMat);
    this.selectionOutline.renderOrder = 4;
    this.scene.add(this.selectionOutline);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const h = this.currentZoomHalfHeight;

    this.camera = new THREE.OrthographicCamera(-h * aspect, h * aspect, h, -h, 0.1, 140);
    this.camera.position.copy(this.lookTarget).add(CAMERA_OFFSET);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateProjectionMatrix();
  }

  private attachEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.paused || this.disposed || this.completed || this.escaping) return;
    if (e.button !== 0) return;

    this.updatePointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.blockMeshes, false);
    if (hits.length === 0) return;

    const hitIdx = hits[0].object.userData['blockIndex'] as number | undefined;
    if (hitIdx === undefined) return;

    this.selectedIndex = hitIdx;
    this.updateSelectionVisual();

    const block = this.blockRuntimes[hitIdx];
    const positions = this.blockRuntimes.map((b) => b.pos);
    const bounds = computeSlideBounds(this.board.blocks, positions, hitIdx, this.board.size);

    // Project constrained axis (+1 grid unit) into screen pixels
    const rect = this.renderer.domElement.getBoundingClientRect();
    const centerWorld = block.mesh.position.clone();
    const axisWorld = centerWorld.clone().add(
      block.def.axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1),
    );
    const p0 = centerWorld.project(this.camera);
    const p1 = axisWorld.project(this.camera);

    const sx = ((p1.x - p0.x) * rect.width) / 2;
    const sy = -((p1.y - p0.y) * rect.height) / 2;
    const lenSq = Math.max(sx * sx + sy * sy, 1);

    this.activeDrag = {
      blockIdx: hitIdx,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startGridPos: block.pos,
      minGridPos: bounds.min,
      maxGridPos: bounds.max,
      screenAxisX: sx,
      screenAxisY: sy,
      screenAxisLenSq: lenSq,
      currentFloatPos: block.pos,
    };

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic pointer environments
    }

    this.emitState();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.activeDrag || e.pointerId !== this.activeDrag.pointerId) return;
    const dx = e.clientX - this.activeDrag.startClientX;
    const dy = e.clientY - this.activeDrag.startClientY;
    const deltaGrid =
      (dx * this.activeDrag.screenAxisX + dy * this.activeDrag.screenAxisY) /
      this.activeDrag.screenAxisLenSq;

    const clamped = THREE.MathUtils.clamp(
      this.activeDrag.startGridPos + deltaGrid,
      this.activeDrag.minGridPos,
      this.activeDrag.maxGridPos,
    );
    this.activeDrag.currentFloatPos = clamped;
    const block = this.blockRuntimes[this.activeDrag.blockIdx];
    block.visualPos = clamped;
    this.syncBlockMeshPosition(block);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.activeDrag || e.pointerId !== this.activeDrag.pointerId) return;
    const drag = this.activeDrag;
    this.activeDrag = null;

    const block = this.blockRuntimes[drag.blockIdx];
    const snapped = THREE.MathUtils.clamp(
      Math.round(drag.currentFloatPos),
      drag.minGridPos,
      drag.maxGridPos,
    );

    if (snapped !== drag.startGridPos) {
      this.recordMoveSnapshot();
      block.pos = snapped;
      this.moves += 1;
      this.checkWinOrPlayStep(block);
    } else if (drag.minGridPos === drag.maxGridPos) {
      this.sound.playBlockedBump();
      this.callbacks.onHintNotice(`${block.def.label} is blocked on both ends`);
    }

    this.emitState();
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

  cycleSelection(step = 1): void {
    if (this.completed || this.escaping) return;
    const total = this.blockRuntimes.length;
    this.selectedIndex = (this.selectedIndex + step + total) % total;
    this.updateSelectionVisual();
    this.emitState();
  }

  slideSelectedAlongAxis(requestAxis: BlockAxis, delta: -1 | 1): void {
    if (this.paused || this.disposed || this.completed || this.escaping) return;
    const block = this.blockRuntimes[this.selectedIndex];
    if (block.def.axis !== requestAxis) {
      this.sound.playBlockedBump();
      const lockedLabel = block.def.axis === 'x' ? 'East/West (A/D)' : 'North/South (W/S)';
      this.callbacks.onHintNotice(`${block.def.label} slides only ${lockedLabel}`);
      return;
    }

    this.slideSelected(delta);
  }

  slideSelected(delta: -1 | 1): void {
    if (this.paused || this.disposed || this.completed || this.escaping) return;
    const block = this.blockRuntimes[this.selectedIndex];
    const positions = this.blockRuntimes.map((b) => b.pos);
    const bounds = computeSlideBounds(
      this.board.blocks,
      positions,
      this.selectedIndex,
      this.board.size,
    );
    const nextPos = block.pos + delta;

    if (nextPos < bounds.min || nextPos > bounds.max) {
      this.sound.playBlockedBump();
      this.callbacks.onHintNotice('Path blocked by cage wall or adjacent 2×1 block');
      return;
    }

    this.recordMoveSnapshot();
    block.pos = nextPos;
    this.moves += 1;
    this.checkWinOrPlayStep(block);
    this.emitState();
  }

  resetBoard(): void {
    this.activeDrag = null;
    this.undoHistory.clear();
    this.moves = 0;
    this.completed = false;
    this.escaping = false;

    this.blockRuntimes.forEach((b) => {
      const initialPos = b.def.axis === 'x' ? b.def.x : b.def.z;
      b.pos = initialPos;
      b.visualPos = initialPos;
      this.syncBlockMeshPosition(b);
    });

    this.selectedIndex = 0;
    this.updateSelectionVisual();
    this.sound.playStepImpact();
    this.emitState();
  }

  undoLastMove(): boolean {
    if (this.paused || this.disposed || this.activeDrag) return false;
    const snapshot = this.undoHistory.pop();
    if (!snapshot) return false;

    this.moves = snapshot.moves;
    this.completed = false;
    this.escaping = false;
    this.selectedIndex = snapshot.selectedIndex;
    this.blockRuntimes.forEach((block, index) => {
      block.pos = snapshot.positions[index];
      block.visualPos = snapshot.positions[index];
      this.syncBlockMeshPosition(block);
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

  private checkWinOrPlayStep(block: BlockRuntime): void {
    if (block.def.isTarget && block.pos === this.board.winTargetX) {
      this.escaping = true;
      this.sound.playPortalChime(1);
      this.callbacks.onHintNotice('Brain Core aligned with escape gate — freeing the mind!');
    } else {
      this.sound.playStepImpact();
    }
  }

  private syncBlockMeshPosition(block: BlockRuntime): void {
    const fixed = block.def.axis === 'x' ? block.def.z : block.def.x;
    const w = levelTwoBlockToWorld(block.visualPos, fixed, block.def.axis, this.board.size);
    block.mesh.position.set(w.x, 0.49, w.z);
  }

  private updateSelectionVisual(): void {
    this.blockRuntimes.forEach((b, idx) => {
      const selected = idx === this.selectedIndex;
      for (const mat of b.materials) {
        if (selected) {
          mat.emissive.setHex(b.def.isTarget ? 0x991b1b : 0xb45309);
          mat.emissiveIntensity = b.def.isTarget ? 0.55 : 0.28;
        } else {
          mat.emissive.setHex(b.baseEmissive);
          mat.emissiveIntensity = b.baseEmissiveIntensity;
        }
      }
    });

    const selectedBlock = this.blockRuntimes[this.selectedIndex];
    const scaleX = selectedBlock.def.axis === 'x' ? 2.0 : 1.0;
    const scaleZ = selectedBlock.def.axis === 'z' ? 2.0 : 1.0;
    this.selectionOutline.scale.set(scaleX, 0.99, scaleZ);
    this.selectionOutline.position.copy(selectedBlock.mesh.position);
  }

  private emitState(): void {
    const selected = this.blockRuntimes[this.selectedIndex];
    const positions = this.blockRuntimes.map((b) => b.pos);
    const bounds = computeSlideBounds(
      this.board.blocks,
      positions,
      this.selectedIndex,
      this.board.size,
    );

    this.callbacks.onStateChange({
      moves: this.moves,
      selectedId: selected.def.id,
      selectedLabel: selected.def.label,
      selectedAxis: selected.def.axis,
      canSlideNeg: !this.completed && !this.escaping && selected.pos > bounds.min,
      canSlidePos: !this.completed && !this.escaping && selected.pos < bounds.max,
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
      this.syncBlockMeshPosition(targetBlock);
      this.selectionOutline.position.copy(targetBlock.mesh.position);

      if (Math.abs(targetBlock.visualPos - this.escapeTargetX) < 0.06) {
        this.escaping = false;
        this.completed = true;
        this.sound.playPortalChime(3);
        this.emitState();
      }
    } else {
      for (const b of this.blockRuntimes) {
        if (this.activeDrag && this.activeDrag.blockIdx === b.index) continue;
        if (Math.abs(b.visualPos - b.pos) > 0.002) {
          b.visualPos = THREE.MathUtils.damp(b.visualPos, b.pos, 18, delta);
          this.syncBlockMeshPosition(b);
        }
      }
      const selectedBlock = this.blockRuntimes[this.selectedIndex];
      this.selectionOutline.position.copy(selectedBlock.mesh.position);
    }

    if (Math.abs(this.currentZoomHalfHeight - this.desiredZoomHalfHeight) > 0.002) {
      this.currentZoomHalfHeight = THREE.MathUtils.damp(
        this.currentZoomHalfHeight,
        this.desiredZoomHalfHeight,
        7.5,
        delta,
      );
      this.updateCameraFrustum();
    }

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
