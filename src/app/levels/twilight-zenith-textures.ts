import * as THREE from 'three';

function drawZenithFace(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  // Deep obsidian twilight basalt gradient
  const grad = ctx.createRadialGradient(half, half, size * 0.06, half, half, size * 0.72);
  grad.addColorStop(0, '#273247');
  grad.addColorStop(0.55, '#192130');
  grad.addColorStop(1, '#0e131d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Carved outer twilight basalt frame
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 18;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  ctx.strokeStyle = '#fcd34d';
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, size - 72, size - 72);

  // Diagonal zenith spire step chevrons
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 10;
  for (const r of [154, 112]) {
    ctx.beginPath();
    ctx.moveTo(half, half - r);
    ctx.lineTo(half + r, half);
    ctx.lineTo(half, half + r);
    ctx.lineTo(half - r, half);
    ctx.closePath();
    ctx.stroke();
  }

  // Radiant amber-gold summit core seal
  const coreGrad = ctx.createRadialGradient(half, half, 6, half, half, 62);
  coreGrad.addColorStop(0, '#fef3c7');
  coreGrad.addColorStop(0.45, '#f59e0b');
  coreGrad.addColorStop(1, '#92400e');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(half, half, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(half, half, 54, 0, Math.PI * 2);
  ctx.stroke();

  // Four corner rivets
  ctx.fillStyle = '#fbbf24';
  const rivets: [number, number][] = [
    [64, 64],
    [size - 64, 64],
    [64, size - 64],
    [size - 64, size - 64],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 14, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createTwilightZenithFaceTexture(
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    drawZenithFace(ctx, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHubTwilightZenithCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const tex = createTwilightZenithFaceTexture(maxAnisotropy);
  const mat = new THREE.MeshLambertMaterial({
    map: tex,
    color: 0xffffff,
    emissive: new THREE.Color(0x92400e),
    emissiveIntensity: 0.22,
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
