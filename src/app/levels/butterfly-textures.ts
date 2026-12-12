import * as THREE from 'three';
import type { BlockAxis3D, BlockLength3D } from './rapier-cage-physics';

function drawButterflyEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  wingSpan: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle iridescent shimmer aura behind the butterfly
  const halo = ctx.createRadialGradient(0, 0, wingSpan * 0.05, 0, 0, wingSpan * 0.68);
  halo.addColorStop(0, 'rgba(224, 242, 254, 0.48)');
  halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.22)');
  halo.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, wingSpan * 0.68, 0, Math.PI * 2);
  ctx.fill();

  const drawWingPair = (mirror: 1 | -1) => {
    ctx.save();
    ctx.scale(mirror, 1);

    // Upper forewing
    const foreGrad = ctx.createLinearGradient(0, -wingSpan * 0.42, wingSpan * 0.52, wingSpan * 0.08);
    foreGrad.addColorStop(0, '#bae6fd');
    foreGrad.addColorStop(0.35, '#38bdf8');
    foreGrad.addColorStop(0.78, '#0284c7');
    foreGrad.addColorStop(1, '#0f172a');

    ctx.beginPath();
    ctx.moveTo(wingSpan * 0.03, -wingSpan * 0.08);
    ctx.bezierCurveTo(
      wingSpan * 0.16,
      -wingSpan * 0.44,
      wingSpan * 0.48,
      -wingSpan * 0.46,
      wingSpan * 0.5,
      -wingSpan * 0.22,
    );
    ctx.bezierCurveTo(
      wingSpan * 0.52,
      -wingSpan * 0.02,
      wingSpan * 0.36,
      wingSpan * 0.1,
      wingSpan * 0.04,
      wingSpan * 0.05,
    );
    ctx.closePath();
    ctx.fillStyle = foreGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(3, wingSpan * 0.025);
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Lower hindwing
    const hindGrad = ctx.createLinearGradient(0, 0, wingSpan * 0.42, wingSpan * 0.42);
    hindGrad.addColorStop(0, '#fde047');
    hindGrad.addColorStop(0.35, '#38bdf8');
    hindGrad.addColorStop(0.85, '#0369a1');
    hindGrad.addColorStop(1, '#0f172a');

    ctx.beginPath();
    ctx.moveTo(wingSpan * 0.04, wingSpan * 0.03);
    ctx.bezierCurveTo(
      wingSpan * 0.34,
      wingSpan * 0.05,
      wingSpan * 0.43,
      wingSpan * 0.28,
      wingSpan * 0.3,
      wingSpan * 0.41,
    );
    ctx.bezierCurveTo(
      wingSpan * 0.18,
      wingSpan * 0.46,
      wingSpan * 0.06,
      wingSpan * 0.32,
      wingSpan * 0.03,
      wingSpan * 0.16,
    );
    ctx.closePath();
    ctx.fillStyle = hindGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(3, wingSpan * 0.025);
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Delicate dark wing veins
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = Math.max(1.5, wingSpan * 0.011);
    const veins: [number, number, number, number][] = [
      [0.05, -0.04, 0.41, -0.25],
      [0.06, -0.02, 0.43, -0.11],
      [0.06, 0.01, 0.35, 0.03],
      [0.05, 0.07, 0.31, 0.24],
      [0.05, 0.11, 0.21, 0.35],
    ];
    for (const [x0, y0, x1, y1] of veins) {
      ctx.beginPath();
      ctx.moveTo(wingSpan * x0, wingSpan * y0);
      ctx.quadraticCurveTo(
        wingSpan * ((x0 + x1) * 0.5),
        wingSpan * ((y0 + y1) * 0.46),
        wingSpan * x1,
        wingSpan * y1,
      );
      ctx.stroke();
    }

    // Golden-ivory marginal spots along outer wing border
    const spots: [number, number, number][] = [
      [0.44, -0.26, 0.024],
      [0.45, -0.15, 0.021],
      [0.41, -0.05, 0.019],
      [0.32, 0.26, 0.02],
      [0.24, 0.35, 0.018],
    ];
    ctx.fillStyle = '#fef08a';
    for (const [sx, sy, sr] of spots) {
      ctx.beginPath();
      ctx.arc(wingSpan * sx, wingSpan * sy, Math.max(2, wingSpan * sr), 0, Math.PI * 2);
      ctx.fill();
    }

    // Curled antenna
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(2, wingSpan * 0.014);
    ctx.beginPath();
    ctx.moveTo(wingSpan * 0.015, -wingSpan * 0.16);
    ctx.quadraticCurveTo(
      wingSpan * 0.07,
      -wingSpan * 0.34,
      wingSpan * 0.15,
      -wingSpan * 0.38,
    );
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(wingSpan * 0.15, -wingSpan * 0.38, Math.max(2, wingSpan * 0.018), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawWingPair(1);
  drawWingPair(-1);

  // Velvet dark thorax and slender abdomen center body
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(0, 0.02 * wingSpan, wingSpan * 0.036, wingSpan * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(0, -wingSpan * 0.14, wingSpan * 0.028, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawButterflyPanel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isLongFace: boolean,
): void {
  // Deep conservatory teal-indigo gradient backdrop
  const bg = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    w * 0.06,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  bg.addColorStop(0, '#1e3a5f');
  bg.addColorStop(0.55, '#0c2340');
  bg.addColorStop(1, '#081326');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle botanical diamond trellis lines
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.12)';
  ctx.lineWidth = 2;
  const step = Math.round(h * 0.25);
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + h, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.restore();

  if (isLongFace) {
    drawButterflyEmblem(ctx, w * 0.28, h * 0.5, h * 0.74);
    drawButterflyEmblem(ctx, w * 0.72, h * 0.5, h * 0.74);
  } else {
    drawButterflyEmblem(ctx, w * 0.5, h * 0.5, Math.min(w, h) * 0.8);
  }

  // Conservatory gilded cyan-gold trim
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = Math.max(10, Math.round(h * 0.032));
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = Math.max(4, Math.round(h * 0.012));
  ctx.strokeRect(18, 18, w - 36, h - 36);
}

export function createButterflyFaceTexture(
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
    drawButterflyPanel(ctx, width, height, isLongFace);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHubButterflyCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const tex = createButterflyFaceTexture(512, 512, false, maxAnisotropy);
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

export function createLevelEightButterflyMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const endTex = createButterflyFaceTexture(512, 512, false, maxAnisotropy);
  const longTex = createButterflyFaceTexture(1024, 512, true, maxAnisotropy);

  const endMat = new THREE.MeshLambertMaterial({
    map: endTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x0369a1),
    emissiveIntensity: 0.34,
  });
  const longMat = new THREE.MeshLambertMaterial({
    map: longTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x0369a1),
    emissiveIntensity: 0.34,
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

function drawLengthPips(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  length: BlockLength3D,
  color: string,
  horizontal: boolean,
): void {
  const spacing = 22;
  const start = -((length - 1) * spacing) / 2;
  ctx.fillStyle = color;
  for (let i = 0; i < length; i++) {
    const px = horizontal ? cx + start + i * spacing : cx;
    const py = horizontal ? cy : cy + start + i * spacing;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function createConservatoryBeamTexture(
  width: number,
  height: number,
  axis: BlockAxis3D,
  length: BlockLength3D,
  mode: 'end' | 'horizontal-rail' | 'vertical-rail',
  variantIndex: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 3-long beams feature warm cedar-bronze & botanical trim; 2-long beams feature slate-sage/iris conservatory tones
    const palette =
      axis === 'x'
        ? {
            baseTop: length === 3 ? '#523421' : variantIndex % 2 === 0 ? '#422f22' : '#4d3728',
            baseBot: '#21150e',
            border: length === 3 ? '#f59e0b' : '#d97706',
            groove: '#fde047',
          }
        : axis === 'y'
          ? {
              baseTop: length === 3 ? '#1a4236' : variantIndex % 2 === 0 ? '#1e3a32' : '#25473e',
              baseBot: '#0f241e',
              border: length === 3 ? '#34d399' : '#10b981',
              groove: '#a7f3d0',
            }
          : {
              baseTop: length === 3 ? '#2c254d' : variantIndex % 2 === 0 ? '#272a4a' : '#31355c',
              baseBot: '#15172b',
              border: length === 3 ? '#a78bfa' : '#818cf8',
              groove: '#ddd6fe',
            };

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, palette.baseTop);
    grad.addColorStop(1, palette.baseBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = length === 3 ? 14 : 11;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    if (mode === 'end') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 8;
      ctx.strokeRect(48, 48, width - 96, height - 96);
      drawLengthPips(ctx, width / 2, height / 2, length, palette.groove, true);
    } else if (mode === 'horizontal-rail') {
      ctx.fillStyle = '#090e17';
      ctx.fillRect(42, height * 0.41, width - 84, height * 0.18);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(54, height * 0.465, width - 108, height * 0.07);
      ctx.globalAlpha = 1;

      // Subtle segment divider lines so players see 2-unit vs 3-unit span clearly
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 4;
      for (let s = 1; s < length; s++) {
        const sx = (width / length) * s;
        ctx.beginPath();
        ctx.moveTo(sx, 26);
        ctx.lineTo(sx, height * 0.36);
        ctx.moveTo(sx, height * 0.64);
        ctx.lineTo(sx, height - 26);
        ctx.stroke();
      }
      drawLengthPips(ctx, width / 2, height * 0.22, length, palette.groove, true);
    } else {
      ctx.fillStyle = '#090e17';
      ctx.fillRect(width * 0.41, 42, width * 0.18, height - 84);

      ctx.fillStyle = palette.groove;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(width * 0.465, 54, width * 0.07, height - 108);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 4;
      for (let s = 1; s < length; s++) {
        const sy = (height / length) * s;
        ctx.beginPath();
        ctx.moveTo(26, sy);
        ctx.lineTo(width * 0.36, sy);
        ctx.moveTo(width * 0.64, sy);
        ctx.lineTo(width - 26, sy);
        ctx.stroke();
      }
      drawLengthPips(ctx, width * 0.22, height / 2, length, palette.groove, false);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createLevelEightObstacleMesh(
  axis: BlockAxis3D,
  length: BlockLength3D,
  variantIndex: number,
  maxAnisotropy: number,
): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const longSpan = length - 0.06; // 1.94 for 2u, 2.94 for 3u
  const texLongSize = length === 3 ? 768 : 512;

  const endTex = createConservatoryBeamTexture(
    256,
    256,
    axis,
    length,
    'end',
    variantIndex,
    maxAnisotropy,
  );
  const endMat = new THREE.MeshLambertMaterial({ map: endTex, color: 0xffffff });
  const textures: THREE.Texture[] = [endTex];
  let materials: THREE.MeshLambertMaterial[];
  let geometry: THREE.BoxGeometry;

  if (axis === 'x') {
    const horizTex = createConservatoryBeamTexture(
      texLongSize,
      256,
      axis,
      length,
      'horizontal-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(horizTex);
    const longMat = new THREE.MeshLambertMaterial({ map: horizTex, color: 0xffffff });
    materials = [endMat, endMat, longMat, longMat, longMat, longMat];
    geometry = new THREE.BoxGeometry(longSpan, 0.94, 0.94);
  } else if (axis === 'y') {
    const vertTex = createConservatoryBeamTexture(
      256,
      texLongSize,
      axis,
      length,
      'vertical-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(vertTex);
    const vertMat = new THREE.MeshLambertMaterial({ map: vertTex, color: 0xffffff });
    materials = [vertMat, vertMat, endMat, endMat, vertMat, vertMat];
    geometry = new THREE.BoxGeometry(0.94, longSpan, 0.94);
  } else {
    const horizTex = createConservatoryBeamTexture(
      texLongSize,
      256,
      axis,
      length,
      'horizontal-rail',
      variantIndex,
      maxAnisotropy,
    );
    const vertTex = createConservatoryBeamTexture(
      256,
      texLongSize,
      axis,
      length,
      'vertical-rail',
      variantIndex,
      maxAnisotropy,
    );
    textures.push(horizTex, vertTex);
    const sideMat = new THREE.MeshLambertMaterial({ map: horizTex, color: 0xffffff });
    const topMat = new THREE.MeshLambertMaterial({ map: vertTex, color: 0xffffff });
    materials = [sideMat, sideMat, topMat, topMat, endMat, endMat];
    geometry = new THREE.BoxGeometry(0.94, 0.94, longSpan);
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
