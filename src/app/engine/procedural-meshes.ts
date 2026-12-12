import * as THREE from 'three';
import { LevelPortalDefinition } from '../world/world-types';
import { createRunePadTexture } from './procedural-textures';

export interface PortalVisualRig {
  portal: LevelPortalDefinition;
  group: THREE.Group;
  keystone: THREE.Mesh;
  runeMat: THREE.MeshStandardMaterial;
  baseEmissive: number;
}

export function createPlayerCubeGroup(): THREE.Group {
  const cubeGroup = new THREE.Group();
  cubeGroup.name = 'PlayerCubeComposite';

  // 1. Recessed warm amber energy core
  const coreGeo = new THREE.BoxGeometry(0.84, 0.84, 0.84);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.15,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  cubeGroup.add(coreMesh);

  // 2. Six carved dark basalt armor plates leaving warm amber edge seams
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x262f3e,
    roughness: 0.72,
    metalness: 0.22,
  });

  const plateSize = 0.74;
  const plateDepth = 0.08;
  const offset = 0.46;

  const faceConfigs: { pos: [number, number, number]; rot: [number, number, number] }[] = [
    { pos: [0, offset, 0], rot: [Math.PI / 2, 0, 0] },
    { pos: [0, -offset, 0], rot: [Math.PI / 2, 0, 0] },
    { pos: [0, 0, offset], rot: [0, 0, 0] },
    { pos: [0, 0, -offset], rot: [0, 0, 0] },
    { pos: [offset, 0, 0], rot: [0, Math.PI / 2, 0] },
    { pos: [-offset, 0, 0], rot: [0, Math.PI / 2, 0] },
  ];

  const plateGeo = new THREE.BoxGeometry(plateSize, plateSize, plateDepth);
  for (const face of faceConfigs) {
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(...face.pos);
    plate.rotation.set(...face.rot);
    plate.castShadow = true;
    plate.receiveShadow = true;
    cubeGroup.add(plate);
  }

  // 3. Brushed bronze corner rivets so tumbling rotation is visually unmistakable
  const rivetGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const rivetMat = new THREE.MeshStandardMaterial({
    color: 0xd99b43,
    roughness: 0.26,
    metalness: 0.88,
  });

  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rivet = new THREE.Mesh(rivetGeo, rivetMat);
        rivet.position.set(sx * 0.41, sy * 0.41, sz * 0.41);
        rivet.castShadow = true;
        cubeGroup.add(rivet);
      }
    }
  }

  // 4. Primary face directional crest on initial +Y face
  const crestGeo = new THREE.BoxGeometry(0.28, 0.04, 0.42);
  const crestMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
    roughness: 0.2,
    metalness: 0.65,
  });
  const crest = new THREE.Mesh(crestGeo, crestMat);
  crest.position.set(0, 0.505, 0);
  cubeGroup.add(crest);

  return cubeGroup;
}

export function createSpawnPlazaMarker(x: number, z: number, style: 'twilight' | 'meadow' | 'bauhaus' = 'twilight'): THREE.Group {
  const plaza = new THREE.Group();
  plaza.position.set(x, 0, z);

  const isBauhaus = style === 'bauhaus';
  const daisMat = new THREE.MeshStandardMaterial({
    color: isBauhaus ? 0xf4efe6 : 0x2b3444,
    roughness: 0.78,
    metalness: isBauhaus ? 0.04 : 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const padSize = isBauhaus ? 6.85 : 4.85;
  const outerPad = new THREE.Mesh(new THREE.BoxGeometry(padSize, 0.04, padSize), daisMat);
  outerPad.position.y = 0.02;
  outerPad.receiveShadow = true;
  plaza.add(outerPad);

  const trimMat = new THREE.MeshStandardMaterial({
    color: isBauhaus ? 0xdc2626 : 0xc28336,
    roughness: 0.35,
    metalness: isBauhaus ? 0.15 : 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const northTick = new THREE.Mesh(
    new THREE.BoxGeometry(isBauhaus ? 0.85 : 0.45, 0.025, 0.2),
    trimMat,
  );
  northTick.position.set(0, 0.045, isBauhaus ? -2.75 : -1.85);
  plaza.add(northTick);

  const centerRing = new THREE.Mesh(
    new THREE.RingGeometry(isBauhaus ? 0.92 : 0.62, isBauhaus ? 1.12 : 0.74, isBauhaus ? 32 : 4),
    trimMat,
  );
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.045;
  plaza.add(centerRing);

  if (isBauhaus) {
    const yellowSquare = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    yellowSquare.rotation.x = -Math.PI / 2;
    yellowSquare.position.set(-1.6, 0.046, 1.6);
    plaza.add(yellowSquare);

    const blueCircle = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 24),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    blueCircle.rotation.x = -Math.PI / 2;
    blueCircle.position.set(1.6, 0.046, -1.6);
    plaza.add(blueCircle);
  }

  return plaza;
}

export function createPortalShrine(
  portal: LevelPortalDefinition,
  worldX: number,
  worldZ: number,
  maxAnisotropy: number,
  styleOrIsMeadow: boolean | 'twilight' | 'meadow' | 'bauhaus' = false,
): PortalVisualRig {
  const style: 'twilight' | 'meadow' | 'bauhaus' =
    typeof styleOrIsMeadow === 'string'
      ? styleOrIsMeadow
      : styleOrIsMeadow
        ? 'meadow'
        : 'twilight';
  const isMeadow = style === 'meadow';
  const isBauhaus = style === 'bauhaus';

  const group = new THREE.Group();
  group.position.set(worldX, 0, worldZ);

  const accentColor = new THREE.Color(portal.accentHex);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: isBauhaus ? 0xf4efe6 : isMeadow ? 0xd6d3cd : 0x262e3d,
    roughness: isBauhaus ? 0.62 : isMeadow ? 0.68 : 0.76,
    metalness: isBauhaus ? 0.06 : isMeadow ? 0.08 : 0.18,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: isBauhaus ? accentColor : isMeadow ? 0xd97706 : 0xb97c35,
    roughness: 0.3,
    metalness: isBauhaus ? 0.25 : 0.84,
  });

  // 1. Stepped architectural plinth around the 1x1 portal pad
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.05, 2.85), stoneMat);
  plinth.position.y = 0.025;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 2. Glowing rune pad directly on the playable portal tile (1x1 center)
  const runeTex = createRunePadTexture(portal.accentHex, maxAnisotropy);
  const runeMat = new THREE.MeshStandardMaterial({
    map: runeTex,
    emissive: accentColor,
    emissiveMap: runeTex,
    emissiveIntensity: 0.85,
    roughness: 0.45,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const runePad = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), runeMat);
  runePad.rotation.x = -Math.PI / 2;
  runePad.position.y = 0.055;
  runePad.receiveShadow = true;
  group.add(runePad);

  // 3. Framing monument placed along the rear/sides of the 3x3 apron so center tile stays clear
  const pillarGeo = new THREE.BoxGeometry(0.42, 2.4, 0.42);
  const leftPillar = new THREE.Mesh(pillarGeo, stoneMat);
  leftPillar.position.set(-1.12, 1.2, -1.05);
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, stoneMat);
  rightPillar.position.set(1.12, 1.2, -1.05);
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;
  group.add(rightPillar);

  // Motif-specific crown geometry
  if (portal.emblem === 'arch' || portal.emblem === 'gate') {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.36, 0.5), stoneMat);
    lintel.position.set(0, 2.52, -1.05);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    group.add(lintel);

    const crownStrip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.56), trimMat);
    crownStrip.position.set(0, 2.74, -1.05);
    group.add(crownStrip);
  } else if (portal.emblem === 'obelisk') {
    const capGeo = new THREE.ConeGeometry(0.32, 0.65, 4);
    const leftCap = new THREE.Mesh(capGeo, trimMat);
    leftCap.position.set(-1.12, 2.72, -1.05);
    leftCap.rotation.y = Math.PI / 4;
    leftCap.castShadow = true;
    group.add(leftCap);

    const rightCap = new THREE.Mesh(capGeo, trimMat);
    rightCap.position.set(1.12, 2.72, -1.05);
    rightCap.rotation.y = Math.PI / 4;
    rightCap.castShadow = true;
    group.add(rightCap);
  } else if (portal.emblem === 'ring') {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.11, 8, 28), stoneMat);
    halo.position.set(0, 2.35, -1.05);
    halo.castShadow = true;
    group.add(halo);
  } else {
    // 'prism'
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.22, 0.36), trimMat);
    beam.position.set(0, 2.42, -1.05);
    beam.castShadow = true;
    group.add(beam);
  }

  // 4. Floating animated keystone crystal
  const keystoneMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.18,
    metalness: 0.35,
  });
  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), keystoneMat);
  keystone.position.set(0, 2.15, -1.05);
  keystone.castShadow = true;
  group.add(keystone);

  return {
    portal,
    group,
    keystone,
    runeMat,
    baseEmissive: 0.85,
  };
}

export function createTwilightSunRig(sunDirection: THREE.Vector3, isSunny = false): THREE.Group {
  const rig = new THREE.Group();
  const dir = sunDirection.clone().normalize();
  const sunPos = dir.multiplyScalar(92);

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(isSunny ? 5.2 : 4.2, 24, 24),
    new THREE.MeshBasicMaterial({
      color: isSunny ? 0xfffbeb : 0xfde68a,
      fog: false,
    }),
  );
  sunDisc.position.copy(sunPos);
  rig.add(sunDisc);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(isSunny ? 9.5 : 7.2, 24, 24),
    new THREE.MeshBasicMaterial({
      color: isSunny ? 0xfde047 : 0xf59e0b,
      transparent: true,
      opacity: isSunny ? 0.3 : 0.22,
      depthWrite: false,
      fog: false,
    }),
  );
  halo.position.copy(sunPos);
  rig.add(halo);

  return rig;
}

export interface ButterflyRig {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  centerX: number;
  centerZ: number;
  baseY: number;
  radiusX: number;
  radiusZ: number;
  flightSpeed: number;
  flightPhase: number;
  flapSpeed: number;
  flapPhase: number;
}

export function createMeadowLilyGroup(
  lilyPatches: readonly {
    gridX: number;
    gridZ: number;
    hasFlower: boolean;
    flowerColorHex: string;
    scale: number;
    rotationY: number;
  }[],
  pondCoords: readonly { x: number; z: number }[],
  gridToWorldFn: (gx: number, gz: number) => { x: number; z: number },
): THREE.Group {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Shallow sunlit aqua pond surfaces
  if (pondCoords.length > 0) {
    const waterGeo = new THREE.BoxGeometry(0.96, 0.025, 0.96);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.18,
      metalness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const waterInst = new THREE.InstancedMesh(waterGeo, waterMat, pondCoords.length);
    waterInst.receiveShadow = true;

    pondCoords.forEach((coord, i) => {
      const w = gridToWorldFn(coord.x, coord.z);
      dummy.position.set(w.x, 0.015, w.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      waterInst.setMatrixAt(i, dummy.matrix);
    });
    waterInst.instanceMatrix.needsUpdate = true;
    waterInst.computeBoundingSphere();
    group.add(waterInst);
  }

  // 2. Broad green lily pads across ponds & grass glades
  if (lilyPatches.length > 0) {
    const padGeo = new THREE.CylinderGeometry(0.36, 0.34, 0.022, 16);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const padInst = new THREE.InstancedMesh(padGeo, padMat, lilyPatches.length);
    padInst.receiveShadow = true;

    lilyPatches.forEach((patch, i) => {
      const w = gridToWorldFn(patch.gridX, patch.gridZ);
      dummy.position.set(w.x, 0.032, w.z);
      dummy.rotation.set(0, patch.rotationY, 0);
      dummy.scale.set(patch.scale, 1, patch.scale);
      dummy.updateMatrix();
      padInst.setMatrixAt(i, dummy.matrix);

      color.setHex(i % 2 === 0 ? 0x16a34a : 0x22c55e);
      padInst.setColorAt(i, color);
    });
    padInst.instanceMatrix.needsUpdate = true;
    if (padInst.instanceColor) padInst.instanceColor.needsUpdate = true;
    padInst.computeBoundingSphere();
    group.add(padInst);

    // 3. Blooming multi-petal lily flowers
    const flowers = lilyPatches.filter((p) => p.hasFlower);
    if (flowers.length > 0) {
      const petalGeo = new THREE.ConeGeometry(0.095, 0.22, 5);
      const petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const petalsPerFlower = 6;
      const petalInst = new THREE.InstancedMesh(
        petalGeo,
        petalMat,
        flowers.length * petalsPerFlower,
      );
      petalInst.castShadow = true;

      const stamenGeo = new THREE.SphereGeometry(0.068, 8, 8);
      const stamenMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
      const stamenInst = new THREE.InstancedMesh(stamenGeo, stamenMat, flowers.length);

      let pIdx = 0;
      flowers.forEach((patch, fIdx) => {
        const w = gridToWorldFn(patch.gridX, patch.gridZ);
        color.set(patch.flowerColorHex);

        for (let k = 0; k < petalsPerFlower; k++) {
          const angle = patch.rotationY + (k * Math.PI * 2) / petalsPerFlower;
          const dist = 0.085 * patch.scale;
          dummy.position.set(
            w.x + Math.cos(angle) * dist,
            0.095,
            w.z + Math.sin(angle) * dist,
          );
          dummy.rotation.set(0, -angle + Math.PI / 2, -0.78);
          dummy.scale.set(patch.scale, patch.scale, patch.scale);
          dummy.updateMatrix();
          petalInst.setMatrixAt(pIdx, dummy.matrix);
          petalInst.setColorAt(pIdx, color);
          pIdx++;
        }

        dummy.position.set(w.x, 0.115, w.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(patch.scale, patch.scale, patch.scale);
        dummy.updateMatrix();
        stamenInst.setMatrixAt(fIdx, dummy.matrix);
      });

      petalInst.instanceMatrix.needsUpdate = true;
      if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
      petalInst.computeBoundingSphere();

      stamenInst.instanceMatrix.needsUpdate = true;
      stamenInst.computeBoundingSphere();

      group.add(petalInst);
      group.add(stamenInst);
    }
  }

  return group;
}

export function createMeadowButterflies(
  lilyPatches: readonly { gridX: number; gridZ: number }[],
  gridToWorldFn: (gx: number, gz: number) => { x: number; z: number },
): { group: THREE.Group; rigs: ButterflyRig[] } {
  const container = new THREE.Group();
  const rigs: ButterflyRig[] = [];

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(0.18, 0.22, 0.26, 0.08);
  wingShape.quadraticCurveTo(0.22, -0.04, 0.12, -0.06);
  wingShape.quadraticCurveTo(0.2, -0.18, 0.06, -0.22);
  wingShape.quadraticCurveTo(0.01, -0.14, 0, 0);

  const wingGeo = new THREE.ShapeGeometry(wingShape);
  const bodyGeo = new THREE.BoxGeometry(0.035, 0.035, 0.2);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

  const wingColors = [0xf97316, 0xfacc15, 0x38bdf8, 0xc084fc, 0xfb7185];
  const anchorCount = Math.min(22, Math.max(lilyPatches.length, 1));

  for (let i = 0; i < 22; i++) {
    const anchor = lilyPatches[(i * 7) % anchorCount] ?? { gridX: 25, gridZ: 25 };
    const worldAnchor = gridToWorldFn(anchor.gridX, anchor.gridZ);

    const butterflyGroup = new THREE.Group();
    const wingMat = new THREE.MeshLambertMaterial({
      color: wingColors[i % wingColors.length],
      side: THREE.DoubleSide,
    });

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    butterflyGroup.add(body);

    const rightPivot = new THREE.Group();
    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.rotation.x = -Math.PI / 2;
    rightWing.castShadow = true;
    rightPivot.add(rightWing);
    butterflyGroup.add(rightPivot);

    const leftPivot = new THREE.Group();
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.rotation.x = -Math.PI / 2;
    leftWing.scale.x = -1;
    leftWing.castShadow = true;
    leftPivot.add(leftWing);
    butterflyGroup.add(leftPivot);

    const scale = 0.85 + (i % 4) * 0.12;
    butterflyGroup.scale.set(scale, scale, scale);

    container.add(butterflyGroup);
    rigs.push({
      group: butterflyGroup,
      leftWing: leftPivot,
      rightWing: rightPivot,
      centerX: worldAnchor.x,
      centerZ: worldAnchor.z,
      baseY: 1.05 + (i % 5) * 0.28,
      radiusX: 1.4 + (i % 4) * 0.65,
      radiusZ: 1.1 + ((i + 2) % 4) * 0.55,
      flightSpeed: 0.45 + (i % 5) * 0.08,
      flightPhase: i * 1.37,
      flapSpeed: 12.5 + (i % 4) * 1.8,
      flapPhase: i * 0.9,
    });
  }

  return { group: container, rigs };
}

export function createBauhausFloorInlays(
  shapes: readonly {
    gridX: number;
    gridZ: number;
    shape: 'circle' | 'square' | 'triangle' | 'ring';
    colorHex: string;
    scale: number;
    rotationY: number;
  }[],
  gridToWorldFn: (gx: number, gz: number) => { x: number; z: number },
): THREE.Group {
  const group = new THREE.Group();
  if (shapes.length === 0) return group;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const circles = shapes.filter((s) => s.shape === 'circle');
  const squares = shapes.filter((s) => s.shape === 'square');
  const triangles = shapes.filter((s) => s.shape === 'triangle');
  const rings = shapes.filter((s) => s.shape === 'ring');

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.65,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const buildBatch = (
    items: typeof shapes,
    geo: THREE.BufferGeometry,
    yOffset: number,
  ) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, baseMat.clone(), items.length);
    inst.receiveShadow = true;
    items.forEach((item, idx) => {
      const w = gridToWorldFn(item.gridX, item.gridZ);
      dummy.position.set(w.x, yOffset, w.z);
      dummy.rotation.set(-Math.PI / 2, 0, item.rotationY);
      dummy.scale.set(item.scale, item.scale, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      color.set(item.colorHex);
      inst.setColorAt(idx, color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  };

  buildBatch(circles, new THREE.CircleGeometry(0.42, 24), 0.012);
  buildBatch(squares, new THREE.PlaneGeometry(0.82, 0.82), 0.012);

  const triShape = new THREE.Shape();
  triShape.moveTo(-0.42, -0.42);
  triShape.lineTo(0.42, -0.42);
  triShape.lineTo(-0.42, 0.42);
  triShape.closePath();
  buildBatch(triangles, new THREE.ShapeGeometry(triShape), 0.012);
  buildBatch(rings, new THREE.RingGeometry(0.24, 0.42, 24), 0.012);

  baseMat.dispose();
  return group;
}

export function createBauhausDraftingTableProps(boardSize: number): THREE.Group {
  const group = new THREE.Group();
  const half = boardSize / 2;

  // 1. Matte charcoal architectural cutting mat surrounding the 75x75 cyanotype sheet
  const cuttingMat = new THREE.Mesh(
    new THREE.BoxGeometry(boardSize + 4.4, 0.9, boardSize + 4.4),
    new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      roughness: 0.88,
      metalness: 0.08,
    }),
  );
  cuttingMat.position.set(0, -0.72, 0);
  cuttingMat.receiveShadow = true;
  group.add(cuttingMat);

  // 2. Warm oak architect drafting table slab extending underneath
  const oakTable = new THREE.Mesh(
    new THREE.BoxGeometry(boardSize + 24, 1.4, boardSize + 24),
    new THREE.MeshStandardMaterial({
      color: 0x8b5e3c,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  oakTable.position.set(0, -1.85, 0);
  oakTable.receiveShadow = true;
  group.add(oakTable);

  // 3. Four masking-tape drafting tabs pinning the 75x75 blueprint corners to the cutting mat
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe6,
    roughness: 0.78,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const tapeOffsets: [number, number, number][] = [
    [-half - 0.1, -half - 0.1, Math.PI / 4],
    [half + 0.1, -half - 0.1, -Math.PI / 4],
    [-half - 0.1, half + 0.1, -Math.PI / 4],
    [half + 0.1, half + 0.1, Math.PI / 4],
  ];
  for (const [tx, tz, rot] of tapeOffsets) {
    const tape = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.03, 0.85), tapeMat);
    tape.position.set(tx, 0.022, tz);
    tape.rotation.y = rot;
    tape.receiveShadow = true;
    group.add(tape);
  }

  // 4. Oversized Architect T-Square along the West edge of the blueprint sheet
  const tSquareGroup = new THREE.Group();
  const mahoganyMat = new THREE.MeshStandardMaterial({
    color: 0x5c2c1d,
    roughness: 0.48,
    metalness: 0.12,
  });
  const mapleMat = new THREE.MeshStandardMaterial({
    color: 0xe6d3b3,
    roughness: 0.42,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.28,
    metalness: 0.82,
  });

  const tHead = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 12.5), mahoganyMat);
  tHead.position.set(-half - 1.5, 0.12, 0);
  tHead.castShadow = true;
  tHead.receiveShadow = true;
  tSquareGroup.add(tHead);

  const tBlade = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.18, boardSize - 4), mapleMat);
  tBlade.position.set(-half - 1.25, 0.05, 0);
  tBlade.castShadow = true;
  tBlade.receiveShadow = true;
  tSquareGroup.add(tBlade);

  const tBrass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, boardSize - 4), brassMat);
  tBrass.position.set(-half - 0.68, 0.05, 0);
  tSquareGroup.add(tBrass);
  group.add(tSquareGroup);

  // 5. Bauhaus Yellow 30-60 Drafting Set Square resting on the East table margin
  const triGeoShape = new THREE.Shape();
  triGeoShape.moveTo(0, 0);
  triGeoShape.lineTo(7.2, 0);
  triGeoShape.lineTo(0, 12.4);
  triGeoShape.closePath();

  const innerHole = new THREE.Path();
  innerHole.moveTo(1.5, 1.5);
  innerHole.lineTo(4.0, 1.5);
  innerHole.lineTo(1.5, 6.2);
  innerHole.closePath();
  triGeoShape.holes.push(innerHole);

  const setSquareGeo = new THREE.ExtrudeGeometry(triGeoShape, {
    depth: 0.22,
    bevelEnabled: false,
  });
  const setSquare = new THREE.Mesh(
    setSquareGeo,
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
  setSquare.position.set(half + 2.6, 0.02, 18);
  setSquare.castShadow = true;
  group.add(setSquare);

  // 6. Red Bauhaus Carpenter Pencil & Blue Blueprint Tube along the East & South margins
  const pencilBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 9.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }),
  );
  pencilBody.rotation.x = Math.PI / 2;
  pencilBody.rotation.z = -0.22;
  pencilBody.position.set(half + 4.4, 0.15, -14);
  pencilBody.castShadow = true;
  group.add(pencilBody);

  const pencilTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 1.1, 6),
    mapleMat,
  );
  pencilTip.rotation.x = -Math.PI / 2;
  pencilTip.rotation.z = 0.22;
  pencilTip.position.set(half + 3.25, 0.15, -19.2);
  group.add(pencilTip);

  const rolledTube = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 16, 20),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.15 }),
  );
  rolledTube.rotation.z = Math.PI / 2;
  rolledTube.position.set(-14, 0.2, half + 3.8);
  rolledTube.castShadow = true;
  group.add(rolledTube);

  return group;
}
