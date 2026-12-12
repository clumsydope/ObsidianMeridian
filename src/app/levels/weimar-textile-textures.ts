import * as THREE from 'three';
import { WeimarThreadColor } from './level-fourteen-data';

const PALETTES: Record<
  WeimarThreadColor,
  {
    base: string;
    warp: string;
    weft: string;
    border: string;
    accentA: string;
    accentB: string;
    ink: string;
  }
> = {
  ivory: {
    base: '#f4efe6',
    warp: '#e4dccd',
    weft: '#ede5d7',
    border: '#1e2430',
    accentA: '#dc2626',
    accentB: '#d97706',
    ink: '#1e2430',
  },
  crimson: {
    base: '#dc2626',
    warp: '#b91c1c',
    weft: '#ef4444',
    border: '#f4efe6',
    accentA: '#f4efe6',
    accentB: '#1e2430',
    ink: '#f4efe6',
  },
  charcoal: {
    base: '#1e2430',
    warp: '#131822',
    weft: '#2a3344',
    border: '#f4efe6',
    accentA: '#dc2626',
    accentB: '#38bdf8',
    ink: '#f4efe6',
  },
};

function drawTextileGrain(
  ctx: CanvasRenderingContext2D,
  size: number,
  warpColor: string,
  weftColor: string,
  step = 24,
): void {
  ctx.save();
  ctx.lineWidth = 4;
  for (let i = 0; i < size; i += step) {
    ctx.strokeStyle = warpColor;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.strokeStyle = weftColor;
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBauhausFaceMotif(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: WeimarThreadColor,
): void {
  const p = PALETTES[color];
  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, size, size);

  drawTextileGrain(ctx, size, p.warp, p.weft, 22);

  // Outer woven frame
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 18;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  // Inner Bauhaus geometric weaving bars (Anni Albers wall-hanging inspired)
  if (color === 'ivory') {
    ctx.fillStyle = p.ink;
    ctx.fillRect(72, 92, size - 144, 48);
    ctx.fillRect(72, size - 140, size - 144, 48);

    ctx.fillStyle = p.accentA;
    ctx.fillRect(108, 174, 132, 164);

    ctx.fillStyle = p.accentB;
    ctx.fillRect(272, 174, 132, 164);

    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 8;
    ctx.strokeRect(108, 174, 296, 164);
  } else if (color === 'crimson') {
    ctx.fillStyle = p.accentB;
    ctx.fillRect(88, 88, 128, size - 176);
    ctx.fillRect(size - 216, 88, 128, size - 176);

    ctx.fillStyle = p.accentA;
    ctx.fillRect(184, 196, size - 368, 120);

    // Subtle diagonal twill shuttle stripes
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(226, 92, 60, 76);
    ctx.fillRect(226, size - 168, 60, 76);
  } else {
    // Charcoal ink geometric disc + twin vertical crimson/ivory warp pillars
    ctx.fillStyle = p.accentA;
    ctx.fillRect(78, 84, 72, size - 168);
    ctx.fillRect(size - 150, 84, 72, size - 168);

    ctx.fillStyle = '#f4efe6';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 94, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.accentB;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.base;
    ctx.fillRect(size / 2 - 14, size / 2 - 96, 28, 192);
  }
}

export function createWeimarFaceTexture(
  color: WeimarThreadColor,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    drawBauhausFaceMotif(ctx, size, color);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createWeimarShuttleCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  // BoxGeometry face order: +X (East), -X (West), +Y (Top), -Y (Bottom), +Z (South), -Z (North)
  // Matches INITIAL_WEIMAR_ORIENTATION: east=charcoal, west=charcoal, top=ivory, bottom=ivory, south=crimson, north=crimson
  const ivoryTex = createWeimarFaceTexture('ivory', maxAnisotropy);
  const crimsonTex = createWeimarFaceTexture('crimson', maxAnisotropy);
  const charcoalTex = createWeimarFaceTexture('charcoal', maxAnisotropy);

  const ivoryMat = new THREE.MeshLambertMaterial({ map: ivoryTex, color: 0xffffff });
  const crimsonMat = new THREE.MeshLambertMaterial({ map: crimsonTex, color: 0xffffff });
  const charcoalMat = new THREE.MeshLambertMaterial({ map: charcoalTex, color: 0xffffff });

  const materials = [
    charcoalMat,
    charcoalMat,
    ivoryMat,
    ivoryMat,
    crimsonMat,
    crimsonMat,
  ];
  const geometry = new THREE.BoxGeometry(0.96, 0.96, 0.96);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials,
    textures: [ivoryTex, crimsonTex, charcoalTex],
  };
}

export function createHubWeimarTextileCubeMesh(maxAnisotropy: number): {
  mesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  textures: THREE.Texture[];
} {
  const ivoryTex = createWeimarFaceTexture('ivory', maxAnisotropy);
  const crimsonTex = createWeimarFaceTexture('crimson', maxAnisotropy);
  const charcoalTex = createWeimarFaceTexture('charcoal', maxAnisotropy);

  const ivoryMat = new THREE.MeshLambertMaterial({ map: ivoryTex, color: 0xffffff });
  const crimsonMat = new THREE.MeshLambertMaterial({ map: crimsonTex, color: 0xffffff });
  const charcoalMat = new THREE.MeshLambertMaterial({ map: charcoalTex, color: 0xffffff });

  const materials = [
    charcoalMat,
    charcoalMat,
    ivoryMat,
    ivoryMat,
    crimsonMat,
    crimsonMat,
  ];
  const geometry = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    materials,
    textures: [ivoryTex, crimsonTex, charcoalTex],
  };
}

export function createWeimarTileTexture(
  kind: WeimarThreadColor | 'linen' | 'spawn',
  woven: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (kind === 'linen' || kind === 'spawn') {
      ctx.fillStyle = kind === 'spawn' ? '#eae2d3' : '#dfd7c7';
      ctx.fillRect(0, 0, size, size);
      drawTextileGrain(ctx, size, '#d2c7b4', '#e8e1d3', 28);

      ctx.strokeStyle = 'rgba(30, 36, 48, 0.22)';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, size - 16, size - 16);

      if (kind === 'spawn') {
        // Brass shuttle dock frame and cobalt drafting crosshairs
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 14;
        ctx.strokeRect(36, 36, size - 72, size - 72);

        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(size / 2, 74);
        ctx.lineTo(size / 2, size - 74);
        ctx.moveTo(74, size / 2);
        ctx.lineTo(size - 74, size / 2);
        ctx.stroke();

        ctx.fillStyle = '#1e2430';
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (woven) {
      // Rich fully woven Bauhaus tapestry tile
      drawBauhausFaceMotif(ctx, size, kind);

      // Crisp stitched corner registration ticks indicating locked weave
      ctx.fillStyle = kind === 'ivory' ? '#dc2626' : '#f59e0b';
      const corner = 44;
      ctx.fillRect(24, 24, corner, corner);
      ctx.fillRect(size - 24 - corner, 24, corner, corner);
      ctx.fillRect(24, size - 24 - corner, corner, corner);
      ctx.fillRect(size - 24 - corner, size - 24 - corner, corner, corner);
    } else {
      // Unwoven blueprint loom target tile: exposed warp threads + color-coded Bauhaus frame
      const ruleHex =
        kind === 'ivory' ? '#f4efe6' : kind === 'crimson' ? '#dc2626' : '#1e2430';
      const innerBg = '#d5ccb9';
      ctx.fillStyle = innerBg;
      ctx.fillRect(0, 0, size, size);

      // Parallel bare warp threads running north-south
      ctx.strokeStyle = 'rgba(30, 36, 48, 0.22)';
      ctx.lineWidth = 5;
      for (let x = 32; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
        ctx.stroke();
      }

      // Dashed rule border in target color
      ctx.strokeStyle = ruleHex;
      ctx.lineWidth = 22;
      ctx.strokeRect(32, 32, size - 64, size - 64);

      // Subtle dark outline so Ivory frame stays sharp against pale linen
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 4;
      ctx.strokeRect(21, 21, size - 42, size - 42);
      ctx.strokeRect(43, 43, size - 86, size - 86);

      // Center rule swatch badge (square for ivory, cross-bar for crimson, disc for charcoal)
      ctx.fillStyle = ruleHex;
      if (kind === 'ivory') {
        ctx.fillRect(156, 156, 200, 200);
        ctx.strokeStyle = '#1e2430';
        ctx.lineWidth = 10;
        ctx.strokeRect(156, 156, 200, 200);
      } else if (kind === 'crimson') {
        ctx.fillRect(126, 206, 260, 100);
        ctx.fillRect(206, 126, 100, 260);
      } else {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, 104, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f4efe6';
        ctx.lineWidth = 8;
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDraftingCuttingMatTexture(
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, size, size);

    // Subtle architectural metric cutting grid
    ctx.strokeStyle = 'rgba(244, 239, 230, 0.14)';
    ctx.lineWidth = 2;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Outer technical border + corner marks
    ctx.strokeStyle = 'rgba(244, 239, 230, 0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, size - 36, size - 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
