import * as THREE from 'three';

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export function createTableTopTexture(theme = 'slate') {
  const w = 1024;
  const h = 2048;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Authentic ITTF anti-glare matte-satin competition surface
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (theme === 'forest') {
    grad.addColorStop(0, '#163b2d');
    grad.addColorStop(0.5, '#1b4736');
    grad.addColorStop(1, '#143629');
  } else {
    // Pro Arena Slate Navy-Charcoal
    grad.addColorStop(0, '#192431');
    grad.addColorStop(0.5, '#1f2c3c');
    grad.addColorStop(1, '#17212d');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle matte micro-grain
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (((i * 2654435761) >>> 24) & 7) - 3.5;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  // ITTF 2cm perimeter lines
  const lineX = 14;
  const lineZ = 15;
  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, 0, w, lineZ);
  ctx.fillRect(0, h - lineZ, w, lineZ);
  ctx.fillRect(0, 0, lineX, h);
  ctx.fillRect(w - lineX, 0, lineX, h);

  // 3mm center line
  ctx.fillStyle = 'rgba(243, 244, 246, 0.85)';
  ctx.fillRect(w / 2 - 2, 0, 4, h);

  // Restrained regulation corner mark
  ctx.save();
  ctx.fillStyle = 'rgba(243, 244, 246, 0.14)';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ITTF REGULATION', w * 0.23, h - 42);
  ctx.save();
  ctx.translate(w * 0.77, 44);
  ctx.rotate(Math.PI);
  ctx.fillText('ITTF REGULATION', 0, 0);
  ctx.restore();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createRubberTextures(colorHex = '#b91c1c') {
  const size = 256;
  const diffuseCanvas = createCanvas(size, size);
  const dCtx = diffuseCanvas.getContext('2d');

  dCtx.fillStyle = colorHex;
  dCtx.fillRect(0, 0, size, size);

  const bumpCanvas = createCanvas(size, size);
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const step = 6;
  for (let y = 0; y < size; y += step) {
    const offset = (y / step) % 2 === 0 ? 0 : step / 2;
    for (let x = 0; x < size; x += step) {
      dCtx.fillStyle = 'rgba(0,0,0,0.06)';
      dCtx.beginPath();
      dCtx.arc(x + offset, y, 1.4, 0, Math.PI * 2);
      dCtx.fill();

      bCtx.fillStyle = '#c8c8c8';
      bCtx.beginPath();
      bCtx.arc(x + offset, y, 1.6, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  dCtx.fillStyle = 'rgba(255,255,255,0.22)';
  dCtx.font = 'bold 12px Arial, sans-serif';
  dCtx.textAlign = 'center';
  dCtx.fillText('ITTF APPROVED', size / 2, size - 22);

  const map = new THREE.CanvasTexture(diffuseCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

export function createWoodGrainTexture() {
  const canvas = createCanvas(256, 256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c79b6d';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 2) {
    const shade = Math.sin(x * 0.25) * 14 + Math.cos(x * 0.08) * 10;
    ctx.fillStyle = `rgb(${Math.round(196 + shade)}, ${Math.round(148 + shade * 0.8)}, ${Math.round(102 + shade * 0.6)})`;
    ctx.fillRect(x, 0, 2, 256);
  }

  ctx.fillStyle = 'rgba(24, 24, 27, 0.72)';
  ctx.fillRect(88, 0, 14, 256);
  ctx.fillRect(154, 0, 14, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNetTexture() {
  const w = 512;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(20, 22, 26, 0.88)';
  ctx.lineWidth = 2;
  const spacing = 8;
  for (let x = 0; x <= w; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 14; y <= h; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, 0, w, 15);
  ctx.fillStyle = 'rgba(17, 24, 39, 0.14)';
  ctx.fillRect(0, 13, w, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export function createBallTexture(color = '#f5f3ec') {
  const w = 256;
  const h = 128;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(160, 155, 145, 0.30)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(w * 0.25, h * 0.5);
  ctx.strokeStyle = '#78350f';
  ctx.fillStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★★★', 0, -2);
  ctx.font = 'bold 8px Arial, sans-serif';
  ctx.fillText('40+', 0, 8);
  ctx.restore();

  ctx.save();
  ctx.translate(w * 0.75, h * 0.5);
  ctx.fillStyle = '#27272a';
  ctx.font = 'bold 9px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PRO ABS', 0, 3);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCourtFloorTexture() {
  const w = 1024;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Neutral dark indoor arena perimeter
  ctx.fillStyle = '#111316';
  ctx.fillRect(0, 0, w, h);

  // Muted competition Taraflex clay-burgundy playing court
  const padX = 160;
  const padY = 95;
  const courtGrad = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, 440);
  courtGrad.addColorStop(0, '#5a2429');
  courtGrad.addColorStop(0.65, '#4b1d22');
  courtGrad.addColorStop(1, '#3b1519');
  ctx.fillStyle = courtGrad;
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (((i * 1103515245 + 12345) >>> 24) & 7) - 3.5;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  ctx.strokeStyle = 'rgba(243, 244, 246, 0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX + 10, padY + 10, w - (padX + 10) * 2, h - (padY + 10) * 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBarrierBannerTexture(title = 'PING PONG PRO', accent = '#c5a059') {
  const w = 1024;
  const h = 192;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 4);
  ctx.fillRect(0, h - 4, w, 4);

  ctx.fillStyle = '#f3f4f6';
  ctx.font = 'bold 48px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, h / 2 - 12);

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 18px Arial, sans-serif';
  ctx.fillText('CHAMPIONSHIP TABLE TENNIS SERIES', w / 2, h / 2 + 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createJerseyTexture(baseHex = '#e5e7eb', trimHex = '#374151', numberLabel = '01') {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Breathable athletic micro-mesh knit weave
  ctx.fillStyle = 'rgba(0, 0, 0, 0.04)';
  for (let y = 0; y < h; y += 4) {
    for (let x = y % 8 === 0 ? 0 : 2; x < w; x += 4) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle vertical side ventilation panels (u=0.25 and u=0.75) + micro-perforated flank gradient
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(w * 0.22, 26, w * 0.06, h - 40);
  ctx.fillRect(w * 0.72, 26, w * 0.06, h - 40);
  ctx.globalAlpha = 1.0;

  // Natural athletic torso shading (chest contour & lower waist shadow)
  const chestShade = ctx.createLinearGradient(0, 0, 0, h);
  chestShade.addColorStop(0, 'rgba(255,255,255,0.06)');
  chestShade.addColorStop(0.45, 'rgba(0,0,0,0)');
  chestShade.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = chestShade;
  ctx.fillRect(0, 0, w, h);

  // Tailored crew collar trim & bottom hem piping (also reused for sleeve cuffs at v ~ 0)
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, w, 26);
  ctx.fillRect(0, h - 18, w, 18);

  // Clean athletic raglan / chest shoulder piping stripe
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(w * 0.14, 26, w * 0.014, h * 0.18);
  ctx.fillRect(w * 0.846, 26, w * 0.014, h * 0.18);
  ctx.globalAlpha = 1.0;

  // Subtle V-collar notch at front center (u = 0 / u = 1)
  ctx.fillStyle = trimHex;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(14, 26);
  ctx.lineTo(0, 56);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 26);
  ctx.lineTo(w - 14, 26);
  ctx.lineTo(w, 56);
  ctx.closePath();
  ctx.fill();

  // Left chest embroidered federation emblem (front left chest ~ u=0.09)
  ctx.save();
  ctx.translate(w * 0.09, h * 0.29);
  ctx.fillStyle = trimHex;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c5a059';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Back player number (centered at u = 0.5)
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.86;
  ctx.font = 'bold 92px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numberLabel, w * 0.5, h * 0.42);
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSkinTexture(skinHex = '#d9a17c') {
  const size = 256;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle natural subsurface blood-warmth & micro-grain
  const warmMid = ctx.createLinearGradient(0, 0, 0, size);
  warmMid.addColorStop(0, 'rgba(180, 95, 72, 0.07)');
  warmMid.addColorStop(0.5, 'rgba(255, 220, 195, 0.04)');
  warmMid.addColorStop(1, 'rgba(85, 45, 32, 0.09)');
  ctx.fillStyle = warmMid;
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (((i * 1103515245 + 12345) >>> 24) & 7) - 3.5;
    data[i] = Math.max(0, Math.min(255, data[i] + n * 0.6));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n * 0.5));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n * 0.4));
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFabricBumpTexture() {
  const size = 256;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    for (let x = 0; x < size; x += 3) {
      ctx.fillStyle = (x + y) % 6 === 0 ? '#989898' : '#6c6c6c';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createFaceTexture(skinHex = '#d9a17c', hairHex = '#1c1917', eyeHex = '#2c221e') {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Base warm human skin tone with subtle pore micro-variation
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, w, h);

  // Soft ambient facial contour gradient (center of face on SphereGeometry -Z is u = 0.75 => x = 384)
  const cx = w * 0.75;
  const cy = h * 0.52;

  // Soft facial warm undertones (forehead, cheekbones, nose bridge, jaw transition)
  const foreGrad = ctx.createRadialGradient(cx, cy - 52, 8, cx, cy - 52, 56);
  foreGrad.addColorStop(0, 'rgba(255, 224, 198, 0.14)');
  foreGrad.addColorStop(1, 'rgba(255, 224, 198, 0)');
  ctx.fillStyle = foreGrad;
  ctx.fillRect(0, 0, w, h);

  // Crown & nape scalp hairline transition (so hair cap edge looks organic)
  const scalpGrad = ctx.createLinearGradient(0, 0, 0, h * 0.34);
  scalpGrad.addColorStop(0, hairHex);
  scalpGrad.addColorStop(0.58, 'rgba(28, 22, 18, 0.32)');
  scalpGrad.addColorStop(1, 'rgba(28, 22, 18, 0)');
  ctx.fillStyle = scalpGrad;
  ctx.fillRect(0, 0, w, h * 0.34);

  // Subtle cheekbone warmth & under-chin neck shadow
  const cheekGrad = ctx.createRadialGradient(cx - 32, cy + 16, 4, cx - 32, cy + 16, 34);
  cheekGrad.addColorStop(0, 'rgba(176, 80, 66, 0.15)');
  cheekGrad.addColorStop(1, 'rgba(176, 80, 66, 0)');
  ctx.fillStyle = cheekGrad;
  ctx.fillRect(0, 0, w, h);

  const cheekGradR = ctx.createRadialGradient(cx + 32, cy + 16, 4, cx + 32, cy + 16, 34);
  cheekGradR.addColorStop(0, 'rgba(176, 80, 66, 0.15)');
  cheekGradR.addColorStop(1, 'rgba(176, 80, 66, 0)');
  ctx.fillStyle = cheekGradR;
  ctx.fillRect(0, 0, w, h);

  // Soft nose bridge highlight + subtle side planes
  const noseShade = ctx.createLinearGradient(cx - 12, cy - 6, cx + 12, cy - 6);
  noseShade.addColorStop(0, 'rgba(70, 42, 30, 0.10)');
  noseShade.addColorStop(0.5, 'rgba(255, 232, 212, 0.18)');
  noseShade.addColorStop(1, 'rgba(70, 42, 30, 0.10)');
  ctx.fillStyle = noseShade;
  ctx.fillRect(cx - 12, cy - 8, 24, 30);

  // Eye sockets, feathered brows, realistic sclera & multi-layered irises
  for (const dir of [-1, 1]) {
    const ex = cx + dir * 23.5;
    const ey = cy - 6;
    const socket = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
    socket.addColorStop(0, 'rgba(58, 34, 24, 0.22)');
    socket.addColorStop(0.65, 'rgba(58, 34, 24, 0.08)');
    socket.addColorStop(1, 'rgba(58, 34, 24, 0)');
    ctx.fillStyle = socket;
    ctx.fillRect(ex - 24, ey - 24, 48, 48);

    // Feathered natural eyebrow (multiple tapered hair strokes)
    ctx.strokeStyle = hairHex;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 13, ey - 15);
    ctx.quadraticCurveTo(ex + dir * 1, ey - 20.5, ex + dir * 14, ey - 14.5);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(ex - dir * 11, ey - 17);
    ctx.quadraticCurveTo(ex + dir * 2, ey - 22, ex + dir * 12, ey - 16.5);
    ctx.stroke();
    ctx.globalAlpha = 1.0;

    // Upper eyelid crease
    ctx.strokeStyle = 'rgba(68, 38, 28, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ex - 10, ey - 5);
    ctx.quadraticCurveTo(ex, ey - 10.5, ex + 10, ey - 5);
    ctx.stroke();

    // Sclera (warm natural off-white with upper-lid ambient shadow)
    ctx.fillStyle = '#e7e2db';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 9.2, 4.7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Limbal outer ring + rich iris + pupil + glint
    ctx.fillStyle = '#181412';
    ctx.beginPath();
    ctx.arc(ex, ey + 0.2, 4.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = eyeHex;
    ctx.beginPath();
    ctx.arc(ex, ey + 0.2, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, ey + 0.2, 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.arc(ex + 1.3, ey - 1.2, 1.0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp upper & subtle lower lash lines
    ctx.strokeStyle = 'rgba(24, 16, 14, 0.88)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ex - 9.4, ey - 0.6);
    ctx.quadraticCurveTo(ex, ey - 5.6, ex + 9.4, ey - 0.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(72, 46, 36, 0.35)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(ex - 8, ey + 1.5);
    ctx.quadraticCurveTo(ex, ey + 4.8, ex + 8, ey + 1.5);
    ctx.stroke();
  }

  // Subtle nose tip shadow & nostrils
  ctx.fillStyle = 'rgba(70, 38, 26, 0.16)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 21, 7.2, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(46, 24, 18, 0.36)';
  ctx.beginPath();
  ctx.arc(cx - 4.2, cy + 21.2, 1.7, 0, Math.PI * 2);
  ctx.arc(cx + 4.2, cy + 21.2, 1.7, 0, Math.PI * 2);
  ctx.fill();

  // Natural upper/lower lips & focused neutral mouth line
  ctx.fillStyle = 'rgba(138, 66, 58, 0.68)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 40.5, 13, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(168, 88, 78, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 44, 12.5, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(84, 38, 34, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy + 42);
  ctx.quadraticCurveTo(cx, cy + 43.2, cx + 13, cy + 42);
  ctx.stroke();

  // Subtle lower jaw / chin contour shadow
  const jawGrad = ctx.createLinearGradient(0, cy + 56, 0, h);
  jawGrad.addColorStop(0, 'rgba(30, 20, 15, 0)');
  jawGrad.addColorStop(0.5, 'rgba(30, 20, 15, 0.10)');
  jawGrad.addColorStop(1, 'rgba(30, 20, 15, 0.24)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, cy + 56, w, h - (cy + 56));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createHairTexture(hairHex = '#1c1917') {
  const size = 256;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const delta = Math.sin(x * 0.45) * 0.08 + Math.cos(x * 0.17) * 0.06;
    ctx.fillStyle = delta > 0 ? `rgba(255,255,255,${delta.toFixed(3)})` : `rgba(0,0,0,${(-delta).toFixed(3)})`;
    ctx.fillRect(x, 0, 1.5, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCourtRoughnessTexture() {
  const w = 512;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Outer arena border slightly smoother (darker = glossier in Three.js roughnessMap), court surface matte-satin
  ctx.fillStyle = '#5c5c5c';
  ctx.fillRect(0, 0, w, h);

  const padX = 80;
  const padY = 48;
  ctx.fillStyle = '#8e8e8e';
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  // Fine anti-slip court speckle
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (((i * 1664525 + 1013904223) >>> 24) & 15) - 7;
    const v = Math.max(0, Math.min(255, data[i] + n));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function createShortsTexture(baseHex = '#17191e', trimHex = '#c5a059') {
  const w = 256;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Elastic waistband & subtle side piping
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(0, 0, w, 22);
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.75;
  ctx.fillRect(w * 0.24, 22, 6, h - 22);
  ctx.fillRect(w * 0.74, 22, 6, h - 22);
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCourtShoeTexture(upperHex = '#e5e7eb', trimHex = '#1f2937') {
  const w = 256;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Top-to-bottom UV (v=1 is collar/tongue, v=0 is gum outsole bottom)
  ctx.fillStyle = upperHex;
  ctx.fillRect(0, 0, w, h);

  // Breathable mesh knit texture on upper
  ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
  for (let y = 18; y < h * 0.72; y += 4) {
    for (let x = y % 8 === 0 ? 0 : 2; x < w; x += 4) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Padded ankle collar & quarter panel trim
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, w, 26);

  // Heel stabilizer cup & side stripe
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(w * 0.36, h * 0.42, w * 0.28, h * 0.32);
  ctx.globalAlpha = 1.0;

  // Cushion midsole (off-white EVA foam band)
  ctx.fillStyle = '#e7e5e4';
  ctx.fillRect(0, h * 0.74, w, h * 0.16);

  // Non-marking court gum rubber outsole bottom
  ctx.fillStyle = '#a16236';
  ctx.fillRect(0, h * 0.90, w, h * 0.10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
