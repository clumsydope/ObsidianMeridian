import * as THREE from 'three';

function createSeededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createBasaltGridTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const cellsPerRepeat = 5; // 50x50 world uses repeat(10, 10) -> 1024px per 5x5 sector
  const cellPx = size / cellsPerRepeat;
  const rand = createSeededNoise(7391);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && rCtx) {
    // Base twilight basalt slab tone
    cCtx.fillStyle = '#1b222e';
    cCtx.fillRect(0, 0, size, size);

    rCtx.fillStyle = '#cfcfcf';
    rCtx.fillRect(0, 0, size, size);

    // Subtle per-tile tonal variation so each 1x1 step feels like carved basalt
    for (let row = 0; row < cellsPerRepeat; row++) {
      for (let col = 0; col < cellsPerRepeat; col++) {
        const x = col * cellPx;
        const y = row * cellPx;
        const delta = Math.floor((rand() - 0.5) * 14);
        const r = 27 + delta;
        const g = 34 + delta;
        const b = 46 + Math.floor(delta * 1.15);
        cCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        cCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);

        const roughVal = 192 + Math.floor((rand() - 0.5) * 28);
        rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
      }
    }

    // Fine mineral speckle across the basalt surface
    for (let i = 0; i < 4800; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const radius = 0.8 + rand() * 1.8;
      const bright = rand() > 0.5;
      cCtx.fillStyle = bright ? 'rgba(148, 163, 184, 0.045)' : 'rgba(9, 12, 18, 0.14)';
      cCtx.fillRect(px, py, radius, radius);
    }

    // Faint blended environment grid seams (recessed shadow + soft twilight lip)
    for (let i = 0; i <= cellsPerRepeat; i++) {
      const pos = Math.round(i * cellPx);

      cCtx.fillStyle = 'rgba(8, 11, 18, 0.42)';
      cCtx.fillRect(pos - 1, 0, 2, size);
      cCtx.fillRect(0, pos - 1, size, 2);

      cCtx.fillStyle = 'rgba(148, 163, 184, 0.055)';
      cCtx.fillRect(pos + 1, 0, 1, size);
      cCtx.fillRect(0, pos + 1, size, 1);

      rCtx.fillStyle = '#f2f2f2';
      rCtx.fillRect(pos - 1, 0, 2, size);
      rCtx.fillRect(0, pos - 1, size, 2);
    }

    // Subtle amber surveyor crosshair ticks at every 5x5 sector corner
    cCtx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
    cCtx.lineWidth = 2;
    const tick = 10;
    const corners = [
      [0, 0],
      [size, 0],
      [0, size],
      [size, size],
    ];
    for (const [cx, cy] of corners) {
      cCtx.beginPath();
      cCtx.moveTo(cx - tick, cy);
      cCtx.lineTo(cx + tick, cy);
      cCtx.moveTo(cx, cy - tick);
      cCtx.lineTo(cx, cy + tick);
      cCtx.stroke();
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(10, 10);
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(10, 10);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, roughnessMap };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, 'rgba(3, 5, 10, 0.72)');
    grad.addColorStop(0.55, 'rgba(5, 8, 15, 0.34)');
    grad.addColorStop(1, 'rgba(5, 8, 15, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRunePadTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const half = size / 2;
    ctx.fillStyle = '#141a24';
    ctx.fillRect(0, 0, size, size);

    // Outer recessed ring
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(half, half, 198, 0, Math.PI * 2);
    ctx.stroke();

    // Inner dashed meridian ring
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(half, half, 154, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 cardinal notches
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = accentHex;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate((i * Math.PI) / 2);
      ctx.fillRect(-5, -218, 10, 28);
      ctx.restore();
    }

    // Center diamond glyph
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(half, half - 54);
    ctx.lineTo(half + 54, half);
    ctx.lineTo(half, half + 54);
    ctx.lineTo(half - 54, half);
    ctx.closePath();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createGrassGridTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const cellsPerRepeat = 5;
  const cellPx = size / cellsPerRepeat;
  const rand = createSeededNoise(41092);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && rCtx) {
    // Rich sunlit meadow turf base
    cCtx.fillStyle = '#3ea33a';
    cCtx.fillRect(0, 0, size, size);

    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);

    // Subtle checkerboard sunlit grass mowing variation
    for (let row = 0; row < cellsPerRepeat; row++) {
      for (let col = 0; col < cellsPerRepeat; col++) {
        const x = col * cellPx;
        const y = row * cellPx;
        const checker = (row + col) % 2 === 0 ? 7 : -6;
        const jitter = Math.floor((rand() - 0.5) * 10);
        const r = 64 + checker + jitter;
        const g = 166 + checker + jitter;
        const b = 58 + Math.floor((checker + jitter) * 0.6);
        cCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        cCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);

        const roughVal = 212 + Math.floor((rand() - 0.5) * 20);
        rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
      }
    }

    // Fine grass blade flecks & tiny sunny clover specks
    for (let i = 0; i < 6500; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const bladeW = 1.4 + rand() * 1.8;
      const bladeH = 2.5 + rand() * 4.5;
      const roll = rand();
      if (roll < 0.45) {
        cCtx.fillStyle = 'rgba(134, 239, 172, 0.14)';
      } else if (roll < 0.96) {
        cCtx.fillStyle = 'rgba(20, 83, 45, 0.15)';
      } else {
        cCtx.fillStyle = 'rgba(254, 240, 138, 0.42)';
      }
      cCtx.fillRect(px, py, bladeW, bladeH);
    }

    // Soft blended grid guide seams
    for (let i = 0; i <= cellsPerRepeat; i++) {
      const pos = Math.round(i * cellPx);
      cCtx.fillStyle = 'rgba(21, 94, 38, 0.22)';
      cCtx.fillRect(pos - 1, 0, 2, size);
      cCtx.fillRect(0, pos - 1, size, 2);

      cCtx.fillStyle = 'rgba(187, 247, 208, 0.14)';
      cCtx.fillRect(pos + 1, 0, 1, size);
      cCtx.fillRect(0, pos + 1, size, 1);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(10, 10);
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(10, 10);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, roughnessMap };
}

export function createBauhausBlueprintTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const cellsPerRepeat = 5; // 75x75 world uses repeat(15, 15) -> 1024px per 5x5 architectural module
  const cellPx = size / cellsPerRepeat;
  const rand = createSeededNoise(19261204); // Dessau opening Dec 4, 1926

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (cCtx && rCtx) {
    // Classic Prussian architectural cyanotype blueprint paper
    cCtx.fillStyle = '#153b78';
    cCtx.fillRect(0, 0, size, size);

    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);

    // Subtle per-cell architectural module toning
    for (let row = 0; row < cellsPerRepeat; row++) {
      for (let col = 0; col < cellsPerRepeat; col++) {
        const x = col * cellPx;
        const y = row * cellPx;
        const delta = (row + col) % 2 === 0 ? 4 : -4;
        const jitter = Math.floor((rand() - 0.5) * 6);
        const r = 21 + delta + jitter;
        const g = 59 + delta + jitter;
        const b = 120 + delta + jitter;
        cCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        cCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);

        const roughVal = 218 + Math.floor((rand() - 0.5) * 14);
        rCtx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        rCtx.fillRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
      }
    }

    // Fine cotton blueprint paper tooth & subtle ink speckles
    for (let i = 0; i < 3800; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const sz = 1 + rand() * 1.4;
      cCtx.fillStyle =
        rand() > 0.5 ? 'rgba(248, 250, 252, 0.04)' : 'rgba(10, 25, 58, 0.09)';
      cCtx.fillRect(px, py, sz, sz);
    }

    // Sub-unit millimeter drafting ticks inside every 5x5 cell
    cCtx.fillStyle = 'rgba(224, 242, 254, 0.14)';
    const subDivs = 25;
    const subPx = size / subDivs;
    for (let i = 1; i < subDivs; i++) {
      if (i % 5 === 0) continue;
      const pos = Math.round(i * subPx);
      cCtx.fillRect(pos, 0, 1, size);
      cCtx.fillRect(0, pos, size, 1);
    }

    // Crisp 1x1 cell drafting ink lines
    for (let i = 0; i <= cellsPerRepeat; i++) {
      const pos = Math.round(i * cellPx);
      const isMajor = i === 0 || i === cellsPerRepeat;

      cCtx.fillStyle = isMajor
        ? 'rgba(248, 250, 252, 0.65)'
        : 'rgba(226, 232, 240, 0.34)';
      const lineW = isMajor ? 3 : 2;
      cCtx.fillRect(pos - Math.floor(lineW / 2), 0, lineW, size);
      cCtx.fillRect(0, pos - Math.floor(lineW / 2), size, lineW);

      rCtx.fillStyle = '#c4c4c4';
      rCtx.fillRect(pos - 1, 0, 2, size);
      rCtx.fillRect(0, pos - 1, size, 2);
    }

    // Subtle geometric drafting compass arcs inside each 5x5 module
    cCtx.strokeStyle = 'rgba(248, 250, 252, 0.16)';
    cCtx.lineWidth = 2;
    cCtx.setLineDash([8, 8]);
    cCtx.beginPath();
    cCtx.arc(size / 2, size / 2, cellPx * 1.5, 0, Math.PI * 2);
    cCtx.stroke();
    cCtx.setLineDash([]);

    // Bauhaus Yellow & Red registration crosshairs at 5x5 module corners
    cCtx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    cCtx.lineWidth = 2.5;
    const tick = 14;
    for (const [cx, cy] of [
      [0, 0],
      [size, 0],
      [0, size],
      [size, size],
    ]) {
      cCtx.beginPath();
      cCtx.moveTo(cx - tick, cy);
      cCtx.lineTo(cx + tick, cy);
      cCtx.moveTo(cx, cy - tick);
      cCtx.lineTo(cx, cy + tick);
      cCtx.stroke();
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(15, 15);
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(15, 15);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, roughnessMap };
}
