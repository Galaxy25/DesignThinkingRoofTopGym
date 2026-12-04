import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeCanvasTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

// Lightweight zero-network 16x16 fallback texture for pruned legacy slots
function makeSolidFallback(hexColor, repeatX = 1, repeatY = 1, isColor = true) {
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d');
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 16, 16);
  return finalizeCanvasTexture(c, repeatX, repeatY, isColor);
}

// Deterministic fast PRNG for crisp procedural water caustics & barbell knurling
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadPBRTexture(loader, url, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = loader.load(
    url,
    undefined,
    undefined,
    (err) => {
      console.warn(`[textures] Failed to load ${url}:`, err);
    }
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function loadPBRSet(loader, prefix, repeatX, repeatY) {
  const base = `./assets/textures/${prefix}`;
  const map = loadPBRTexture(loader, `${base}_diff.jpg`, repeatX, repeatY, true);
  const normal = loadPBRTexture(loader, `${base}_nor.jpg`, repeatX, repeatY, false);
  const roughness = loadPBRTexture(loader, `${base}_rough.jpg`, repeatX, repeatY, false);
  // Reuse pixel-aligned grayscale roughness map for backward-compatible bumpMap slots
  const bump = roughness;
  return { map, bump, normal, roughness };
}

export function createProceduralTextures() {
  const loader = new THREE.TextureLoader();
  const rand = mulberry32(4301);

  // Compressed CC0 512x512 scanned PBR texture sets actively used across architecture, equipment & deck
  const concrete = loadPBRSet(loader, 'concrete', 0.12, 0.12);
  const bareRoof = loadPBRSet(loader, 'bare_roof', 0.08, 0.08);
  const rubber = loadPBRSet(loader, 'rubber', 2, 2);
  const metal = loadPBRSet(loader, 'metal', 0.25, 0.25);

  // Lightweight zero-HTTP-request backward-compatible fallbacks for slots upgraded to clean custom canvas materials
  const flatNormal = makeSolidFallback('#8080ff', 1, 1, false);
  const flatRough = makeSolidFallback('#d8d8d8', 1, 1, false);
  const turfFallbackMap = makeSolidFallback('#456b46', 0.14, 0.14, true);
  const terracottaFallbackMap = makeSolidFallback('#a37564', 0.1, 0.1, true);
  const deckFallbackMap = makeSolidFallback('#d8cec0', 16, 28, true);

  // Procedural Pool Water Ripples & Caustics (animated by campusContext.js)
  const waterAlbedo = makeCanvas(512, 512);
  const waterBumpCanvas = makeCanvas(512, 512);
  {
    const ctx = waterAlbedo.getContext('2d');
    const bctx = waterBumpCanvas.getContext('2d');
    ctx.fillStyle = '#2596b8';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 240; i++) {
      const cx = rand() * 512;
      const cy = rand() * 512;
      const rad = 14 + rand() * 34;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      grad.addColorStop(0, 'rgba(130, 232, 250, 0.28)');
      grad.addColorStop(0.6, 'rgba(60, 180, 215, 0.12)');
      grad.addColorStop(1, 'rgba(30, 140, 175, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();

      const bgrad = bctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      bgrad.addColorStop(0, 'rgba(230,230,230,0.45)');
      bgrad.addColorStop(0.5, 'rgba(80,80,80,0.35)');
      bgrad.addColorStop(1, 'rgba(128,128,128,0)');
      bctx.fillStyle = bgrad;
      bctx.beginPath();
      bctx.arc(cx, cy, rad, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  // Procedural Olympic Barbell Diamond Knurling Bump
  const knurlBumpCanvas = makeCanvas(128, 128);
  {
    const bctx = knurlBumpCanvas.getContext('2d');
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, 128, 128);
    bctx.strokeStyle = '#d8d8d8';
    bctx.lineWidth = 1.5;
    for (let i = -128; i < 256; i += 6) {
      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i + 128, 128);
      bctx.stroke();
      bctx.beginPath();
      bctx.moveTo(i + 128, 0);
      bctx.lineTo(i, 128);
      bctx.stroke();
    }
  }

  return {
    // 100% backward-compatible keys
    turfMap: turfFallbackMap,
    turfBump: flatRough,
    concreteMap: concrete.map,
    concreteBump: concrete.bump,
    terracottaMap: terracottaFallbackMap,
    terracottaBump: flatRough,
    bareRoofMap: bareRoof.map,
    bareRoofBump: bareRoof.bump,
    deckMap: deckFallbackMap,
    deckBump: concrete.bump,
    waterMap: finalizeCanvasTexture(waterAlbedo, 4, 2, true),
    waterBump: finalizeCanvasTexture(waterBumpCanvas, 5, 3, false),
    rubberBump: rubber.bump,
    knurlBump: finalizeCanvasTexture(knurlBumpCanvas, 6, 1, false),

    // Photorealistic PBR Normal & Roughness maps (compressed Poly Haven CC0 scans + clean fallbacks)
    turfNormal: flatNormal,
    turfRoughness: flatRough,
    concreteNormal: concrete.normal,
    concreteRoughness: concrete.roughness,
    terracottaNormal: flatNormal,
    terracottaRoughness: flatRough,
    bareRoofNormal: bareRoof.normal,
    bareRoofRoughness: bareRoof.roughness,
    deckNormal: concrete.normal,
    deckRoughness: concrete.roughness,
    rubberMap: rubber.map,
    rubberNormal: rubber.normal,
    rubberRoughness: rubber.roughness,
    metalMap: metal.map,
    metalBump: metal.bump,
    metalNormal: metal.normal,
    metalRoughness: metal.roughness
  };
}
