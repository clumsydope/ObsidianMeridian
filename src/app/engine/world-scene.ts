import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHubBrainCubeMesh } from '../levels/brain-textures';
import { createHubButterflyCubeMesh } from '../levels/butterfly-textures';
import { createLambertDiceMesh } from '../levels/dice-textures';
import { createHubHoneycombCubeMesh } from '../levels/honeycomb-textures';
import { createHubTwilightZenithCubeMesh } from '../levels/twilight-zenith-textures';
import { createHubWeimarTextileCubeMesh } from '../levels/weimar-textile-textures';
import {
  getPortalAt,
  getTileElevation,
  gridToWorld,
  inGridBounds,
} from '../world/world-map';
import {
  BAUHAUS_SPAWN_X,
  BAUHAUS_SPAWN_Z,
  BiomeId,
  CardinalDirection,
  GridCoord,
  HubPlayerSkin,
  SPAWN_GRID_X,
  SPAWN_GRID_Z,
  WorldGridData,
} from '../world/world-types';
import {
  ButterflyRig,
  createBauhausDraftingTableProps,
  createBauhausFloorInlays,
  createMeadowButterflies,
  createMeadowLilyGroup,
  createPlayerCubeGroup,
  createPortalShrine,
  createSpawnPlazaMarker,
  createTwilightSunRig,
  PortalVisualRig,
} from './procedural-meshes';
import {
  createBasaltGridTextures,
  createBauhausBlueprintTextures,
  createContactShadowTexture,
  createGrassGridTextures,
} from './procedural-textures';
import { SoundSynth } from './sound-synth';

export interface WorldSceneCallbacks {
  onStepComplete: (gridX: number, gridZ: number, didMove: boolean) => void;
  onMovingChange: (isMoving: boolean) => void;
  onBlockedBump: (reason: string) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

const DIRECTION_DELTAS: Record<CardinalDirection, { dx: number; dz: number }> = {
  north: { dx: 0, dz: -1 },
  south: { dx: 0, dz: 1 },
  east: { dx: 1, dz: 0 },
  west: { dx: -1, dz: 0 },
};

const DEFAULT_ZOOM_HALF_HEIGHT = 12.5;
const MIN_ZOOM_HALF_HEIGHT = 5.5;
const MAX_ZOOM_HALF_HEIGHT = 28.0;

const CAMERA_OFFSET = new THREE.Vector3(22, 30, 32);
const ROLL_DURATION = 0.145;

export class WorldSceneEngine {
  private readonly container: HTMLElement;
  private world: WorldGridData;
  private readonly callbacks: WorldSceneCallbacks;
  private readonly sound = new SoundSynth();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.OrthographicCamera;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private portalLight!: THREE.PointLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private paused = false;

  // Player kinematic state
  private gridX: number;
  private gridZ: number;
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

  private canClimbOneUnit = false;
  private isRolling = false;
  private rollProgress = 0;
  private currentRollDuration = ROLL_DURATION;
  private rollDir: CardinalDirection | null = null;
  private rollTargetAngle = 0;
  private rollStartY = 0;
  private rollEndY = 0;
  private bufferedDir: CardinalDirection | null = null;
  private heldDir: CardinalDirection | null = null;

  // Blocked bump recoil state
  private bumpTimer = 0;
  private bumpDirVec = new THREE.Vector3();

  // Camera tracking state (pre-allocated to avoid GC in loop)
  private currentTarget = new THREE.Vector3();
  private desiredTarget = new THREE.Vector3();
  private currentCameraOffset = CAMERA_OFFSET.clone();
  private desiredCameraOffset = CAMERA_OFFSET.clone();
  private currentZoomHalfHeight = DEFAULT_ZOOM_HALF_HEIGHT;
  private desiredZoomHalfHeight = DEFAULT_ZOOM_HALF_HEIGHT;

  // Biome-scoped scenery container & animations
  private worldContentGroup = new THREE.Group();
  private portalRigs: PortalVisualRig[] = [];
  private butterflyRigs: ButterflyRig[] = [];
  private biomeTextures: THREE.Texture[] = [];
  private playerTextures: THREE.Texture[] = [];

  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    world: WorldGridData,
    callbacks: WorldSceneCallbacks,
  ) {
    this.container = container;
    this.world = world;
    this.gridX = world.spawn.x;
    this.gridZ = world.spawn.z;
    this.callbacks = callbacks;

    this.initRenderer();
    this.initSceneAndLighting();
    this.scene.add(this.worldContentGroup);
    this.applyBiomeLighting(this.world.biome);
    this.rebuildBiomeGeometry();
    this.initPlayerRig();
    this.initCamera();
    this.attachEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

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

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmremGenerator.dispose();

    this.hemiLight = new THREE.HemisphereLight(0x5b72a4, 0x0f141e, 1.2);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    const sunDir = new THREE.Vector3(28, 34, 18);
    this.sunLight = new THREE.DirectionalLight(0xffb86b, 2.35);
    this.sunLight.position.copy(sunDir);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const shadowBound = 24;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x637db5, 0.65);
    this.rimLight.position.set(-28, 18, -24);
    this.scene.add(this.rimLight);

    this.portalLight = new THREE.PointLight(0xf59e0b, 2.4, 12, 1.6);
    this.portalLight.position.set(0, 2.5, 0);
    this.scene.add(this.portalLight);
  }

  private applyBiomeLighting(biome: BiomeId): void {
    if (biome === 'bauhaus-blueprint') {
      const studioColor = new THREE.Color(0x2d241e);
      this.scene.background = studioColor;
      this.scene.fog = new THREE.FogExp2(0x2d241e, 0.0012);
      this.renderer.toneMappingExposure = 1.08;

      this.hemiLight.color.setHex(0xf8fafc);
      this.hemiLight.groundColor.setHex(0x64748b);
      this.hemiLight.intensity = 1.55;

      this.sunLight.color.setHex(0xfffbeb);
      this.sunLight.intensity = 2.05;

      this.rimLight.color.setHex(0xdbeafe);
      this.rimLight.intensity = 0.65;
    } else if (biome === 'sunny-meadow') {
      const skyColor = new THREE.Color(0x87ceeb);
      this.scene.background = skyColor;
      this.scene.fog = new THREE.FogExp2(0x9be0fb, 0.0068);
      this.renderer.toneMappingExposure = 1.06;

      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x3f6212);
      this.hemiLight.intensity = 1.35;

      this.sunLight.color.setHex(0xfff4cc);
      this.sunLight.intensity = 2.45;

      this.rimLight.color.setHex(0xbae6fd);
      this.rimLight.intensity = 0.72;
    } else {
      const twilightColor = new THREE.Color(0x0d111a);
      this.scene.background = twilightColor;
      this.scene.fog = new THREE.FogExp2(0x0d111a, 0.0092);
      this.renderer.toneMappingExposure = 1.12;

      this.hemiLight.color.setHex(0x5b72a4);
      this.hemiLight.groundColor.setHex(0x0f141e);
      this.hemiLight.intensity = 1.2;

      this.sunLight.color.setHex(0xffb86b);
      this.sunLight.intensity = 2.35;

      this.rimLight.color.setHex(0x637db5);
      this.rimLight.intensity = 0.65;
    }
  }

  private disposeBiomeGroup(): void {
    this.worldContentGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
    this.worldContentGroup.clear();
    this.biomeTextures.forEach((t) => t.dispose());
    this.biomeTextures = [];
    this.portalRigs = [];
    this.butterflyRigs = [];
  }

  private rebuildBiomeGeometry(): void {
    this.disposeBiomeGroup();

    const isMeadow = this.world.biome === 'sunny-meadow';
    const isBauhaus = this.world.biome === 'bauhaus-blueprint';
    const style: 'twilight' | 'meadow' | 'bauhaus' = isBauhaus
      ? 'bauhaus'
      : isMeadow
        ? 'meadow'
        : 'twilight';
    const boardSize = this.world.size;
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Extended outer horizon / Architectural drafting table surround
    if (isBauhaus) {
      const studioFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(300, 300),
        new THREE.MeshStandardMaterial({
          color: 0x1c1714,
          roughness: 0.96,
          metalness: 0.02,
        }),
      );
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.y = -3.2;
      studioFloor.receiveShadow = true;
      this.worldContentGroup.add(studioFloor);

      this.worldContentGroup.add(createBauhausDraftingTableProps(boardSize));
    } else {
      const basin = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240),
        new THREE.MeshStandardMaterial({
          color: isMeadow ? 0x3b7a36 : 0x0a0e16,
          roughness: 0.95,
          metalness: 0.04,
        }),
      );
      basin.rotation.x = -Math.PI / 2;
      basin.position.y = -2.2;
      basin.receiveShadow = true;
      this.worldContentGroup.add(basin);

      // Outer stepped cliff/embankment apron
      const cliffBase = new THREE.Mesh(
        new THREE.BoxGeometry(boardSize + 3.2, 2.2, boardSize + 3.2),
        new THREE.MeshStandardMaterial({
          color: isMeadow ? 0x2e5e2b : 0x131924,
          roughness: 0.9,
          metalness: isMeadow ? 0.04 : 0.08,
        }),
      );
      cliffBase.position.y = -1.16;
      cliffBase.receiveShadow = true;
      this.worldContentGroup.add(cliffBase);
    }

    // 2. Main grid plateau (50x50 or 75x75 Bauhaus blueprint sheet)
    const { colorMap, roughnessMap } = isBauhaus
      ? createBauhausBlueprintTextures(maxAnisotropy)
      : isMeadow
        ? createGrassGridTextures(maxAnisotropy)
        : createBasaltGridTextures(maxAnisotropy);
    this.biomeTextures.push(colorMap, roughnessMap);

    const plateau = new THREE.Mesh(
      new THREE.BoxGeometry(boardSize, 1.2, boardSize),
      new THREE.MeshStandardMaterial({
        map: colorMap,
        roughnessMap,
        roughness: isBauhaus ? 0.88 : isMeadow ? 0.88 : 0.85,
        metalness: isBauhaus ? 0.02 : isMeadow ? 0.03 : 0.12,
      }),
    );
    plateau.position.y = -0.6;
    plateau.receiveShadow = true;
    this.worldContentGroup.add(plateau);

    // Perimeter rim highlight
    const borderLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(boardSize + 0.04, 0.04, boardSize + 0.04)),
      new THREE.LineBasicMaterial({
        color: isBauhaus ? 0xf8fafc : isMeadow ? 0xfef08a : 0xf59e0b,
        transparent: true,
        opacity: isBauhaus ? 0.55 : isMeadow ? 0.35 : 0.24,
      }),
    );
    borderLines.position.y = 0.015;
    this.worldContentGroup.add(borderLines);

    // 3. Central Spawn Plaza Marker
    const plazaGridX = isBauhaus ? BAUHAUS_SPAWN_X : SPAWN_GRID_X;
    const plazaGridZ = isBauhaus ? BAUHAUS_SPAWN_Z : SPAWN_GRID_Z;
    const spawnWorld = gridToWorld(plazaGridX, plazaGridZ, boardSize);
    this.worldContentGroup.add(createSpawnPlazaMarker(spawnWorld.x, spawnWorld.z, style));

    // 3b. Pseudo-2D Bauhaus Geometric Blueprint Inlays
    if (isBauhaus && (this.world.bauhausShapes?.length ?? 0) > 0) {
      this.worldContentGroup.add(
        createBauhausFloorInlays(this.world.bauhausShapes!, (gx, gz) =>
          gridToWorld(gx, gz, boardSize),
        ),
      );
    }

    // 4. Instanced Stone / Vellum Walkways
    const pathTiles = this.world.pathCoords;
    if (pathTiles.length > 0) {
      const slabGeo = new THREE.BoxGeometry(0.9, isBauhaus ? 0.028 : 0.036, 0.9);
      const slabMat = new THREE.MeshStandardMaterial({
        color: isBauhaus ? 0xffffff : isMeadow ? 0xd6d3cd : 0x313a4b,
        roughness: isBauhaus ? 0.84 : 0.78,
        metalness: isBauhaus ? 0.03 : isMeadow ? 0.06 : 0.14,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const pathInstanced = new THREE.InstancedMesh(slabGeo, slabMat, pathTiles.length);
      pathInstanced.receiveShadow = true;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      pathTiles.forEach((coord, i) => {
        const w = gridToWorld(coord.x, coord.z, boardSize);
        dummy.position.set(w.x, isBauhaus ? 0.014 : 0.018, w.z);
        dummy.rotation.set(0, ((coord.x + coord.z) % 2) * (Math.PI / 2), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pathInstanced.setMatrixAt(i, dummy.matrix);

        const shade = 0.92 + ((coord.x * 13 + coord.z * 7) % 11) * 0.016;
        if (isBauhaus) {
          tint.setRGB(0.95 * shade, 0.93 * shade, 0.89 * shade);
        } else if (isMeadow) {
          tint.setRGB(0.84 * shade, 0.82 * shade, 0.75 * shade);
        } else {
          tint.setRGB(0.22 * shade, 0.26 * shade, 0.34 * shade);
        }
        pathInstanced.setColorAt(i, tint);
      });
      pathInstanced.instanceMatrix.needsUpdate = true;
      if (pathInstanced.instanceColor) pathInstanced.instanceColor.needsUpdate = true;
      pathInstanced.computeBoundingSphere();
      this.worldContentGroup.add(pathInstanced);
    }

    // 5. Instanced Obstacles & Multi-Tier Stepped Terraces
    const obstacles = this.world.obstacles;
    if (obstacles.length > 0) {
      const pillarGeo = new THREE.BoxGeometry(1, 1, 1);
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: isBauhaus ? 0.56 : isMeadow ? 0.8 : 0.78,
        metalness: isBauhaus ? 0.06 : isMeadow ? 0.06 : 0.18,
      });
      const obstacleMesh = new THREE.InstancedMesh(pillarGeo, pillarMat, obstacles.length);
      obstacleMesh.castShadow = true;
      obstacleMesh.receiveShadow = true;

      const cairns = obstacles.filter((o) => o.kind === 'cairn');
      const lanternGeo = new THREE.BoxGeometry(0.32, 0.16, 0.32);
      const lanternMat = new THREE.MeshStandardMaterial({
        color: isBauhaus ? 0xfacc15 : isMeadow ? 0xfef08a : 0xfbbf24,
        emissive: isBauhaus ? 0xf59e0b : isMeadow ? 0xfacc15 : 0xf59e0b,
        emissiveIntensity: isBauhaus ? 0.65 : 1.3,
        roughness: 0.2,
      });
      const lanternMesh =
        cairns.length > 0 ? new THREE.InstancedMesh(lanternGeo, lanternMat, cairns.length) : null;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      let cairnIdx = 0;

      obstacles.forEach((obs, i) => {
        const w = gridToWorld(obs.gridX, obs.gridZ, boardSize);
        dummy.position.set(w.x, obs.height / 2, w.z);
        dummy.rotation.set(0, obs.rotationY, 0);
        dummy.scale.set(obs.widthScale, obs.height, obs.widthScale);
        dummy.updateMatrix();
        obstacleMesh.setMatrixAt(i, dummy.matrix);

        if (isBauhaus) {
          tint.set(obs.colorHex ?? '#F4EFE6');
        } else if (isMeadow) {
          if (obs.kind === 'stepped-block') {
            if (obs.height >= 2.8) tint.setHex(0x86efac);
            else if (obs.height >= 1.8) tint.setHex(0x4ade80);
            else tint.setHex(0x22c55e);
          } else if (obs.kind === 'monolith') {
            tint.setHex(0x9ca3af);
          } else {
            tint.setHex(0xb4b8ae);
          }
        } else {
          if (obs.kind === 'stepped-block') {
            if (obs.height >= 2.8) tint.setHex(0x52627e);
            else if (obs.height >= 1.8) tint.setHex(0x46546d);
            else tint.setHex(0x3a465c);
          } else if (obs.kind === 'monolith') {
            tint.setHex(0x212937);
          } else {
            tint.setHex(0x273040);
          }
        }
        obstacleMesh.setColorAt(i, tint);

        if (obs.kind === 'cairn' && lanternMesh) {
          dummy.position.set(w.x, obs.height + 0.08, w.z);
          dummy.rotation.set(0, obs.rotationY + Math.PI / 4, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lanternMesh.setMatrixAt(cairnIdx++, dummy.matrix);
        }
      });

      obstacleMesh.instanceMatrix.needsUpdate = true;
      if (obstacleMesh.instanceColor) obstacleMesh.instanceColor.needsUpdate = true;
      obstacleMesh.computeBoundingSphere();
      this.worldContentGroup.add(obstacleMesh);

      if (lanternMesh) {
        lanternMesh.instanceMatrix.needsUpdate = true;
        lanternMesh.computeBoundingSphere();
        this.worldContentGroup.add(lanternMesh);
      }
    }

    // 6. Sunny Meadow Lilies & Animated Butterflies
    if (isMeadow) {
      const lilyGroup = createMeadowLilyGroup(
        this.world.lilyPatches,
        this.world.pondCoords,
        (gx, gz) => gridToWorld(gx, gz, boardSize),
      );
      this.worldContentGroup.add(lilyGroup);

      const butterflies = createMeadowButterflies(this.world.lilyPatches, (gx, gz) =>
        gridToWorld(gx, gz, boardSize),
      );
      this.butterflyRigs = butterflies.rigs;
      this.worldContentGroup.add(butterflies.group);
    }

    // 7. Biome Portals & Sky Sun
    this.portalRigs = this.world.portals.map((portal) => {
      const w = gridToWorld(portal.gridX, portal.gridZ, boardSize);
      const rig = createPortalShrine(portal, w.x, w.z, maxAnisotropy, style);
      this.worldContentGroup.add(rig.group);
      return rig;
    });

    if (!isBauhaus) {
      this.worldContentGroup.add(
        createTwilightSunRig(new THREE.Vector3(28, 34, 18), isMeadow),
      );
    }
  }

  private initPlayerRig(): void {
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const startWorld = gridToWorld(this.gridX, this.gridZ, this.world.size);

    this.rollPivot = new THREE.Group();
    this.rollPivot.position.set(startWorld.x, 0, startWorld.z);

    this.cubeGroup = new THREE.Group();
    this.cubeGroup.position.set(0, 0.5, 0);

    this.basaltSkinGroup = createPlayerCubeGroup();
    this.cubeGroup.add(this.basaltSkinGroup);

    const dice = createLambertDiceMesh(maxAnisotropy);
    this.diceSkinMesh = dice.mesh;
    this.diceSkinMesh.visible = false;
    this.playerTextures.push(...dice.textures);
    this.cubeGroup.add(this.diceSkinMesh);

    const brain = createHubBrainCubeMesh(maxAnisotropy);
    this.brainSkinMesh = brain.mesh;
    this.brainSkinMesh.visible = false;
    this.playerTextures.push(...brain.textures);
    this.cubeGroup.add(this.brainSkinMesh);

    const honeycomb = createHubHoneycombCubeMesh(maxAnisotropy);
    this.honeycombSkinMesh = honeycomb.mesh;
    this.honeycombSkinMesh.visible = false;
    this.playerTextures.push(...honeycomb.textures);
    this.cubeGroup.add(this.honeycombSkinMesh);

    const butterfly = createHubButterflyCubeMesh(maxAnisotropy);
    this.butterflySkinMesh = butterfly.mesh;
    this.butterflySkinMesh.visible = false;
    this.playerTextures.push(...butterfly.textures);
    this.cubeGroup.add(this.butterflySkinMesh);

    const weimar = createHubWeimarTextileCubeMesh(maxAnisotropy);
    this.weimarSkinMesh = weimar.mesh;
    this.weimarSkinMesh.visible = false;
    this.playerTextures.push(...weimar.textures);
    this.cubeGroup.add(this.weimarSkinMesh);

    const zenith = createHubTwilightZenithCubeMesh(maxAnisotropy);
    this.zenithSkinMesh = zenith.mesh;
    this.zenithSkinMesh.visible = false;
    this.playerTextures.push(...zenith.textures);
    this.cubeGroup.add(this.zenithSkinMesh);

    this.rollPivot.add(this.cubeGroup);
    this.scene.add(this.rollPivot);

    const shadowTex = createContactShadowTexture();
    this.playerTextures.push(shadowTex);
    const shadowGeo = new THREE.PlaneGeometry(1.55, 1.55);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(startWorld.x, 0.02, startWorld.z);
    this.scene.add(this.contactShadow);
  }

  private initCamera(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const h = this.currentZoomHalfHeight;

    this.camera = new THREE.OrthographicCamera(
      -h * aspect,
      h * aspect,
      h,
      -h,
      0.1,
      260,
    );

    const startWorld = gridToWorld(this.gridX, this.gridZ, this.world.size);
    this.currentTarget.set(startWorld.x, 0, startWorld.z);
    this.desiredTarget.copy(this.currentTarget);

    this.camera.position.copy(this.currentTarget).add(this.currentCameraOffset);
    this.camera.lookAt(this.currentTarget);
    this.camera.updateProjectionMatrix();
  }

  private attachEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(this.container);
  }

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused || this.disposed) return;
    e.preventDefault();
    const delta = THREE.MathUtils.clamp(e.deltaY, -180, 180);
    const factor = 1 + delta * 0.0012;
    this.desiredZoomHalfHeight = THREE.MathUtils.clamp(
      this.desiredZoomHalfHeight * factor,
      MIN_ZOOM_HALF_HEIGHT,
      MAX_ZOOM_HALF_HEIGHT,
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

  loadBiome(world: WorldGridData, spawn: GridCoord): void {
    if (this.disposed) return;
    const biomeChanged = this.world.biome !== world.biome;
    this.world = world;

    this.isRolling = false;
    this.rollDir = null;
    this.bufferedDir = null;
    this.heldDir = null;
    this.rollProgress = 0;

    this.gridX = spawn.x;
    this.gridZ = spawn.z;
    const surfaceY = getTileElevation(this.world, this.gridX, this.gridZ);
    this.rollStartY = surfaceY;
    this.rollEndY = surfaceY;

    const w = gridToWorld(this.gridX, this.gridZ, this.world.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(w.x, surfaceY, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);
    this.contactShadow.position.set(w.x, surfaceY + 0.02, w.z);
    this.contactShadow.scale.set(1, 1, 1);
    this.currentTarget.set(w.x, surfaceY, w.z);
    this.desiredTarget.copy(this.currentTarget);

    if (biomeChanged) {
      this.desiredCameraOffset.copy(CAMERA_OFFSET);
      this.desiredZoomHalfHeight = THREE.MathUtils.clamp(
        this.desiredZoomHalfHeight,
        MIN_ZOOM_HALF_HEIGHT,
        MAX_ZOOM_HALF_HEIGHT,
      );
      this.applyBiomeLighting(world.biome);
      this.rebuildBiomeGeometry();
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }
      this.sound.playPortalChime(2);
    }

    this.callbacks.onMovingChange(false);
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

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.clock.getDelta();
    }
  }

  setHeldDirection(dir: CardinalDirection | null): void {
    this.heldDir = dir;
  }

  requestStep(dir: CardinalDirection): void {
    if (this.paused || this.disposed) return;
    if (this.isRolling) {
      this.bufferedDir = dir;
      return;
    }
    this.tryBeginRoll(dir);
  }

  resetToPlaza(): void {
    if (this.isRolling) return;
    const isBauhaus = this.world.biome === 'bauhaus-blueprint';
    this.gridX = isBauhaus ? BAUHAUS_SPAWN_X : SPAWN_GRID_X;
    this.gridZ = isBauhaus ? BAUHAUS_SPAWN_Z : SPAWN_GRID_Z;
    const surfaceY = getTileElevation(this.world, this.gridX, this.gridZ);
    this.rollStartY = surfaceY;
    this.rollEndY = surfaceY;
    const w = gridToWorld(this.gridX, this.gridZ, this.world.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(w.x, surfaceY, w.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.desiredTarget.set(w.x, surfaceY, w.z);
    this.contactShadow.position.set(w.x, surfaceY + 0.02, w.z);
    this.sound.playStepImpact();
    this.callbacks.onStepComplete(this.gridX, this.gridZ, false);
  }

  private tryBeginRoll(dir: CardinalDirection): void {
    const { dx, dz } = DIRECTION_DELTAS[dir];
    const nextX = this.gridX + dx;
    const nextZ = this.gridZ + dz;

    if (!inGridBounds(nextX, nextZ, this.world.size)) {
      this.triggerBlockedBump(dx, dz, 'Plateau boundary reached');
      return;
    }

    const currentY = getTileElevation(this.world, this.gridX, this.gridZ);
    const targetY = getTileElevation(this.world, nextX, nextZ);
    const deltaY = targetY - currentY;

    if (!this.canClimbOneUnit && deltaY > 0.05) {
      this.triggerBlockedBump(
        dx,
        dz,
        'Blocked by obstacle — clear Roll the Dice to climb 1u steps',
      );
      return;
    }

    if (deltaY > 1.05) {
      this.triggerBlockedBump(dx, dz, 'Step too steep (> 1 unit height difference)');
      return;
    }

    const currentWorld = gridToWorld(this.gridX, this.gridZ, this.world.size);

    this.rollStartY = currentY;
    this.rollEndY = targetY;
    this.currentRollDuration = deltaY > 0.05 ? ROLL_DURATION / 0.6 : ROLL_DURATION;

    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(currentWorld.x + dx * 0.5, currentY, currentWorld.z + dz * 0.5);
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
    this.callbacks.onMovingChange(true);
  }

  private triggerBlockedBump(dx: number, dz: number, reason: string): void {
    if (this.bumpTimer <= 0) {
      this.bumpTimer = 1;
      this.bumpDirVec.set(dx, 0, dz);
      this.sound.playBlockedBump();
      this.callbacks.onBlockedBump(reason);
    }
  }

  private finishRoll(): void {
    if (!this.rollDir) return;
    const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
    this.gridX += dx;
    this.gridZ += dz;

    this.deltaQuat.setFromAxisAngle(this.rollAxis, this.rollTargetAngle);
    this.accumulatedQuat.premultiply(this.deltaQuat).normalize();

    const newWorld = gridToWorld(this.gridX, this.gridZ, this.world.size);
    this.rollPivot.quaternion.identity();
    this.rollPivot.position.set(newWorld.x, this.rollEndY, newWorld.z);
    this.cubeGroup.position.set(0, 0.5, 0);
    this.cubeGroup.quaternion.copy(this.accumulatedQuat);

    this.desiredTarget.set(newWorld.x, this.rollEndY, newWorld.z);
    this.contactShadow.position.set(newWorld.x, this.rollEndY + 0.02, newWorld.z);

    this.isRolling = false;
    this.rollDir = null;
    this.callbacks.onMovingChange(false);

    const portal = getPortalAt(this.world.portals, this.gridX, this.gridZ);
    if (portal) {
      this.sound.playPortalChime(Math.max(0, portal.index - 1));
    } else {
      this.sound.playStepImpact();
    }

    this.callbacks.onStepComplete(this.gridX, this.gridZ, true);

    const queued = this.bufferedDir ?? this.heldDir;
    this.bufferedDir = null;
    if (queued) {
      this.tryBeginRoll(queued);
    }
  }

  private updateScene(delta: number, elapsed: number): void {
    // 1. Update rolling cube kinematics
    if (this.isRolling && this.rollDir) {
      this.rollProgress = Math.min(1, this.rollProgress + delta / this.currentRollDuration);
      const t = this.rollProgress;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      this.rollPivot.quaternion.setFromAxisAngle(this.rollAxis, eased * this.rollTargetAngle);

      let interpY = this.rollStartY;
      if (this.rollEndY > this.rollStartY) {
        interpY =
          THREE.MathUtils.lerp(this.rollStartY, this.rollEndY, eased) +
          Math.sin(t * Math.PI) * 0.56;
      } else if (this.rollEndY < this.rollStartY) {
        interpY =
          THREE.MathUtils.lerp(this.rollStartY, this.rollEndY, eased) +
          Math.sin(t * Math.PI) * 0.34;
      }
      this.rollPivot.position.y = interpY;

      const { dx, dz } = DIRECTION_DELTAS[this.rollDir];
      const baseWorld = gridToWorld(this.gridX, this.gridZ, this.world.size);
      const interpX = baseWorld.x + dx * eased;
      const interpZ = baseWorld.z + dz * eased;
      const shadowSurfaceY = t > 0.5 ? this.rollEndY : this.rollStartY;
      this.contactShadow.position.set(interpX, shadowSurfaceY + 0.02, interpZ);
      const shadowScale = 1 + Math.sin(t * Math.PI) * 0.14;
      this.contactShadow.scale.set(shadowScale, shadowScale, 1);
      this.desiredTarget.set(
        interpX,
        THREE.MathUtils.lerp(this.rollStartY, this.rollEndY, eased),
        interpZ,
      );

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

    // 2. Smoothly damp fixed isometric orthographic camera & mouse-scroll zoom
    const dampLambda = 8.5;
    this.currentTarget.x = THREE.MathUtils.damp(
      this.currentTarget.x,
      this.desiredTarget.x,
      dampLambda,
      delta,
    );
    this.currentTarget.y = THREE.MathUtils.damp(
      this.currentTarget.y,
      this.desiredTarget.y,
      dampLambda,
      delta,
    );
    this.currentTarget.z = THREE.MathUtils.damp(
      this.currentTarget.z,
      this.desiredTarget.z,
      dampLambda,
      delta,
    );

    this.currentCameraOffset.x = THREE.MathUtils.damp(
      this.currentCameraOffset.x,
      this.desiredCameraOffset.x,
      6.5,
      delta,
    );
    this.currentCameraOffset.y = THREE.MathUtils.damp(
      this.currentCameraOffset.y,
      this.desiredCameraOffset.y,
      6.5,
      delta,
    );
    this.currentCameraOffset.z = THREE.MathUtils.damp(
      this.currentCameraOffset.z,
      this.desiredCameraOffset.z,
      6.5,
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

    this.camera.position.copy(this.currentTarget).add(this.currentCameraOffset);
    this.camera.lookAt(this.currentTarget);

    const isBauhaus = this.world.biome === 'bauhaus-blueprint';
    this.sunLight.position.set(
      this.currentTarget.x + (isBauhaus ? 18 : 28),
      isBauhaus ? 42 : 34,
      this.currentTarget.z + (isBauhaus ? 14 : 18),
    );
    this.sunLight.target.position.copy(this.currentTarget);

    // 3. Animate portal keystones
    let nearestDistSq = Infinity;
    let nearestRig: PortalVisualRig | null = null;

    for (const rig of this.portalRigs) {
      rig.keystone.rotation.y = elapsed * 0.95 + rig.portal.index * 0.8;
      rig.keystone.position.y = 2.15 + Math.sin(elapsed * 2.1 + rig.portal.index) * 0.14;

      const isPlayerOnPad =
        rig.portal.gridX === this.gridX && rig.portal.gridZ === this.gridZ;
      const targetEmissive = isPlayerOnPad ? 1.85 : rig.baseEmissive;
      rig.runeMat.emissiveIntensity = THREE.MathUtils.damp(
        rig.runeMat.emissiveIntensity,
        targetEmissive,
        10,
        delta,
      );

      const dx = rig.group.position.x - this.currentTarget.x;
      const dz = rig.group.position.z - this.currentTarget.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestRig = rig;
      }
    }

    if (nearestRig) {
      this.portalLight.position.set(
        nearestRig.group.position.x,
        2.3,
        nearestRig.group.position.z - 0.6,
      );
      this.portalLight.color.set(nearestRig.portal.accentHex);
      const isStandingOn =
        nearestRig.portal.gridX === this.gridX && nearestRig.portal.gridZ === this.gridZ;
      this.portalLight.intensity = THREE.MathUtils.damp(
        this.portalLight.intensity,
        isStandingOn ? 5.2 : 2.6,
        8,
        delta,
      );
    }

    // 4. Animate fluttering meadow butterflies
    for (const b of this.butterflyRigs) {
      const t = elapsed * b.flightSpeed + b.flightPhase;
      const nextT = t + 0.05;
      const px = b.centerX + Math.sin(t) * b.radiusX;
      const pz = b.centerZ + Math.sin(t * 2) * b.radiusZ * 0.65;
      const nx = b.centerX + Math.sin(nextT) * b.radiusX;
      const nz = b.centerZ + Math.sin(nextT * 2) * b.radiusZ * 0.65;

      b.group.position.set(px, b.baseY + Math.sin(elapsed * 3.1 + b.flightPhase) * 0.24, pz);
      b.group.rotation.y = Math.atan2(nx - px, nz - pz);

      const flap = Math.sin(elapsed * b.flapSpeed + b.flapPhase) * 0.92;
      b.rightWing.rotation.z = flap;
      b.leftWing.rotation.z = -flap;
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

    this.disposeBiomeGroup();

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

    this.playerTextures.forEach((t) => t.dispose());
    this.envTexture?.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
