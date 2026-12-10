import * as THREE from 'three';
import { DieFace } from './level-one-data';

function drawIvoryTileBase(ctx: CanvasRenderingContext2D, size: number): void {
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.72,
  );
  grad.addColorStop(0, '#faf6ee');
  grad.addColorStop(0.75, '#f2eadc');
  grad.addColorStop(1, '#dfd4bf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Outer carved bevel border
  ctx.strokeStyle = '#c5b79f';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, size - 18, size - 18);

  // Subtle inner hairline frame
  ctx.strokeStyle = 'rgba(130, 114, 92, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, size - 64, size - 64);
}

function drawMahjongCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
): void {
  // Subtle recessed rim
  ctx.beginPath();
  ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fill();

  // Outer colored ring
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Traditional white/ivory inner ring
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = '#faf6ee';
  ctx.lineWidth = radius * 0.16;
  ctx.stroke();

  // Center jewel dot
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#faf6ee';
  ctx.fill();
}

function drawMahjongSevenBallFace(ctx: CanvasRenderingContext2D, size: number): void {
  drawIvoryTileBase(ctx, size);

  // Traditional Mahjong 7-Ball (Seven Dots / 七筒):
  // Top diagonal arc of 3 jade green dots + bottom 2x2 grid of 4 crimson red dots
  const green = '#15803d';
  const red = '#b91c1c';
  const r = 42;

  const greenDots: [number, number][] = [
    [138, 122],
    [256, 152],
    [374, 182],
  ];
  for (const [x, y] of greenDots) {
    drawMahjongCircle(ctx, x, y, r, green);
  }

  const redDots: [number, number][] = [
    [168, 294],
    [344, 294],
    [168, 398],
    [344, 398],
  ];
  for (const [x, y] of redDots) {
    drawMahjongCircle(ctx, x, y, r, red);
  }
}

function drawPip(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const radius = 40;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x - 6, y - 6, radius * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
}

function drawStandardDiceFace(
  ctx: CanvasRenderingContext2D,
  size: number,
  pips: 2 | 3 | 4 | 5 | 6,
): void {
  drawIvoryTileBase(ctx, size);

  const ink = pips === 4 ? '#b91c1c' : '#1e293b';
  const low = 138;
  const mid = 256;
  const high = 374;

  const coordsMap: Record<2 | 3 | 4 | 5 | 6, [number, number][]> = {
    2: [
      [low, low],
      [high, high],
    ],
    3: [
      [low, low],
      [mid, mid],
      [high, high],
    ],
    4: [
      [low, low],
      [high, low],
      [low, high],
      [high, high],
    ],
    5: [
      [low, low],
      [high, low],
      [mid, mid],
      [low, high],
      [high, high],
    ],
    6: [
      [low, 128],
      [high, 128],
      [low, mid],
      [high, mid],
      [low, 384],
      [high, 384],
    ],
  };

  for (const [px, py] of coordsMap[pips]) {
    drawPip(ctx, px, py, ink);
  }
}

export function createDiceFaceTexture(
  face: DieFace,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (face === '7ball') {
      drawMahjongSevenBallFace(ctx, size);
    } else {
      drawStandardDiceFace(ctx, size, face);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createLambertDiceMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  // BoxGeometry face order: +X (East), -X (West), +Y (Top), -Y (Bottom), +Z (South), -Z (North)
  // Matches INITIAL_DIE_ORIENTATION: east=3, west=4, top='7ball', bottom=6, south=5, north=2
  const faceOrder: DieFace[] = [3, 4, '7ball', 6, 5, 2];
  const textures: THREE.CanvasTexture[] = [];
  const materials: THREE.MeshLambertMaterial[] = [];

  for (const face of faceOrder) {
    const tex = createDiceFaceTexture(face, maxAnisotropy);
    textures.push(tex);
    materials.push(
      new THREE.MeshLambertMaterial({
        map: tex,
        color: 0xffffff,
      }),
    );
  }

  const geometry = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return { mesh, materials, textures };
}

export function createSevenBallGoalTexture(
  stamped: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = stamped ? '#132620' : '#181e2a';
    ctx.fillRect(0, 0, size, size);

    // Outer frame
    ctx.strokeStyle = stamped ? '#34d399' : '#f59e0b';
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, size - 40, size - 40);

    // Corner notches
    ctx.fillStyle = stamped ? '#6ee7b7' : '#fbbf24';
    const corners: [number, number][] = [
      [20, 20],
      [size - 56, 20],
      [20, size - 56],
      [size - 56, size - 56],
    ];
    for (const [cx, cy] of corners) {
      ctx.fillRect(cx, cy, 36, 36);
    }

    // Mahjong 7-Ball target imprint in the center of the pad
    const green = stamped ? '#34d399' : 'rgba(52, 211, 153, 0.45)';
    const red = stamped ? '#f87171' : 'rgba(248, 113, 113, 0.45)';
    const r = 30;

    const topDots: [number, number][] = [
      [158, 148],
      [256, 174],
      [354, 200],
    ];
    for (const [x, y] of topDots) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = green;
      ctx.lineWidth = stamped ? 10 : 6;
      ctx.stroke();
      if (stamped) {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = green;
        ctx.fill();
      }
    }

    const botDots: [number, number][] = [
      [182, 294],
      [330, 294],
      [182, 382],
      [330, 382],
    ];
    for (const [x, y] of botDots) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = red;
      ctx.lineWidth = stamped ? 10 : 6;
      ctx.stroke();
      if (stamped) {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = red;
        ctx.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}
