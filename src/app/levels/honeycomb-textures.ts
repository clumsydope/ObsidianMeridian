import * as THREE from 'three';
import type { BlockAxis3D } from './rapier-cage-physics';

function drawHoneycombPanel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isLongFace: boolean,
): void {
  // Warm golden-amber honey gradient background
  const bg = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    w * 0.05,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  bg.addColorStop(0, '#fef08a');
  bg.addColorStop(0.45, '#f59e0b');
  bg.addColorStop(1, '#92400e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Hexagonal honeycomb lattice cells
  const radius = isLongFace ? h * 0.145 : w * 0.13;
  const hexHeight = Math.sqrt(3) * radius;
  const horizStep = radius * 1.5;
  const cols = Math.ceil(w / horizStep) + 2;
  const rows = Math.ceil(h / hexHeight) + 2;

  ctx.save();
  for (let col = -1; col < cols; col++) {
    for (let row = -1; row < rows; row++) {
      const cx = col * horizStep;
      const cy = row * hexHeight + (col % 2 === 0 ? 0 : hexHeight * 0.5);

      // Build hexagon path
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        const px = cx + Math.cos(angle) * (radius * 0.92);
        const py = cy + Math.sin(angle) * (radius * 0.92);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      // Alternate translucent golden nectar depth
      const nectarTone = (col * 3 + row * 5) % 4;
      if (nectarTone === 0) ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
      else if (nectarTone === 1) ctx.fillStyle = 'rgba(251, 191, 36, 0.65)';
      else if (nectarTone === 2) ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
      else ctx.fillStyle = 'rgba(217, 119, 6, 0.78)';
      ctx.fill();

      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = Math.max(3, Math.round(radius * 0.12));
      ctx.stroke();

      // Inner beeswax bevel highlight
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        const px = cx + Math.cos(angle) * (radius * 0.72);
        const py = cy + Math.sin(angle) * (radius * 0.72);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.42)';
      ctx.lineWidth = Math.max(1.5, Math.round(radius * 0.05));
      ctx.stroke();
    }
  }
  ctx.restore();

  // Gilded royal-amber outer frame
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = Math.max(10, Math.round(h * 0.032));
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = Math.max(4, Math.round(h * 0.012));
  ctx.strokeRect(18, 18, w - 36, h - 36);
}

export function createHoneycombFaceTexture(
  width: number,
  height: number,
  isLongFace: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    drawHoneycombPanel(ctx, width, height, isLongFace);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHubHoneycombCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const tex = createHoneycombFaceTexture(512, 512, false, maxAnisotropy);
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

export function createLevelSixHoneycombMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const endTex = createHoneycombFaceTexture(512, 512, false, maxAnisotropy);
  const longTex = createHoneycombFaceTexture(1024, 512, true, maxAnisotropy);

  const endMat = new THREE.MeshLambertMaterial({
    map: endTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x92400e),
    emissiveIntensity: 0.3,
  });
  const longMat = new THREE.MeshLambertMaterial({
    map: longTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x92400e),
    emissiveIntensity: 0.3,
  });

  // BoxGeometry(1.94, 0.94, 0.94): +X/-X are end caps; +Y/-Y/+Z/-Z are long faces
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

function createAxisBlockPanelTexture(
  width: number,
  height: number,
  axis: BlockAxis3D,
  mode: 'end' | 'horizontal-rail' | 'vertical-rail',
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
            baseTop: variantIndex % 2 === 0 ? '#3f2e21' : '#4a3525',
            baseBot: '#241a13',
            border: '#d97706',
            groove: '#fbbf24',
          }
        : axis === 'y'
          ? {
              baseTop: variantIndex % 2 === 0 ? '#1e3a2f' : '#244538',
              baseBot: '#12251e',
              border: '#10b981',
              groove: '#6ee7b7',
            }
          : {
              baseTop: variantIndex % 2 === 0 ? '#22384c' : '#284359',
              baseBot: '#142331',
              border: '#0284c7',
              groove: '#7dd3fc',
            };

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, palette.baseTop);
    grad.addColorStop(1, palette.baseBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    if (mode === 'end') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 8;
      ctx.strokeRect(54, 54, width - 108, height - 108);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (mode === 'horizontal-rail') {
      ctx.fillStyle = '#0c121b';
      ctx.fillRect(42, height * 0.41, width - 84, height * 0.18);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(54, height * 0.465, width - 108, height * 0.07);
      ctx.globalAlpha = 1;

      drawCornerRivets(ctx, width, height);
    } else {
      // Vertical rail groove running along V axis
      ctx.fillStyle = '#0c121b';
      ctx.fillRect(width * 0.41, 42, width * 0.18, height - 84);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(width * 0.465, 54, width * 0.07, height - 108);
      ctx.globalAlpha = 1;

      drawCornerRivets(ctx, width, height);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function drawCornerRivets(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const bolts: [number, number][] = [
    [48, 48],
    [width - 48, 48],
    [48, height - 48],
    [width - 48, height - 48],
  ];
  ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
  for (const [bx, by] of bolts) {
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createLevelSixAxisBlockMesh(
  axis: BlockAxis3D,
  variantIndex: number,
  maxAnisotropy: number,
): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const endTex = createAxisBlockPanelTexture(256, 256, axis, 'end', variantIndex, maxAnisotropy);
  const endMat = new THREE.MeshLambertMaterial({ map: endTex, color: 0xffffff });
  const textures: THREE.Texture[] = [endTex];
  let materials: THREE.MeshLambertMaterial[];
  let geometry: THREE.BoxGeometry;

  if (axis === 'x') {
    const horizTex = createAxisBlockPanelTexture(
      512,
      256,
      axis,
      'horizontal-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(horizTex);
    const longMat = new THREE.MeshLambertMaterial({ map: horizTex, color: 0xffffff });
    materials = [endMat, endMat, longMat, longMat, longMat, longMat];
    geometry = new THREE.BoxGeometry(1.94, 0.94, 0.94);
  } else if (axis === 'y') {
    const vertTex = createAxisBlockPanelTexture(
      256,
      512,
      axis,
      'vertical-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(vertTex);
    const vertMat = new THREE.MeshLambertMaterial({ map: vertTex, color: 0xffffff });
    // +Y and -Y (indices 2, 3) are end caps; +X/-X/+Z/-Z are tall vertical sides
    materials = [vertMat, vertMat, endMat, endMat, vertMat, vertMat];
    geometry = new THREE.BoxGeometry(0.94, 1.94, 0.94);
  } else {
    const horizTex = createAxisBlockPanelTexture(
      512,
      256,
      axis,
      'horizontal-rail',
      variantIndex,
      maxAnisotropy,
    );
    const vertTex = createAxisBlockPanelTexture(
      256,
      512,
      axis,
      'vertical-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(horizTex, vertTex);
    const sideMat = new THREE.MeshLambertMaterial({ map: horizTex, color: 0xffffff });
    const topMat = new THREE.MeshLambertMaterial({ map: vertTex, color: 0xffffff });
    // +X/-X use horizTex (U=Z); +Y/-Y use vertTex (V=Z); +Z/-Z are end caps
    materials = [sideMat, sideMat, topMat, topMat, endMat, endMat];
    geometry = new THREE.BoxGeometry(0.94, 0.94, 1.94);
  }

  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials,
    textures,
  };
}
