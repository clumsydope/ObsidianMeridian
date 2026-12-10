import * as THREE from 'three';

function drawBrainGyriPanel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isTargetLongFace: boolean,
): void {
  // Deep spooky Halloween twilight-plum necrotic base
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.06, w * 0.5, h * 0.5, Math.max(w, h) * 0.68);
  bg.addColorStop(0, '#4c0519');
  bg.addColorStop(0.65, '#3b0764');
  bg.addColorStop(1, '#1e0b2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle stitched Halloween border
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = Math.max(6, Math.round(h * 0.02));
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Corner Halloween stitch ticks
  ctx.strokeStyle = '#bef264';
  ctx.lineWidth = 4;
  for (let x = 28; x < w - 28; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x + 8, 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, h - 22);
    ctx.lineTo(x + 8, h - 6);
    ctx.stroke();
  }

  // Central hemisphere fissure
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawFolds = (seedOffset: number) => {
    const rows = 4;
    const cols = isTargetLongFace ? 6 : 3;
    const marginX = w * 0.12;
    const marginY = h * 0.14;
    const spanX = w - marginX * 2;
    const spanY = h - marginY * 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = marginX + ((c + 0.5) / cols) * spanX;
        const cy = marginY + ((r + 0.5) / rows) * spanY;
        const wave = Math.sin((r * 2.1 + c * 1.7 + seedOffset) * 1.3);
        const rx = (spanX / cols) * 0.48;
        const ry = (spanY / rows) * 0.42;

        // Deep dark purple-crimson sulcus shadow
        ctx.beginPath();
        ctx.moveTo(cx - rx, cy + wave * ry * 0.45);
        ctx.bezierCurveTo(
          cx - rx * 0.3,
          cy - ry * 1.15,
          cx + rx * 0.3,
          cy + ry * 1.15,
          cx + rx,
          cy - wave * ry * 0.45,
        );
        ctx.strokeStyle = '#2e0219';
        ctx.lineWidth = h * 0.095;
        ctx.stroke();

        // Fleshy crimson-magenta brain tissue lobe
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = h * 0.068;
        ctx.stroke();

        // Highlighted coral-rose cerebral gyrus ridge
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = h * 0.036;
        ctx.stroke();

        // Pale pinkish-cream crest highlight
        ctx.strokeStyle = 'rgba(254, 205, 211, 0.72)';
        ctx.lineWidth = h * 0.014;
        ctx.stroke();
      }
    }
  };

  drawFolds(0.4);

  // Central longitudinal suture fissure
  ctx.beginPath();
  ctx.moveTo(w * 0.08, h * 0.5);
  ctx.bezierCurveTo(w * 0.35, h * 0.46, w * 0.65, h * 0.54, w * 0.92, h * 0.5);
  ctx.strokeStyle = '#1f0524';
  ctx.lineWidth = h * 0.042;
  ctx.stroke();

  // Eerie Halloween glowing slime-green veins along the fissure
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h * 0.5);
  ctx.bezierCurveTo(w * 0.35, h * 0.46, w * 0.65, h * 0.54, w * 0.9, h * 0.5);
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.68)';
  ctx.lineWidth = h * 0.011;
  ctx.stroke();

  // Subtle carved pumpkin-amber & toxic lime nodes
  const nodes: [number, number][] = [
    [w * 0.25, h * 0.28],
    [w * 0.72, h * 0.32],
    [w * 0.36, h * 0.72],
    [w * 0.78, h * 0.7],
  ];
  for (const [nx, ny] of nodes) {
    ctx.beginPath();
    ctx.arc(nx, ny, h * 0.022, 0, Math.PI * 2);
    ctx.fillStyle = '#a3e635';
    ctx.fill();
  }

  ctx.restore();
}

export function createBrainFaceTexture(
  width: number,
  height: number,
  isTargetLongFace: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    drawBrainGyriPanel(ctx, width, height, isTargetLongFace);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHubBrainCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const tex = createBrainFaceTexture(512, 512, false, maxAnisotropy);
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    color: 0xffffff,
  });

  const geometry = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials: [mat],
    textures: [tex],
  };
}

export function createLevelTwoBrainMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  // Long target block slides along X axis -> length 2 along X, 1 along Y, 1 along Z
  const endTex = createBrainFaceTexture(512, 512, false, maxAnisotropy);
  const longTex = createBrainFaceTexture(1024, 512, true, maxAnisotropy);

  const endMat = new THREE.MeshLambertMaterial({
    map: endTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x3f0b1b),
    emissiveIntensity: 0.35,
  });
  const longMat = new THREE.MeshLambertMaterial({
    map: longTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x3f0b1b),
    emissiveIntensity: 0.35,
  });

  // BoxGeometry faces: +X, -X, +Y, -Y, +Z, -Z
  const materials = [endMat, endMat, longMat, longMat, longMat, longMat];
  const geometry = new THREE.BoxGeometry(1.94, 0.94, 0.94);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials,
    textures: [endTex, longTex],
  };
}

function createObstaclePanelTexture(
  width: number,
  height: number,
  axis: 'x' | 'z',
  isEndCap: boolean,
  variantIndex: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const palette =
      axis === 'x'
        ? {
            baseTop: variantIndex % 2 === 0 ? '#2b3345' : '#313a4d',
            baseBot: '#1c2230',
            border: '#b45309',
            groove: '#f59e0b',
          }
        : {
            baseTop: variantIndex % 2 === 0 ? '#263442' : '#2c3d4c',
            baseBot: '#18232d',
            border: '#0e7490',
            groove: '#38bdf8',
          };

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, palette.baseTop);
    grad.addColorStop(1, palette.baseBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    if (isEndCap) {
      // End cap cross-brace plate showing locked end
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 8;
      ctx.strokeRect(56, 56, width - 112, height - 112);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      // Long face: directional slide rail grooves + chevrons indicating movement axis
      ctx.fillStyle = '#0f141e';
      ctx.fillRect(42, height * 0.42, width - 84, height * 0.16);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(54, height * 0.47, width - 108, height * 0.06);
      ctx.globalAlpha = 1;

      // Subtle architectural bolt rivets
      const bolts: [number, number][] = [
        [52, 52],
        [width - 52, 52],
        [52, height - 52],
        [width - 52, height - 52],
      ];
      ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
      for (const [bx, by] of bolts) {
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createLevelTwoObstacleMesh(
  axis: 'x' | 'z',
  variantIndex: number,
  maxAnisotropy: number,
): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const endTex = createObstaclePanelTexture(256, 256, axis, true, variantIndex, maxAnisotropy);
  const longTex = createObstaclePanelTexture(512, 256, axis, false, variantIndex, maxAnisotropy);

  const endMat = new THREE.MeshLambertMaterial({
    map: endTex,
    color: 0xffffff,
  });
  const longMat = new THREE.MeshLambertMaterial({
    map: longTex,
    color: 0xffffff,
  });

  // For axis === 'x': +X/-X are end caps; +Y/-Y/+Z/-Z are long faces
  // For axis === 'z': +Z/-Z are end caps; +X/-X/+Y/-Y are long faces
  const materials =
    axis === 'x'
      ? [endMat, endMat, longMat, longMat, longMat, longMat]
      : [longMat, longMat, longMat, longMat, endMat, endMat];

  const geometry =
    axis === 'x'
      ? new THREE.BoxGeometry(1.94, 0.94, 0.94)
      : new THREE.BoxGeometry(0.94, 0.94, 1.94);

  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials,
    textures: [endTex, longTex],
  };
}
