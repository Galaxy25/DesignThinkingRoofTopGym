import * as THREE from 'three';
import {
  BENCH_CENTERS,
  BENCH_Z,
  PLATE_SETS,
  MAT_RACK,
  PLYO_STACK,
  PLATE_TREE,
  PUSH_SLED
} from './layout.js';
import { DOWNLOADED_MODELS, loadNormalizedGLB } from './assetLoader.js';

// Exact rooftop perimeter wall interpolation helpers (from ROOFTOP_POLY edges 0 & 1)
function northWallZ(x) {
  return -48.3 + ((x - 70.4) / (112.1 - 70.4)) * 0.9;
}

function eastWallX(z) {
  return 112.1 + ((z + 47.4) / (19.9 + 47.4)) * (111.0 - 112.1);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toColorTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function toDataTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// Procedural Equipment Textures (Canvas2D)
// ---------------------------------------------------------------------------

function createRigBannerTexture() {
  const c = makeCanvas(1024, 160);
  const ctx = c.getContext('2d');

  // Cal Poly forest green brushed steel background
  const grad = ctx.createLinearGradient(0, 0, 1024, 160);
  grad.addColorStop(0, '#103728');
  grad.addColorStop(0.5, '#154734');
  grad.addColorStop(1, '#0e3023');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 160);

  // Subtle horizontal brushed grain
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 160; y += 3) {
    ctx.fillRect(0, y, 1024, 1);
  }

  // Metallic Cal Poly gold double border
  ctx.strokeStyle = '#c89626';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 1004, 140);
  ctx.strokeStyle = 'rgba(243, 188, 116, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 984, 120);

  // Corner bolt accents
  ctx.fillStyle = '#c89626';
  [
    [36, 36],
    [988, 36],
    [36, 124],
    [988, 124]
  ].forEach(([bx, by]) => {
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
  });

  // Main lettering
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5f0e6';
  ctx.font = '800 54px "Segoe UI", system-ui, -apple-system, sans-serif';
  ctx.fillText('CAL POLY REC CENTER', 512, 66);

  ctx.fillStyle = '#e5b340';
  ctx.font = '700 24px "Segoe UI", system-ui, -apple-system, sans-serif';
  ctx.fillText('ROOFTOP PERFORMANCE  •  SAN LUIS OBISPO', 512, 115);

  return toColorTexture(c);
}

function createPlateSignTexture(weight, accent) {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');

  // Matte architectural aluminum sign plate
  ctx.fillStyle = '#1d2226';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle inner frame
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 488, 232);

  // Bold IWF accent color stripe along left & top
  ctx.fillStyle = accent;
  ctx.fillRect(12, 12, 26, 232);
  ctx.fillRect(12, 12, 488, 14);

  // Main weight readout
  ctx.fillStyle = '#f4f7fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 108px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${weight} lb`, 270, 126);

  // Subtitle metric conversion
  const kg = (weight * 0.453592).toFixed(1);
  ctx.fillStyle = '#9aa7b4';
  ctx.font = '600 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`OLYMPIC BUMPER  •  ${kg} KG`, 270, 204);

  return toColorTexture(c);
}

function createPlyoSideTexture(inches, baseColor) {
  const c = makeCanvas(512, 320);
  const ctx = c.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 320);

  // Subtle vinyl sheen gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // Dark corner vinyl reinforcement patches
  ctx.fillStyle = 'rgba(18, 20, 24, 0.35)';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 304, 512, 16);

  // Stitched seam border
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 7]);
  ctx.strokeRect(20, 24, 472, 272);
  ctx.setLineDash([]);

  // Crisp height badge graphic
  ctx.fillStyle = 'rgba(15, 18, 22, 0.24)';
  ctx.beginPath();
  ctx.roundRect(148, 66, 216, 178, 18);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 116px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${inches}″`, 256, 146);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SOFT PLYO', 256, 216);

  return toColorTexture(c);
}

function createPlyoTopTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#202429';
  ctx.fillRect(0, 0, 512, 512);

  // Anti-slip textured vinyl grid dots
  ctx.fillStyle = '#2c3138';
  for (let y = 12; y < 500; y += 16) {
    for (let x = 12; x < 500; x += 16) {
      ctx.fillRect(x, y, 6, 6);
    }
  }

  // Subtle white landing target lines
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, 440, 440);

  ctx.beginPath();
  ctx.moveTo(226, 256);
  ctx.lineTo(286, 256);
  ctx.moveTo(256, 226);
  ctx.lineTo(256, 286);
  ctx.stroke();

  return toColorTexture(c);
}

function createBenchVinylTexture() {
  const c = makeCanvas(256, 512);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1f2328';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle non-slip center grip panel
  ctx.fillStyle = '#252a30';
  ctx.fillRect(36, 26, 184, 460);

  // Fine vinyl pebble grain
  for (let i = 0; i < 6000; i++) {
    const x = (i * 73) % 256;
    const y = (i * 197 + Math.floor(i / 256) * 13) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Perimeter double stitched seam
  ctx.strokeStyle = 'rgba(210, 218, 226, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(20, 18, 216, 476);
  ctx.strokeRect(28, 24, 200, 464);
  ctx.setLineDash([]);

  return toColorTexture(c);
}

function createBirchWoodTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4ae7a';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    const shade = Math.sin(y * 0.16) * 10 + Math.cos(y * 0.43) * 6;
    ctx.fillStyle = `rgb(${Math.round(210 + shade)},${Math.round(170 + shade * 0.8)},${Math.round(118 + shade * 0.6)})`;
    ctx.fillRect(0, y, 256, 3);
  }
  return toColorTexture(c, 2, 1);
}

function createMedBallTexture(baseHex, accentHex, label, isLeather = true) {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  if (isLeather) {
    // Stitched wall-ball panel seams
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    for (let x = 64; x < 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Colored equator stripe
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 108, 512, 40);
  } else {
    // Tire-tread slam ball ridges
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 5;
    for (let x = -256; x < 768; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 128, 256);
      ctx.stroke();
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 118, 512, 20);
  }

  // Weight badge circles on two opposite sides so label is always visible
  [128, 384].forEach((cx) => {
    ctx.fillStyle = '#15181c';
    ctx.beginPath();
    ctx.arc(cx, 128, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#f3f6f9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(label, cx, 124);
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#b9c4cf';
    ctx.fillText('LB', cx, 150);
  });

  return toColorTexture(c);
}

function createRibbedMatBump() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = '#c8c8c8';
    ctx.fillRect(0, y, 256, 4);
    ctx.fillStyle = '#484848';
    ctx.fillRect(0, y + 4, 256, 2);
  }
  return toDataTexture(c, 4, 8);
}

function createMatSpiralTexture(baseHex, darkHex) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric rolled foam layers
  ctx.strokeStyle = darkHex;
  ctx.lineWidth = 5;
  for (let r = 36; r <= 122; r += 16) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Dark hollow center core
  ctx.fillStyle = '#0d0f11';
  ctx.beginPath();
  ctx.arc(128, 128, 34, 0, Math.PI * 2);
  ctx.fill();

  return toColorTexture(c);
}

function createHydrationPanelTexture() {
  const c = makeCanvas(256, 384);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1b2025';
  ctx.fillRect(0, 0, 256, 384);

  // Cal Poly green top header band
  ctx.fillStyle = '#154734';
  ctx.fillRect(14, 16, 228, 72);
  ctx.fillStyle = '#f2f5f7';
  ctx.textAlign = 'center';
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('HYDRATION STATION', 128, 48);
  ctx.fillStyle = '#e5b340';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('FILTERED COLD WATER', 128, 72);

  // LED bottle counter screen
  ctx.fillStyle = '#0a1410';
  ctx.fillRect(36, 106, 184, 54);
  ctx.strokeStyle = '#38464e';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 106, 184, 54);

  ctx.fillStyle = '#34d399';
  ctx.font = '700 24px monospace';
  ctx.fillText('18,420', 128, 131);
  ctx.fillStyle = '#9ee6c9';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.fillText('PLASTIC BOTTLES SAVED', 128, 150);

  // Water droplet emblem
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(128, 210);
  ctx.bezierCurveTo(154, 248, 164, 272, 164, 290);
  ctx.arc(128, 290, 36, 0, Math.PI, false);
  ctx.bezierCurveTo(92, 272, 102, 248, 128, 210);
  ctx.fill();

  return toColorTexture(c);
}

function createWipeSignTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#154734';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#c89626';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('GYM WIPES', 128, 92);

  ctx.fillStyle = '#e6c160';
  ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PLEASE WIPE DOWN', 128, 146);
  ctx.fillText('EQUIPMENT AFTER USE', 128, 178);

  return toColorTexture(c);
}

// ---------------------------------------------------------------------------
// Sculpted Bumper Plate Geometry (LatheGeometry with beveled rim & recessed face)
// ---------------------------------------------------------------------------

function createBumperPlateGeometry(radius, thickness) {
  const ht = thickness / 2;
  const recess = Math.min(0.024, thickness * 0.16);
  const bevelY = Math.min(0.022, ht * 0.38);
  const hubR = 0.145;
  const lipInR = radius * 0.78;
  const bevelR = radius - 0.03;

  // Profile revolved around Y axis (plate lies flat in XZ; rotate Z by PI/2 for X-axis horns)
  const pts = [
    new THREE.Vector2(hubR, -ht * 0.85),
    new THREE.Vector2(hubR + 0.03, -ht + recess),
    new THREE.Vector2(lipInR, -ht + recess),
    new THREE.Vector2(lipInR + 0.035, -ht),
    new THREE.Vector2(bevelR, -ht),
    new THREE.Vector2(radius, -ht + bevelY),
    new THREE.Vector2(radius, ht - bevelY),
    new THREE.Vector2(bevelR, ht),
    new THREE.Vector2(lipInR + 0.035, ht),
    new THREE.Vector2(lipInR, ht - recess),
    new THREE.Vector2(hubR + 0.03, ht - recess),
    new THREE.Vector2(hubR, ht * 0.85)
  ];

  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Main Equipment Factory
// ---------------------------------------------------------------------------

export function createEquipment(textures = {}) {
  const group = new THREE.Group();
  group.name = 'RooftopGymEquipment';

  const rubberBump = textures.rubberBump || null;
  const rubberNormal = textures.rubberNormal || null;
  const rubberRoughness = textures.rubberRoughness || null;
  const metalNormal = textures.metalNormal || null;
  const metalRoughness = textures.metalRoughness || null;
  const knurlBump = textures.knurlBump || null;
  const matRibBump = createRibbedMatBump();

  // Shared PBR Materials (auto-upgraded with scanned Poly Haven normal & roughness maps)
  const mats = {
    steelDark: new THREE.MeshStandardMaterial({
      color: 0x22262b,
      metalness: 0.58,
      roughness: metalRoughness ? 0.85 : 0.45,
      roughnessMap: metalRoughness,
      normalMap: metalNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      bumpMap: metalNormal ? null : rubberBump,
      bumpScale: 0.004
    }),
    steelMid: new THREE.MeshStandardMaterial({
      color: 0x363d45,
      metalness: 0.72,
      roughness: metalRoughness ? 0.72 : 0.34,
      roughnessMap: metalRoughness,
      normalMap: metalNormal,
      normalScale: new THREE.Vector2(0.22, 0.22)
    }),
    steelHole: new THREE.MeshStandardMaterial({
      color: 0x0b0d0f,
      metalness: 0.15,
      roughness: 0.92
    }),
    bolt: new THREE.MeshStandardMaterial({
      color: 0x87929c,
      metalness: 0.85,
      roughness: 0.28
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xe1e7ed,
      metalness: 0.94,
      roughness: 0.14
    }),
    chromeKnurl: new THREE.MeshStandardMaterial({
      color: 0xd2d8de,
      metalness: 0.9,
      roughness: 0.28,
      bumpMap: knurlBump,
      bumpScale: 0.024
    }),
    blackCerakote: new THREE.MeshStandardMaterial({
      color: 0x23272c,
      metalness: 0.78,
      roughness: 0.34,
      bumpMap: knurlBump,
      bumpScale: 0.022
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: 0xb97736,
      metalness: 0.88,
      roughness: 0.24
    }),
    stainless: new THREE.MeshStandardMaterial({
      color: 0xcbd3da,
      metalness: 0.88,
      roughness: metalRoughness ? 0.55 : 0.24,
      roughnessMap: metalRoughness,
      normalMap: metalNormal,
      normalScale: new THREE.Vector2(0.18, 0.18)
    }),
    rubberBlack: new THREE.MeshStandardMaterial({
      color: 0x1a1c1f,
      metalness: 0.05,
      roughness: rubberRoughness ? 0.96 : 0.82,
      roughnessMap: rubberRoughness,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      bumpMap: rubberNormal ? null : rubberBump,
      bumpScale: 0.016
    }),
    rubberGray: new THREE.MeshStandardMaterial({
      color: 0x2a2e34,
      metalness: 0.06,
      roughness: rubberRoughness ? 0.94 : 0.78,
      roughnessMap: rubberRoughness,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      bumpMap: rubberNormal ? null : rubberBump,
      bumpScale: 0.012
    }),
    uhmw: new THREE.MeshStandardMaterial({
      color: 0x14171a,
      metalness: 0.04,
      roughness: 0.55
    }),
    vinylBench: new THREE.MeshStandardMaterial({
      map: createBenchVinylTexture(),
      metalness: 0.06,
      roughness: 0.52,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      bumpMap: rubberNormal ? null : rubberBump,
      bumpScale: 0.008
    }),
    vinylSide: new THREE.MeshStandardMaterial({
      color: 0x1c2025,
      metalness: 0.06,
      roughness: 0.55,
      normalMap: rubberNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      bumpMap: rubberNormal ? null : rubberBump,
      bumpScale: 0.008
    }),
    birchWood: new THREE.MeshStandardMaterial({
      map: createBirchWoodTexture(),
      metalness: 0.02,
      roughness: 0.62
    }),
    strapBlack: new THREE.MeshStandardMaterial({
      color: 0x15171a,
      metalness: 0.02,
      roughness: 0.92
    }),
    calPolyGreen: new THREE.MeshStandardMaterial({
      color: 0x154734,
      metalness: 0.32,
      roughness: 0.44
    }),
    calPolyGold: new THREE.MeshStandardMaterial({
      color: 0xc49222,
      metalness: 0.72,
      roughness: 0.28
    }),
    crimsonSled: new THREE.MeshStandardMaterial({
      color: 0xb61e28,
      metalness: 0.44,
      roughness: metalRoughness ? 0.68 : 0.34,
      roughnessMap: metalRoughness,
      normalMap: metalNormal,
      normalScale: new THREE.Vector2(0.2, 0.2),
      bumpMap: metalNormal ? null : rubberBump,
      bumpScale: 0.004
    }),
    castIron: new THREE.MeshStandardMaterial({
      color: 0x22262b,
      metalness: 0.62,
      roughness: metalRoughness ? 0.95 : 0.56,
      roughnessMap: metalRoughness,
      normalMap: metalNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      bumpMap: metalNormal ? null : rubberBump,
      bumpScale: 0.022
    }),
    matSage: new THREE.MeshStandardMaterial({
      color: 0x67856e,
      metalness: 0.02,
      roughness: 0.78,
      bumpMap: matRibBump,
      bumpScale: 0.014
    }),
    matSlate: new THREE.MeshStandardMaterial({
      color: 0x3d4650,
      metalness: 0.02,
      roughness: 0.78,
      bumpMap: matRibBump,
      bumpScale: 0.014
    }),
    matSageEnd: new THREE.MeshStandardMaterial({
      map: createMatSpiralTexture('#67856e', '#3c5241'),
      metalness: 0.02,
      roughness: 0.82
    }),
    matSlateEnd: new THREE.MeshStandardMaterial({
      map: createMatSpiralTexture('#3d4650', '#20262c'),
      metalness: 0.02,
      roughness: 0.82
    })
  };

  // Helper to place shadow-casting/receiving mesh cleanly
  function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Helper to construct InstancedMesh from array of transform matrices
  const dummy = new THREE.Object3D();
  function addInstanced(parent, geo, mat, matrices) {
    if (!matrices.length) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    parent.add(inst);
    return inst;
  }

  function makeMatrix(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  }

  // Collector for ALL bumper plates across wall racks, plate tree, and push sled
  // so every plate in the gym shares 4 batched InstancedMesh groups (low draw calls!)
  const plateInstancesByIdx = PLATE_SETS.map(() => []);
  function queuePlate(setIdx, x, y, z, rx = 0, ry = 0, rz = 0) {
    plateInstancesByIdx[setIdx].push(makeMatrix(x, y, z, rx, ry, rz));
  }

  // =========================================================================
  // 1. 3-BAY FUNCTIONAL PULL-UP & SQUAT RIG ALONG EAST WALL
  //    Uprights at x=107, z=[-34, -25, -16, -7], height 8 ft
  // =========================================================================
  {
    const rig = new THREE.Group();
    rig.name = 'FunctionalPullUpRig';
    group.add(rig);

    const uprightX = 107.0;
    const uprightZs = [-34, -25, -16, -7];
    const uprightH = 8.0;

    const uprightGeo = new THREE.BoxGeometry(0.26, uprightH, 0.26);
    const basePlateGeo = new THREE.BoxGeometry(0.76, 0.06, 0.76);
    const uprightCapGeo = new THREE.BoxGeometry(0.28, 0.04, 0.28);
    const gussetGeo = new THREE.BoxGeometry(0.05, 0.55, 0.22);
    const wallFlangeGeo = new THREE.BoxGeometry(0.08, 0.96, 0.68);
    const kneeBraceGeo = new THREE.BoxGeometry(0.14, 0.14, 1.48);

    const holeMatrices = [];
    const boltMatrices = [];

    uprightZs.forEach((z) => {
      const wallX = eastWallX(z);
      // Main vertical upright
      addMesh(rig, uprightGeo, mats.steelDark, uprightX, uprightH / 2, z);
      // Bolted steel baseplate
      addMesh(rig, basePlateGeo, mats.steelDark, uprightX, 0.03, z);
      // Top steel end cap
      addMesh(rig, uprightCapGeo, mats.steelMid, uprightX, uprightH + 0.02, z);

      // 4 anchor bolts per baseplate
      [
        [-0.26, -0.26],
        [0.26, -0.26],
        [-0.26, 0.26],
        [0.26, 0.26]
      ].forEach(([dx, dz]) => {
        boltMatrices.push(makeMatrix(uprightX + dx, 0.085, z + dz));
      });

      // Side welds/gussets at base
      addMesh(rig, gussetGeo, mats.steelDark, uprightX, 0.28, z - 0.16, 0, Math.PI / 2, 0);
      addMesh(rig, gussetGeo, mats.steelDark, uprightX, 0.28, z + 0.16, 0, Math.PI / 2, 0);

      // Westside perforated hole grid up the front (-X) & side (±Z) faces
      for (let hy = 1.0; hy <= 7.25; hy += 0.32) {
        // Front (-X) face
        holeMatrices.push(makeMatrix(uprightX - 0.132, hy, z, 0, 0, Math.PI / 2));
        // Rear (+X) face
        holeMatrices.push(makeMatrix(uprightX + 0.132, hy, z, 0, 0, Math.PI / 2));
        // Side (±Z) faces (every other hole for clean spacing)
        if (Math.round(hy * 10) % 2 === 0) {
          holeMatrices.push(makeMatrix(uprightX, hy, z - 0.132, Math.PI / 2, 0, 0));
          holeMatrices.push(makeMatrix(uprightX, hy, z + 0.132, Math.PI / 2, 0, 0));
        }
      }

      // Wall-mount cross-brace from x=107 to x=111 (extending cleanly to eastWallX)
      const braceEnd = Math.max(111.15, wallX + 0.05);
      const braceLen = braceEnd - uprightX;
      const braceGeo = new THREE.BoxGeometry(braceLen, 0.24, 0.22);
      addMesh(rig, braceGeo, mats.steelDark, uprightX + braceLen / 2, 7.9, z);

      // Wall anchor flange plate near x=111.05 & bolts
      const flangeX = Math.min(111.05, wallX - 0.08);
      addMesh(rig, wallFlangeGeo, mats.steelMid, flangeX, 7.85, z);
      [
        [-0.32, -0.22],
        [-0.32, 0.22],
        [0.32, -0.22],
        [0.32, 0.22]
      ].forEach(([dy, dz]) => {
        boltMatrices.push(makeMatrix(flangeX - 0.05, 7.85 + dy, z + dz, 0, 0, Math.PI / 2));
      });

      // Diagonal structural knee-brace from upright to overhead wall cross-brace
      addMesh(
        rig,
        kneeBraceGeo,
        mats.steelDark,
        uprightX + 0.56,
        7.32,
        z,
        0,
        Math.PI / 2,
        -Math.PI / 4
      );
    });

    // Instanced perforation holes & structural bolts
    const holeGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.012, 10);
    addInstanced(rig, holeGeo, mats.steelHole, holeMatrices);
    const boltGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.05, 6);
    addInstanced(rig, boltGeo, mats.bolt, boltMatrices);

    // Continuous wall ledger stringer at y=7.9 along east wall behind rig
    addMesh(
      rig,
      new THREE.BoxGeometry(0.14, 0.36, 27.8),
      mats.steelDark,
      111.1,
      7.9,
      -20.5
    );

    // Twin parallel pull-up bars & monkey-bar ladder spanning z=-34..-7 (27 ft)
    const spanLen = 27.0;
    const spanMidZ = -20.5;
    const barRadius = 0.058;
    const longBarGeo = new THREE.CylinderGeometry(barRadius, barRadius, spanLen, 14);
    // Front upper & lower twin parallel pull-up bars (x=107.0 & x=107.45)
    addMesh(rig, longBarGeo, mats.steelMid, 107.0, 7.86, spanMidZ, Math.PI / 2, 0, 0);
    addMesh(rig, longBarGeo, mats.steelMid, 107.0, 7.26, spanMidZ, Math.PI / 2, 0, 0);

    // Overhead monkey-bar ladder side rails spanning z=-34..-7 at x=107.45 and x=109.45
    const ladderRailGeo = new THREE.BoxGeometry(0.16, 0.22, spanLen);
    addMesh(rig, ladderRailGeo, mats.steelDark, 107.45, 7.9, spanMidZ);
    addMesh(rig, ladderRailGeo, mats.steelDark, 109.45, 7.9, spanMidZ);

    // Monkey-bar rungs every 1.5 ft across all 3 bays
    const rungGeo = new THREE.CylinderGeometry(0.054, 0.054, 2.0, 12);
    const rungMatrices = [];
    for (let rz = -32.75; rz <= -8.25; rz += 1.5) {
      // Skip exact upright planes where main cross-braces already sit
      if (uprightZs.some((uz) => Math.abs(uz - rz) < 0.35)) continue;
      rungMatrices.push(makeMatrix(108.45, 7.9, rz, 0, 0, Math.PI / 2));
    }
    addInstanced(rig, rungGeo, mats.steelMid, rungMatrices);

    // Cal Poly green/gold rig banner plate across middle bay (z=-25..-16)
    const bannerTex = createRigBannerTexture();
    const bannerFrontMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      metalness: 0.35,
      roughness: 0.4
    });
    const bannerGeo = new THREE.BoxGeometry(0.12, 1.05, 8.74);
    const bannerMats = [
      mats.calPolyGreen, // +X (back)
      bannerFrontMat,    // -X (front facing gym)
      mats.calPolyGold,  // +Y (top trim)
      mats.calPolyGold,  // -Y (bottom trim)
      mats.steelDark,
      mats.steelDark
    ];
    addMesh(rig, bannerGeo, bannerMats, uprightX - 0.14, 7.56, -20.5);

    // Heavy J-Cups (mounted on uprights z=-25, -16, and -34, -7)
    const jCupBackGeo = new THREE.BoxGeometry(0.08, 0.54, 0.34);
    const jCupBottomGeo = new THREE.BoxGeometry(0.46, 0.09, 0.32);
    const jCupLipGeo = new THREE.BoxGeometry(0.08, 0.26, 0.32);
    const jCupLinerGeo = new THREE.BoxGeometry(0.38, 0.04, 0.28);
    const hitchPinGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.42, 10);

    [
      { z: -25, y: 4.35 },
      { z: -16, y: 4.35 },
      { z: -34, y: 4.55 },
      { z: -7, y: 4.55 }
    ].forEach(({ z, y }) => {
      const cup = new THREE.Group();
      cup.position.set(uprightX - 0.17, y, z);
      addMesh(cup, jCupBackGeo, mats.steelDark, 0, 0.08, 0);
      addMesh(cup, jCupBottomGeo, mats.steelDark, -0.21, -0.15, 0);
      addMesh(cup, jCupLipGeo, mats.steelDark, -0.4, -0.05, 0);
      addMesh(cup, jCupLinerGeo, mats.uhmw, -0.2, -0.09, 0);
      addMesh(cup, hitchPinGeo, mats.chrome, 0.18, 0.1, 0, 0, 0, Math.PI / 2);
      rig.add(cup);
    });

    // Heavy Safety Spotter Arms (mounted on middle bay uprights z=-25 and z=-16)
    const spotterArmGeo = new THREE.BoxGeometry(1.55, 0.22, 0.24);
    const spotterPadGeo = new THREE.BoxGeometry(1.5, 0.05, 0.22);
    const spotterBracketGeo = new THREE.BoxGeometry(0.36, 0.72, 0.34);
    const spotterLipGeo = new THREE.BoxGeometry(0.07, 0.28, 0.24);

    [-25, -16].forEach((z) => {
      const arm = new THREE.Group();
      arm.position.set(uprightX, 2.68, z);
      addMesh(arm, spotterBracketGeo, mats.steelDark, -0.04, -0.1, 0);
      addMesh(arm, spotterArmGeo, mats.steelDark, -0.92, 0, 0);
      addMesh(arm, spotterPadGeo, mats.uhmw, -0.92, 0.13, 0);
      addMesh(arm, spotterLipGeo, mats.calPolyGold, -1.68, 0.07, 0);
      addMesh(arm, hitchPinGeo, mats.chrome, 0.02, -0.25, 0, Math.PI / 2, 0, 0);
      rig.add(arm);
    });

    // Hanging Wooden Gymnastic Rings on Black Straps (Bay 1 & Bay 3)
    const ringGeo = new THREE.TorusGeometry(0.38, 0.052, 16, 32);
    const strapGeo = new THREE.BoxGeometry(0.02, 3.65, 0.095);
    const buckleGeo = new THREE.BoxGeometry(0.06, 0.14, 0.12);
    const strapWrapGeo = new THREE.CylinderGeometry(0.078, 0.078, 0.11, 14);

    [
      { z: -30.6, yRing: 4.25 },
      { z: -28.4, yRing: 4.25 },
      { z: -12.6, yRing: 4.55 },
      { z: -10.4, yRing: 4.55 }
    ].forEach(({ z, yRing }) => {
      const rx = 108.45;
      const strapTop = 7.9;
      const strapLen = strapTop - (yRing + 0.34);
      const sGeo = strapLen === 3.65 ? strapGeo : new THREE.BoxGeometry(0.02, strapLen, 0.095);
      // Wrap around overhead bar
      addMesh(rig, strapWrapGeo, mats.strapBlack, rx, strapTop, z, 0, 0, Math.PI / 2);
      // Vertical black nylon webbing strap
      addMesh(rig, sGeo, mats.strapBlack, rx, yRing + 0.34 + strapLen / 2, z);
      // Metal cam buckle
      addMesh(rig, buckleGeo, mats.steelMid, rx, yRing + 1.45, z);
      // Birch wood gymnastic ring (oriented so opening faces gym/side cleanly)
      addMesh(rig, ringGeo, mats.birchWood, rx, yRing, z, 0, Math.PI / 2, 0);
    });

    // Commercial Olympic barbell loaded with 4x 45 lb IWF bumper plates (225 lb) staged in Bay 2
    {
      const floorBar = new THREE.Group();
      const bx = 108.35;
      const by = PLATE_SETS[0].radius; // 0.75 ft -> 45 lb plates rest flush on turf
      const bz = -20.5;
      floorBar.position.set(bx, by, bz);

      addMesh(floorBar, new THREE.CylinderGeometry(0.052, 0.052, 4.32, 16), mats.chromeKnurl, 0, 0, 0, Math.PI / 2, 0, 0);
      [-1.34, 1.34].forEach((gz) => {
        addMesh(floorBar, new THREE.CylinderGeometry(0.0545, 0.0545, 0.04, 14), mats.steelDark, 0, 0, gz, Math.PI / 2, 0, 0);
      });

      const plate45T = PLATE_SETS[0].thickness;
      [-1, 1].forEach((dir) => {
        addMesh(floorBar, new THREE.CylinderGeometry(0.135, 0.135, 0.11, 20), mats.chrome, 0, 0, dir * 2.21, Math.PI / 2, 0, 0);
        addMesh(floorBar, new THREE.CylinderGeometry(0.092, 0.092, 0.065, 18), mats.bronze, 0, 0, dir * 2.29, Math.PI / 2, 0, 0);
        addMesh(floorBar, new THREE.CylinderGeometry(0.086, 0.086, 1.34, 20), mats.chrome, 0, 0, dir * 2.94, Math.PI / 2, 0, 0);
        addMesh(floorBar, new THREE.CylinderGeometry(0.072, 0.072, 0.035, 16), mats.steelDark, 0, 0, dir * 3.61, Math.PI / 2, 0, 0);
        // Quick-release Olympic lock collar outside the 2nd 45 lb bumper plate
        addMesh(floorBar, new THREE.CylinderGeometry(0.14, 0.14, 0.12, 16), mats.calPolyGold, 0, 0, dir * 2.86, Math.PI / 2, 0, 0);

        // Queue two sculpted 45 lb IWF black/blue bumper plates per side
        queuePlate(0, bx, by, bz + dir * (2.33 + plate45T * 0.5), Math.PI / 2, 0, 0);
        queuePlate(0, bx, by, bz + dir * (2.33 + plate45T * 1.5 + 0.012), Math.PI / 2, 0, 0);
      });

      rig.add(floorBar);
    }
  }

  // =========================================================================
  // 2. 2-TIER COMMERCIAL DUMBBELL RACK ALONG NORTH WALL (x=74.5..96, z=-45.7)
  // =========================================================================
  {
    const dbRack = new THREE.Group();
    dbRack.name = 'DumbbellRack';
    group.add(dbRack);

    const xMin = 74.5;
    const xMax = 96.0;
    const rackLen = xMax - xMin; // 21.5 ft
    const rackMidX = (xMin + xMax) / 2; // 85.25
    const rackZ = -45.7;

    // 4 heavy welded angled A-frame uprights
    const uprightXs = [74.75, 81.75, 88.75, 95.75];
    const footGeo = new THREE.BoxGeometry(0.24, 0.14, 2.2);
    const rubberFootGeo = new THREE.BoxGeometry(0.28, 0.06, 0.34);
    const frontLegGeo = new THREE.BoxGeometry(0.2, 3.15, 0.22);
    const rearLegGeo = new THREE.BoxGeometry(0.2, 3.22, 0.22);
    const midTieGeo = new THREE.BoxGeometry(0.16, 0.16, 1.55);
    const topBracketGeo = new THREE.BoxGeometry(0.18, 0.18, 1.35);

    uprightXs.forEach((ux) => {
      addMesh(dbRack, footGeo, mats.steelDark, ux, 0.1, rackZ);
      addMesh(dbRack, rubberFootGeo, mats.rubberGray, ux, 0.03, rackZ - 0.96);
      addMesh(dbRack, rubberFootGeo, mats.rubberGray, ux, 0.03, rackZ + 0.96);
      // Angled front A-frame leg
      addMesh(dbRack, frontLegGeo, mats.steelDark, ux, 1.62, rackZ + 0.42, -0.22, 0, 0);
      // Angled rear A-frame leg
      addMesh(dbRack, rearLegGeo, mats.steelDark, ux, 1.66, rackZ - 0.62, 0.1, 0, 0);
      // Horizontal gusset ties
      addMesh(dbRack, midTieGeo, mats.steelDark, ux, 1.38, rackZ - 0.12);
      addMesh(dbRack, topBracketGeo, mats.steelDark, ux, 2.98, rackZ - 0.24);
    });

    // Rear structural tie rails
    const tieRailGeo = new THREE.BoxGeometry(rackLen - 0.4, 0.18, 0.16);
    addMesh(dbRack, tieRailGeo, mats.steelDark, rackMidX, 0.72, rackZ - 0.78);
    addMesh(dbRack, tieRailGeo, mats.steelDark, rackMidX, 2.38, rackZ - 0.62);

    // Two angled shelves (y=1.4, y=3.0) with steel tray, front lip & rubber cradles
    const shelfTilt = 0.2; // Tilted toward +Z (into gym)
    const shelfTrayGeo = new THREE.BoxGeometry(rackLen, 0.1, 1.24);
    const shelfLipGeo = new THREE.BoxGeometry(rackLen, 0.16, 0.07);
    const shelfRubberGeo = new THREE.BoxGeometry(rackLen - 0.04, 0.035, 1.12);

    const tiers = [
      {
        y: 1.4,
        z: rackZ + 0.26,
        count: 14,
        minR: 0.25,
        maxR: 0.36,
        minW: 0.18,
        maxW: 0.34,
        minGlbLen: 0.96,
        maxGlbLen: 1.18
      },
      {
        y: 3.0,
        z: rackZ - 0.22,
        count: 18,
        minR: 0.16,
        maxR: 0.245,
        minW: 0.12,
        maxW: 0.2,
        minGlbLen: 0.74,
        maxGlbLen: 0.94
      }
    ];

    const handleMatrices = [];
    const hexHeadMatrices = [];
    const hexCapMatrices = [];
    const badgeMatrices = [];
    const cradleMatrices = [];
    const glbDumbbellSlots = [];

    const cradleGeo = new THREE.BoxGeometry(0.32, 0.09, 0.18);

    tiers.forEach((tier) => {
      const shelf = new THREE.Group();
      shelf.position.set(rackMidX, tier.y, tier.z);
      shelf.rotation.x = shelfTilt;
      addMesh(shelf, shelfTrayGeo, mats.steelDark, 0, 0, 0);
      addMesh(shelf, shelfRubberGeo, mats.rubberGray, 0, 0.06, 0);
      addMesh(shelf, shelfLipGeo, mats.steelMid, 0, 0.09, 0.6);
      addMesh(shelf, shelfLipGeo, mats.steelMid, 0, 0.09, -0.6);
      dbRack.add(shelf);

      // Place progressive pairs growing left-to-right
      const usableLen = rackLen - 1.1;
      const startX = xMin + 0.55;
      const step = usableLen / (tier.count - 1);

      for (let i = 0; i < tier.count; i++) {
        // Pair index grows smoothly from 0..1 left-to-right
        const pairT = Math.floor(i / 2) / Math.max(1, tier.count / 2 - 1);
        const r = THREE.MathUtils.lerp(tier.minR, tier.maxR, pairT);
        const headLen = THREE.MathUtils.lerp(tier.minW, tier.maxW, pairT);
        const glbLen = THREE.MathUtils.lerp(tier.minGlbLen, tier.maxGlbLen, pairT);
        const handleLen = 0.44;
        const dbX = startX + i * step;

        glbDumbbellSlots.push({
          shelf,
          localX: dbX - rackMidX,
          scale: glbLen
        });

        // Compute world position sitting on tilted shelf surface
        const lift = 0.09 + r * 0.88; // hex flat resting on cradle
        const wy = tier.y + lift * Math.cos(shelfTilt);
        const wz = tier.z + lift * Math.sin(shelfTilt);

        // Knurled chrome handle oriented along shelf Z
        const handleRotX = Math.PI / 2 + shelfTilt;
        handleMatrices.push(makeMatrix(dbX, wy, wz, handleRotX, 0, 0, 1, handleLen, 1));

        // Front & rear beveled hexagonal rubber heads + end-cap badges
        const offsetAlongAxis = handleLen / 2 + headLen / 2 - 0.015;
        [-1, 1].forEach((dir) => {
          const hy = wy - dir * offsetAlongAxis * Math.sin(shelfTilt);
          const hz = wz + dir * offsetAlongAxis * Math.cos(shelfTilt);

          // Hex head body (unit radius=1, height=1 scaled to r, headLen)
          hexHeadMatrices.push(
            makeMatrix(dbX, hy, hz, handleRotX, 0, 0, r, headLen, r)
          );

          // Chamfered outer bevel cap
          const outerOff = offsetAlongAxis + headLen / 2 + 0.015;
          const cy = wy - dir * outerOff * Math.sin(shelfTilt);
          const cz = wz + dir * outerOff * Math.cos(shelfTilt);
          hexCapMatrices.push(
            makeMatrix(
              dbX,
              cy,
              cz,
              dir > 0 ? handleRotX : handleRotX + Math.PI,
              0,
              0,
              r,
              0.032,
              r
            )
          );

          // Chrome weight-plate center badge on outer face
          const badgeOff = outerOff + 0.018;
          const by = wy - dir * badgeOff * Math.sin(shelfTilt);
          const bz = wz + dir * badgeOff * Math.cos(shelfTilt);
          badgeMatrices.push(
            makeMatrix(dbX, by, bz, handleRotX, 0, 0, r * 0.42, 0.012, r * 0.42)
          );

          // Molded rubber cradle saddle under each head
          const cradleOff = offsetAlongAxis;
          const sry = tier.y + 0.08 * Math.cos(shelfTilt) - dir * cradleOff * Math.sin(shelfTilt);
          const srz = tier.z + 0.08 * Math.sin(shelfTilt) + dir * cradleOff * Math.cos(shelfTilt);
          cradleMatrices.push(makeMatrix(dbX, sry, srz, shelfTilt, 0, 0, 1, 1, 1));
        });
      }
    });

    // Procedural instanced dumbbells (instant render + fallback while .glb loads)
    const proceduralDumbbells = new THREE.Group();
    dbRack.add(proceduralDumbbells);
    addInstanced(
      proceduralDumbbells,
      new THREE.CylinderGeometry(0.052, 0.052, 1.0, 12),
      mats.chromeKnurl,
      handleMatrices
    );
    addInstanced(
      proceduralDumbbells,
      new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6),
      mats.rubberBlack,
      hexHeadMatrices
    );
    addInstanced(
      proceduralDumbbells,
      new THREE.CylinderGeometry(0.84, 1.0, 1.0, 6),
      mats.rubberBlack,
      hexCapMatrices
    );
    addInstanced(
      proceduralDumbbells,
      new THREE.CylinderGeometry(1.0, 1.0, 1.0, 12),
      mats.chrome,
      badgeMatrices
    );
    addInstanced(dbRack, cradleGeo, mats.rubberGray, cradleMatrices);

    // Upgrade rack dumbbells + add an active benchside pair using downloaded dumbbell.glb
    if (DOWNLOADED_MODELS.dumbbell) {
      loadNormalizedGLB(DOWNLOADED_MODELS.dumbbell.url, 1.0)
        .then((unitDb) => {
          unitDb.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            const list = Array.isArray(child.material) ? child.material : [child.material];
            list.forEach((m) => {
              m.metalness = 0.42;
              m.roughness = 0.44;
              if (rubberNormal && !m.normalMap) {
                m.normalMap = rubberNormal;
                m.normalScale = new THREE.Vector2(0.18, 0.18);
              }
            });
          });

          glbDumbbellSlots.forEach(({ shelf, localX, scale }) => {
            const inst = unitDb.clone(true);
            inst.scale.setScalar(scale);
            // Model long axis is X -> rotate PI/2 around Y so handle aligns front-to-back on shelf
            inst.rotation.y = Math.PI / 2;
            inst.position.set(localX, 0.085, 0);
            shelf.add(inst);
          });

          // Hide procedural placeholders once all real .glb dumbbells are mounted
          proceduralDumbbells.visible = false;

          // Pair of real dumbbells resting on the turf beside the middle flat bench
          const pairA = unitDb.clone(true);
          pairA.scale.setScalar(1.05);
          pairA.position.set(BENCH_CENTERS[1] - 1.15, 0.01, BENCH_Z + 0.55);
          pairA.rotation.y = 0.28;
          dbRack.add(pairA);

          const pairB = unitDb.clone(true);
          pairB.scale.setScalar(1.05);
          pairB.position.set(BENCH_CENTERS[1] - 1.18, 0.01, BENCH_Z - 0.12);
          pairB.rotation.y = -0.18;
          dbRack.add(pairB);
        })
        .catch(() => {});
    }
  }

  // =========================================================================
  // 3. 3 COMMERCIAL FLAT BENCHES at BENCH_CENTERS ([78.5, 85, 91.5]), BENCH_Z (-39.2)
  // =========================================================================
  {
    const benchesGroup = new THREE.Group();
    benchesGroup.name = 'CommercialFlatBenches';
    group.add(benchesGroup);

    // Chamfered/beveled bench pad geometry (4.4 ft long along Z, 1.0 ft wide, 0.24 ft thick)
    const padW = 1.0;
    const padL = 4.4;
    const padThick = 0.16;
    const bevel = 0.045;
    const padShape = new THREE.Shape();
    const hw = padW / 2 - bevel;
    const hl = padL / 2 - bevel;
    const cr = 0.08;
    padShape.moveTo(-hw + cr, -hl);
    padShape.lineTo(hw - cr, -hl);
    padShape.quadraticCurveTo(hw, -hl, hw, -hl + cr);
    padShape.lineTo(hw, hl - cr);
    padShape.quadraticCurveTo(hw, hl, hw - cr, hl);
    padShape.lineTo(-hw + cr, hl);
    padShape.quadraticCurveTo(-hw, hl, -hw, hl - cr);
    padShape.lineTo(-hw, -hl + cr);
    padShape.quadraticCurveTo(-hw, -hl, -hw + cr, -hl);

    const padGeo = new THREE.ExtrudeGeometry(padShape, {
      depth: padThick,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3
    });
    // Orient flat in XZ plane (top at y = +padThick/2 + bevel)
    padGeo.rotateX(Math.PI / 2);
    padGeo.center();

    // Top stitched vinyl surface patch sitting cleanly on top of the beveled pad
    const padTopGeo = new THREE.PlaneGeometry(padW - 0.09, padL - 0.09);
    padTopGeo.rotateX(-Math.PI / 2);

    const panGeo = new THREE.BoxGeometry(0.86, 0.05, 4.18);
    const spineGeo = new THREE.BoxGeometry(0.24, 0.24, 3.45);
    const postGeo = new THREE.BoxGeometry(0.24, 0.96, 0.24);
    const rearFootGeo = new THREE.BoxGeometry(1.66, 0.16, 0.24);
    const frontFootGeo = new THREE.BoxGeometry(1.24, 0.16, 0.24);
    const capGeo = new THREE.BoxGeometry(0.14, 0.19, 0.27);
    const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.085, 16);
    const wheelHubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.095, 12);
    const wheelBracketGeo = new THREE.BoxGeometry(0.05, 0.18, 0.26);
    const handlePostGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10);
    const handleBarGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.56, 12);
    const gussetPlateGeo = new THREE.BoxGeometry(0.32, 0.18, 0.44);

    BENCH_CENTERS.forEach((bx) => {
      const bench = new THREE.Group();
      bench.position.set(bx, 0, BENCH_Z);

      // Beveled vinyl pad (top at y=1.45 ft)
      addMesh(bench, padGeo, mats.vinylSide, 0, 1.33, 0);
      addMesh(bench, padTopGeo, mats.vinylBench, 0, 1.456, 0);
      // Steel/plywood backing pan
      addMesh(bench, panGeo, mats.steelDark, 0, 1.19, 0);
      // Heavy welded main steel spine
      addMesh(bench, spineGeo, mats.steelDark, 0, 1.05, 0);

      // Rear upright post & wide stabilizer foot (toward north wall / -Z)
      addMesh(bench, postGeo, mats.steelDark, 0, 0.54, -1.52);
      addMesh(bench, gussetPlateGeo, mats.steelMid, 0, 0.94, -1.48);
      addMesh(bench, rearFootGeo, mats.steelDark, 0, 0.1, -1.52);
      addMesh(bench, capGeo, mats.rubberGray, -0.84, 0.095, -1.52);
      addMesh(bench, capGeo, mats.rubberGray, 0.84, 0.095, -1.52);

      // Rear transport wheels
      [-0.56, 0.56].forEach((wx) => {
        addMesh(bench, wheelBracketGeo, mats.steelMid, wx - 0.06, 0.14, -1.68);
        addMesh(bench, wheelBracketGeo, mats.steelMid, wx + 0.06, 0.14, -1.68);
        addMesh(bench, wheelGeo, mats.rubberBlack, wx, 0.14, -1.78, 0, 0, Math.PI / 2);
        addMesh(bench, wheelHubGeo, mats.chrome, wx, 0.14, -1.78, 0, 0, Math.PI / 2);
      });

      // Front upright post & stabilizer foot (toward open deck / +Z)
      addMesh(bench, postGeo, mats.steelDark, 0, 0.54, 1.52);
      addMesh(bench, gussetPlateGeo, mats.steelMid, 0, 0.94, 1.48);
      addMesh(bench, frontFootGeo, mats.steelDark, 0, 0.1, 1.52);
      addMesh(bench, capGeo, mats.rubberGray, -0.63, 0.095, 1.52);
      addMesh(bench, capGeo, mats.rubberGray, 0.63, 0.095, 1.52);

      // Front knurled chrome grab handle for rolling
      addMesh(bench, handlePostGeo, mats.steelMid, -0.24, 0.44, 1.76, Math.PI / 2, 0, 0);
      addMesh(bench, handlePostGeo, mats.steelMid, 0.24, 0.44, 1.76, Math.PI / 2, 0, 0);
      addMesh(bench, handleBarGeo, mats.chromeKnurl, 0, 0.44, 1.93, 0, 0, Math.PI / 2);

      benchesGroup.add(bench);
    });
  }

  // =========================================================================
  // 4. MEDICINE BALL / SLAM BALL STORAGE RACK at x=109..110, z=-39
  //    4-tier steel frame (height 6 ft, depth 2 ft, width 5 ft along Z)
  // =========================================================================
  {
    const medRack = new THREE.Group();
    medRack.name = 'MedBallRack';
    medRack.position.set(109.5, 0, -39.0);
    group.add(medRack);

    const frameH = 6.0;
    const frameD = 2.0; // X
    const frameW = 5.0; // Z
    const postGeo = new THREE.BoxGeometry(0.16, frameH, 0.16);
    const footPadGeo = new THREE.BoxGeometry(0.24, 0.06, 0.24);
    const sideBarGeo = new THREE.BoxGeometry(frameD - 0.1, 0.14, 0.14);
    const cradleRailGeo = new THREE.CylinderGeometry(0.055, 0.055, frameW - 0.16, 12);

    // 4 corner uprights
    [
      [-frameD / 2 + 0.08, -frameW / 2 + 0.08],
      [frameD / 2 - 0.08, -frameW / 2 + 0.08],
      [-frameD / 2 + 0.08, frameW / 2 - 0.08],
      [frameD / 2 - 0.08, frameW / 2 - 0.08]
    ].forEach(([px, pz]) => {
      addMesh(medRack, postGeo, mats.steelDark, px, frameH / 2, pz);
      addMesh(medRack, footPadGeo, mats.rubberGray, px, 0.03, pz);
    });

    // Top & bottom side crossbars
    [-frameW / 2 + 0.08, frameW / 2 - 0.08].forEach((sz) => {
      addMesh(medRack, sideBarGeo, mats.steelDark, 0, 0.16, sz);
      addMesh(medRack, sideBarGeo, mats.steelDark, 0, frameH - 0.08, sz);
    });

    // Back diagonal brace bars
    const backTieGeo = new THREE.BoxGeometry(0.1, 0.12, frameW - 0.16);
    addMesh(medRack, backTieGeo, mats.steelDark, frameD / 2 - 0.08, 0.4, 0);
    addMesh(medRack, backTieGeo, mats.steelDark, frameD / 2 - 0.08, 3.2, 0);

    // 4 Tiers stocked with textured wall balls & slam balls
    const ballGeo = new THREE.SphereGeometry(1, 22, 16);
    const ballMats = {
      slam30: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#1c1f24', '#dc2626', '30', false),
        roughness: 0.85,
        metalness: 0.05,
        bumpMap: rubberBump,
        bumpScale: 0.025
      }),
      slam25: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#1d2025', '#ea580c', '25', false),
        roughness: 0.85,
        metalness: 0.05,
        bumpMap: rubberBump,
        bumpScale: 0.025
      }),
      wall20: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#23272e', '#d4a22a', '20', true),
        roughness: 0.65,
        metalness: 0.04,
        bumpMap: rubberBump,
        bumpScale: 0.015
      }),
      wall16: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#22272c', '#15803d', '16', true),
        roughness: 0.65,
        metalness: 0.04,
        bumpMap: rubberBump,
        bumpScale: 0.015
      }),
      wall14: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#252a30', '#2563eb', '14', true),
        roughness: 0.65,
        metalness: 0.04,
        bumpMap: rubberBump,
        bumpScale: 0.015
      }),
      med10: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#2d3741', '#14b8a6', '10', false),
        roughness: 0.72,
        metalness: 0.04,
        bumpMap: rubberBump,
        bumpScale: 0.018
      }),
      med8: new THREE.MeshStandardMaterial({
        map: createMedBallTexture('#2c333c', '#eab308', '8', false),
        roughness: 0.72,
        metalness: 0.04,
        bumpMap: rubberBump,
        bumpScale: 0.018
      })
    };

    const tierConfigs = [
      {
        y: 0.82,
        railSpan: 0.82,
        balls: [
          { z: -1.55, r: 0.56, mat: ballMats.slam30 },
          { z: 0.0, r: 0.54, mat: ballMats.slam30 },
          { z: 1.55, r: 0.52, mat: ballMats.slam25 }
        ]
      },
      {
        y: 2.25,
        railSpan: 0.86,
        balls: [
          { z: -1.55, r: 0.58, mat: ballMats.wall20 },
          { z: 0.0, r: 0.58, mat: ballMats.wall20 },
          { z: 1.55, r: 0.55, mat: ballMats.wall16 }
        ]
      },
      {
        y: 3.72,
        railSpan: 0.78,
        balls: [
          { z: -1.72, r: 0.52, mat: ballMats.wall16 },
          { z: -0.56, r: 0.52, mat: ballMats.wall14 },
          { z: 0.6, r: 0.5, mat: ballMats.wall14 },
          { z: 1.72, r: 0.48, mat: ballMats.med10 }
        ]
      },
      {
        y: 5.08,
        railSpan: 0.68,
        balls: [
          { z: -1.72, r: 0.46, mat: ballMats.med10 },
          { z: -0.58, r: 0.44, mat: ballMats.med10 },
          { z: 0.58, r: 0.41, mat: ballMats.med8 },
          { z: 1.72, r: 0.39, mat: ballMats.med8 }
        ]
      }
    ];

    tierConfigs.forEach((tier) => {
      // Side tier support bars
      [-frameW / 2 + 0.08, frameW / 2 - 0.08].forEach((sz) => {
        addMesh(medRack, sideBarGeo, mats.steelDark, 0, tier.y, sz);
      });
      // Front & rear tubular ball cradle rails
      const halfSpan = tier.railSpan / 2;
      addMesh(medRack, cradleRailGeo, mats.steelMid, -halfSpan, tier.y, 0, Math.PI / 2, 0, 0);
      addMesh(medRack, cradleRailGeo, mats.steelMid, halfSpan, tier.y, 0, Math.PI / 2, 0, 0);

      tier.balls.forEach((b, idx) => {
        // Compute exact seating height of sphere on parallel cradle rails
        const seatOffset = Math.sqrt(Math.max(0.01, b.r * b.r - halfSpan * halfSpan));
        const mesh = addMesh(
          medRack,
          ballGeo,
          b.mat,
          0,
          tier.y + 0.04 + seatOffset,
          b.z,
          0,
          Math.PI / 2 + (idx % 2 === 0 ? 0.14 : -0.14),
          0
        );
        mesh.scale.setScalar(b.r);
      });
    });
  }

  // =========================================================================
  // 5. WALL-MOUNTED OLYMPIC BARBELL RACK at x=110, z=-1 (brackets at z=-2.8, 0.8)
  // =========================================================================
  {
    const bbRack = new THREE.Group();
    bbRack.name = 'OlympicBarbellRack';
    group.add(bbRack);

    const rackZ = -1.0;
    const bracketZs = [-2.8, 0.8];
    const barHeights = [2.25, 3.35, 4.45, 5.55];

    // Laser-cut 4-level gun-rack wall bracket profile (ExtrudeGeometry in XY)
    const hookShape = new THREE.Shape();
    hookShape.moveTo(0, 1.6);
    hookShape.lineTo(0, 6.2);
    hookShape.lineTo(-0.34, 6.2);
    // Carve 4 curved J-hooks from top to bottom
    [...barHeights].reverse().forEach((hy) => {
      hookShape.lineTo(-0.34, hy + 0.3);
      hookShape.lineTo(-0.78, hy + 0.16);
      hookShape.lineTo(-0.78, hy - 0.04);
      hookShape.lineTo(-0.62, hy - 0.18);
      hookShape.lineTo(-0.42, hy - 0.18);
      hookShape.lineTo(-0.34, hy - 0.05);
      hookShape.lineTo(-0.34, hy - 0.42);
    });
    hookShape.lineTo(-0.34, 1.6);
    hookShape.closePath();

    const bracketGeo = new THREE.ExtrudeGeometry(hookShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2
    });
    bracketGeo.translate(0, 0, -0.04);

    const wallBackGeo = new THREE.BoxGeometry(0.16, 4.75, 0.34);
    const linerGeo = new THREE.BoxGeometry(0.24, 0.06, 0.1);
    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.08, 6);

    bracketZs.forEach((bz) => {
      const wallX = eastWallX(bz);
      const mountX = 110.72;
      // Laser-cut gun-rack hook plate
      addMesh(bbRack, bracketGeo, mats.steelDark, mountX, 0, bz);
      // Heavy wall-anchor spine extending cleanly to east wall
      const extLen = Math.max(0.25, wallX - mountX + 0.08);
      addMesh(
        bbRack,
        new THREE.BoxGeometry(extLen, 4.75, 0.32),
        mats.steelDark,
        mountX + extLen / 2,
        3.9,
        bz
      );
      addMesh(bbRack, wallBackGeo, mats.steelMid, mountX + 0.06, 3.9, bz);

      // Anchor bolts & UHMW protective hook liners
      [1.85, 3.9, 5.95].forEach((by) => {
        addMesh(bbRack, boltGeo, mats.bolt, mountX - 0.04, by, bz - 0.1, 0, 0, Math.PI / 2);
        addMesh(bbRack, boltGeo, mats.bolt, mountX - 0.04, by, bz + 0.1, 0, 0, Math.PI / 2);
      });
      barHeights.forEach((hy) => {
        addMesh(bbRack, linerGeo, mats.uhmw, mountX - 0.52, hy - 0.15, bz);
      });
    });

    // 4 Full-Size 7.2 ft Olympic Barbells
    const shaftGeo = new THREE.CylinderGeometry(0.052, 0.052, 4.32, 16);
    const gripRingGeo = new THREE.CylinderGeometry(0.0545, 0.0545, 0.04, 16);
    const collarGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.11, 20);
    const bushingGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.065, 18);
    const sleeveGeo = new THREE.CylinderGeometry(0.086, 0.086, 1.34, 20);
    const endCapGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.035, 16);

    barHeights.forEach((hy, idx) => {
      const bar = new THREE.Group();
      bar.position.set(110.2, hy - 0.06, rackZ);

      // Mix 3 chrome knurled bars + 1 matte black cerakote bar for authentic gym variety
      const shaftMat = idx === 1 ? mats.blackCerakote : mats.chromeKnurl;
      addMesh(bar, shaftGeo, shaftMat, 0, 0, 0, Math.PI / 2, 0, 0);

      // Knurl grip alignment rings (IPF/IWF marks)
      [-1.34, 1.34].forEach((gz) => {
        addMesh(bar, gripRingGeo, mats.steelDark, 0, 0, gz, Math.PI / 2, 0, 0);
      });

      // Both Olympic sleeve ends (total length = 7.22 ft)
      [-1, 1].forEach((dir) => {
        addMesh(bar, collarGeo, mats.chrome, 0, 0, dir * 2.21, Math.PI / 2, 0, 0);
        addMesh(bar, bushingGeo, mats.bronze, 0, 0, dir * 2.29, Math.PI / 2, 0, 0);
        addMesh(bar, sleeveGeo, mats.chrome, 0, 0, dir * 2.94, Math.PI / 2, 0, 0);
        addMesh(bar, endCapGeo, mats.steelDark, 0, 0, dir * 3.61, Math.PI / 2, 0, 0);
      });

      bbRack.add(bar);
    });
  }

  // =========================================================================
  // 6. WALL-MOUNTED BUMPER PLATE RACKS along east wall for PLATE_SETS (z = 5 + i*3.9)
  // =========================================================================
  {
    const plateRacks = new THREE.Group();
    plateRacks.name = 'WallBumperPlateRacks';
    group.add(plateRacks);

    const channelGeo = new THREE.BoxGeometry(0.24, 5.15, 0.44);
    const channelFootGeo = new THREE.BoxGeometry(0.62, 0.06, 0.72);
    const hornGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.62, 16);
    const hornBaseGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.09, 16);
    const hornCapGeo = new THREE.CylinderGeometry(0.084, 0.084, 0.06, 14);
    const signFrameGeo = new THREE.BoxGeometry(0.06, 0.78, 1.56);

    PLATE_SETS.forEach((set, idx) => {
      const rz = 5.0 + idx * 3.9;
      const wallX = eastWallX(rz);
      const spineX = 110.75;

      // Heavy vertical steel wall channel & floor anchor baseplate
      addMesh(plateRacks, channelGeo, mats.steelDark, spineX, 2.575, rz);
      addMesh(plateRacks, channelFootGeo, mats.steelDark, spineX - 0.08, 0.03, rz);

      // Wall anchor extension spanning cleanly to east wall
      const extLen = Math.max(0.22, wallX - spineX + 0.06);
      addMesh(
        plateRacks,
        new THREE.BoxGeometry(extLen, 5.05, 0.36),
        mats.steelDark,
        spineX + extLen / 2,
        2.55,
        rz
      );

      // Dual chrome storage horns at y=1.15 and y=3.0 (6 plates per horn)
      [1.15, 3.0].forEach((hy) => {
        const hornStart = spineX - 0.12;
        addMesh(plateRacks, hornBaseGeo, mats.rubberBlack, hornStart - 0.04, hy, rz, 0, 0, Math.PI / 2);
        addMesh(plateRacks, hornGeo, mats.chrome, hornStart - 0.81, hy, rz, 0, 0, Math.PI / 2);
        addMesh(plateRacks, hornCapGeo, mats.rubberBlack, hornStart - 1.62, hy, rz, 0, 0, Math.PI / 2);

        // Queue 6 sculpted bumper plates along each horn
        const gap = 0.01;
        for (let p = 0; p < 6; p++) {
          const px = hornStart - 0.1 - set.thickness / 2 - p * (set.thickness + gap);
          queuePlate(idx, px, hy, rz, 0, 0, Math.PI / 2);
        }
      });

      // Crisp high-res canvas wall sign ("45 lb", "35 lb", "25 lb", "10 lb") at y=4.55
      const signTex = createPlateSignTexture(set.weight, set.accent);
      const signFaceMat = new THREE.MeshStandardMaterial({
        map: signTex,
        metalness: 0.25,
        roughness: 0.38
      });
      const signMats = [
        mats.steelDark,
        signFaceMat, // -X face pointing toward gym
        mats.steelMid,
        mats.steelMid,
        mats.steelMid,
        mats.steelMid
      ];
      addMesh(plateRacks, signFrameGeo, signMats, spineX - 0.16, 4.55, rz);
    });
  }

  // =========================================================================
  // 7. STACKED SOFT PLYOMETRIC JUMP BOXES at PLYO_STACK (x=104.7, z=22.7)
  // =========================================================================
  {
    const plyoGroup = new THREE.Group();
    plyoGroup.name = 'PlyoBoxStack';
    plyoGroup.position.set(PLYO_STACK.x, 0, PLYO_STACK.z);
    group.add(plyoGroup);

    const topPadMat = new THREE.MeshStandardMaterial({
      map: createPlyoTopTexture(),
      metalness: 0.04,
      roughness: 0.78,
      bumpMap: rubberBump,
      bumpScale: 0.015
    });

    const handleLoopGeo = new THREE.TorusGeometry(0.18, 0.032, 8, 16, Math.PI);
    const velcroFlapGeo = new THREE.BoxGeometry(0.55, 0.26, 0.04);

    let currentY = 0;
    PLYO_STACK.boxes.forEach((box, idx) => {
      const h = box.inches / 12;
      const sideTex = createPlyoSideTexture(box.inches, box.color);
      const sideMat = new THREE.MeshStandardMaterial({
        map: sideTex,
        metalness: 0.05,
        roughness: 0.56,
        bumpMap: rubberBump,
        bumpScale: 0.008
      });

      const boxMats = [
        sideMat,   // +X
        sideMat,   // -X
        topPadMat, // +Y anti-slip top
        mats.rubberBlack, // -Y bottom
        sideMat,   // +Z
        sideMat    // -Z
      ];

      // Main vinyl-wrapped foam box
      const mainGeo = new THREE.BoxGeometry(box.width, h, box.depth);
      addMesh(plyoGroup, mainGeo, boxMats, 0, currentY + h / 2, 0);

      // Softened corner vinyl edge piping ribs (rounded vertical & horizontal edge cushions)
      const edgeR = 0.052;
      const vPipeGeo = new THREE.CylinderGeometry(edgeR, edgeR, h - 0.02, 10);
      const hxPipeGeo = new THREE.CylinderGeometry(edgeR, edgeR, box.width, 10);
      const hzPipeGeo = new THREE.CylinderGeometry(edgeR, edgeR, box.depth, 10);
      const hw = box.width / 2;
      const hd = box.depth / 2;

      [
        [-hw, -hd],
        [hw, -hd],
        [-hw, hd],
        [hw, hd]
      ].forEach(([cx, cz]) => {
        addMesh(plyoGroup, vPipeGeo, mats.uhmw, cx, currentY + h / 2, cz);
      });
      [currentY + edgeR, currentY + h - edgeR].forEach((ey) => {
        addMesh(plyoGroup, hxPipeGeo, mats.uhmw, 0, ey, -hd, 0, 0, Math.PI / 2);
        addMesh(plyoGroup, hxPipeGeo, mats.uhmw, 0, ey, hd, 0, 0, Math.PI / 2);
        addMesh(plyoGroup, hzPipeGeo, mats.uhmw, -hw, ey, 0, Math.PI / 2, 0, 0);
        addMesh(plyoGroup, hzPipeGeo, mats.uhmw, hw, ey, 0, Math.PI / 2, 0, 0);
      });

      // Sewn black nylon side grab handles on left (-X) and right (+X) sides
      [-1, 1].forEach((dir) => {
        addMesh(
          plyoGroup,
          handleLoopGeo,
          mats.strapBlack,
          dir * (hw + 0.008),
          currentY + h * 0.5,
          0,
          0,
          0,
          -dir * (Math.PI / 2)
        );
      });

      // Velcro linking flaps joining stacked boxes together
      if (idx > 0) {
        addMesh(plyoGroup, velcroFlapGeo, mats.strapBlack, -hw * 0.45, currentY, -hd - 0.01);
        addMesh(plyoGroup, velcroFlapGeo, mats.strapBlack, hw * 0.45, currentY, -hd - 0.01);
        addMesh(plyoGroup, velcroFlapGeo, mats.strapBlack, -hw - 0.01, currentY, 0, 0, Math.PI / 2, 0);
      }

      currentY += h;
    });
  }

  // =========================================================================
  // 8. WALL-MOUNTED ROLLED EXERCISE MAT RACK + UNROLLED MAT + KETTLEBELL
  //    at MAT_RACK (x=95, z=MAT_RACK.z, rotation.y=MAT_RACK.rotationY)
  // =========================================================================
  {
    const matZone = new THREE.Group();
    matZone.name = 'MatRackAndStretchZone';
    matZone.position.set(MAT_RACK.x, 0, MAT_RACK.z);
    matZone.rotation.y = MAT_RACK.rotationY;
    group.add(matZone);

    // Wall-mounted rack frame (local -Z projects into the gym away from south wall)
    const rackWidth = 7.4;
    const wallMountZ = -0.32;
    const bracketZs = [-3.25, 0, 3.25];
    const vertRailGeo = new THREE.BoxGeometry(0.18, 4.9, 0.16);
    const standoffGeo = new THREE.BoxGeometry(0.18, 4.8, 0.52);
    const shelfArmGeo = new THREE.BoxGeometry(0.14, 0.14, 1.72);
    const shelfBarGeo = new THREE.BoxGeometry(rackWidth, 0.11, 0.11);
    const frontLipGeo = new THREE.BoxGeometry(rackWidth, 0.2, 0.06);

    bracketZs.forEach((bx) => {
      addMesh(matZone, vertRailGeo, mats.steelDark, bx, 2.85, wallMountZ);
      // Rear wall anchor extension into south terracotta wall
      addMesh(matZone, standoffGeo, mats.steelDark, bx, 2.85, wallMountZ + 0.32);
      [1.85, 3.85].forEach((sy) => {
        addMesh(matZone, shelfArmGeo, mats.steelDark, bx, sy, wallMountZ - 0.86);
      });
    });

    // Two shelf tiers holding 5 (bottom) + 6 (top) ribbed rolled exercise mats
    const shelfSpecs = [
      { y: 1.85, count: 5 },
      { y: 3.85, count: 6 }
    ];

    const sageBodyMatrices = [];
    const slateBodyMatrices = [];
    const sageEndMatrices = [];
    const slateEndMatrices = [];
    const strapMatrices = [];

    const matRadius = 0.285;
    const matLength = 2.02;

    shelfSpecs.forEach((shelf, sIdx) => {
      // Shelf support rails & front retention lip
      addMesh(matZone, shelfBarGeo, mats.steelMid, 0, shelf.y + 0.06, wallMountZ - 0.42);
      addMesh(matZone, shelfBarGeo, mats.steelMid, 0, shelf.y + 0.06, wallMountZ - 1.36);
      addMesh(matZone, frontLipGeo, mats.steelDark, 0, shelf.y + 0.16, wallMountZ - 1.72);

      const usableW = rackWidth - 1.1;
      const step = usableW / (shelf.count - 1);
      const startX = -usableW / 2;

      for (let i = 0; i < shelf.count; i++) {
        const mx = startX + i * step;
        const my = shelf.y + 0.12 + matRadius;
        const mz = wallMountZ - 1.15;
        const isSage = (i + sIdx) % 2 === 0;

        // Cylinder oriented along local Z (rolled spiral ends facing gym)
        const mBody = makeMatrix(mx, my, mz, Math.PI / 2, 0, 0);
        const mFrontEnd = makeMatrix(mx, my, mz - matLength / 2 - 0.004, Math.PI / 2, 0, 0);
        const mBackEnd = makeMatrix(mx, my, mz + matLength / 2 + 0.004, Math.PI / 2, 0, 0);
        const mStrap = makeMatrix(mx, my, mz, Math.PI / 2, 0, 0);

        if (isSage) {
          sageBodyMatrices.push(mBody);
          sageEndMatrices.push(mFrontEnd, mBackEnd);
        } else {
          slateBodyMatrices.push(mBody);
          slateEndMatrices.push(mFrontEnd, mBackEnd);
        }
        strapMatrices.push(mStrap);
      }
    });

    const rolledMatGeo = new THREE.CylinderGeometry(matRadius, matRadius, matLength, 20, 1, true);
    const rolledEndGeo = new THREE.CylinderGeometry(matRadius, matRadius, 0.01, 20);
    const rolledStrapGeo = new THREE.CylinderGeometry(matRadius + 0.008, matRadius + 0.008, 0.1, 20);

    addInstanced(matZone, rolledMatGeo, mats.matSage, sageBodyMatrices);
    addInstanced(matZone, rolledMatGeo, mats.matSlate, slateBodyMatrices);
    addInstanced(matZone, rolledEndGeo, mats.matSageEnd, sageEndMatrices);
    addInstanced(matZone, rolledEndGeo, mats.matSlateEnd, slateEndMatrices);
    addInstanced(matZone, rolledStrapGeo, mats.strapBlack, strapMatrices);

    // 1 Unrolled Mat on the turf at local (matLocalX=-15.1, matLocalZ=-4.1) with curled far end
    {
      const unrolled = new THREE.Group();
      unrolled.position.set(MAT_RACK.matLocalX, 0.01, MAT_RACK.matLocalZ);
      unrolled.rotation.y = 0.08; // Slight natural placement angle

      const flatLen = 5.4;
      const matW = 2.15;
      const thick = 0.042;
      const curlR = 0.17;

      // Build continuous side cross-section: flat mat smoothly rolling into curled end
      const s = new THREE.Shape();
      s.moveTo(-flatLen / 2, 0);
      s.lineTo(flatLen / 2, 0);
      // Outer arc of curled end (bottom curving up and around)
      const cx = flatLen / 2;
      const cy = curlR;
      const segs = 18;
      const maxAng = Math.PI * 1.45;
      for (let i = 1; i <= segs; i++) {
        const a = -Math.PI / 2 + (i / segs) * maxAng;
        s.lineTo(cx + Math.cos(a) * curlR, cy + Math.sin(a) * curlR);
      }
      // Inner arc returning back along top surface of mat
      const innerR = curlR - thick;
      for (let i = segs; i >= 0; i--) {
        const a = -Math.PI / 2 + (i / segs) * maxAng;
        s.lineTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
      }
      s.lineTo(-flatLen / 2, thick);
      s.closePath();

      const unrolledGeo = new THREE.ExtrudeGeometry(s, {
        depth: matW,
        bevelEnabled: false
      });
      unrolledGeo.translate(0, 0, -matW / 2);
      addMesh(unrolled, unrolledGeo, mats.matSage, 0, 0, 0);
      matZone.add(unrolled);
    }

    // Sculpted Cast-Iron Kettlebell beside the mat at local (bellLocalX=-17.0, bellLocalZ=-5.8)
    {
      const kb = new THREE.Group();
      kb.position.set(MAT_RACK.bellLocalX, 0, MAT_RACK.bellLocalZ);
      kb.rotation.y = 0.42;

      // Flat bottom + beveled spherical cast-iron body via LatheGeometry
      const kbPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.21, 0.0),
        new THREE.Vector2(0.26, 0.05),
        new THREE.Vector2(0.32, 0.18),
        new THREE.Vector2(0.34, 0.34),
        new THREE.Vector2(0.31, 0.49),
        new THREE.Vector2(0.23, 0.6),
        new THREE.Vector2(0.14, 0.64),
        new THREE.Vector2(0.0, 0.65)
      ];
      const kbBodyGeo = new THREE.LatheGeometry(kbPts, 24);
      addMesh(kb, kbBodyGeo, mats.castIron, 0, 0, 0);

      // Ergonomic arched steel handle via TubeGeometry
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.2, 0.56, 0),
        new THREE.Vector3(-0.25, 0.76, 0),
        new THREE.Vector3(-0.19, 0.94, 0),
        new THREE.Vector3(0.0, 0.98, 0),
        new THREE.Vector3(0.19, 0.94, 0),
        new THREE.Vector3(0.25, 0.76, 0),
        new THREE.Vector3(0.2, 0.56, 0)
      ]);
      const kbHandleGeo = new THREE.TubeGeometry(handleCurve, 28, 0.052, 12, false);
      addMesh(kb, kbHandleGeo, mats.castIron, 0, 0, 0);

      // Subtle color-coded weight bands on handle horns (Cal Poly green = 24kg)
      const bandGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.06, 12);
      addMesh(kb, bandGeo, mats.calPolyGreen, -0.23, 0.68, 0, 0, 0, 0.25);
      addMesh(kb, bandGeo, mats.calPolyGreen, 0.23, 0.68, 0, 0, 0, -0.25);

      matZone.add(kb);

      // Upgrade kettlebell station with downloaded cast-iron kettlebell.glb (+ companion weight)
      if (DOWNLOADED_MODELS.kettlebell) {
        loadNormalizedGLB(DOWNLOADED_MODELS.kettlebell.url, 0.98)
          .then((kbModel) => {
            kbModel.traverse((child) => {
              if (!child.isMesh || !child.material) return;
              const list = Array.isArray(child.material) ? child.material : [child.material];
              list.forEach((m) => {
                m.metalness = 0.56;
                m.roughness = 0.5;
                if (metalNormal && !m.normalMap) {
                  m.normalMap = metalNormal;
                  m.normalScale = new THREE.Vector2(0.35, 0.35);
                }
              });
            });

            kbModel.position.set(MAT_RACK.bellLocalX, 0, MAT_RACK.bellLocalZ);
            kbModel.rotation.y = 0.42;
            matZone.add(kbModel);

            // Companion lighter kettlebell beside it
            const kbSmall = kbModel.clone(true);
            kbSmall.scale.setScalar(0.82);
            kbSmall.position.set(MAT_RACK.bellLocalX + 0.82, 0, MAT_RACK.bellLocalZ + 0.34);
            kbSmall.rotation.y = -0.35;
            matZone.add(kbSmall);

            kb.visible = false;
          })
          .catch(() => {});
      }
    }
  }

  // =========================================================================
  // 9. FREESTANDING OLYMPIC PLATE TREE at PLATE_TREE (x=13, z=27)
  // =========================================================================
  {
    const tree = new THREE.Group();
    tree.name = 'OlympicPlateTree';
    tree.position.set(PLATE_TREE.x, 0, PLATE_TREE.z);
    group.add(tree);

    // Heavy H-base with rubber feet
    const runnerGeo = new THREE.BoxGeometry(0.22, 0.18, 2.5);
    const crossGeo = new THREE.BoxGeometry(2.1, 0.18, 0.24);
    const footGeo = new THREE.BoxGeometry(0.28, 0.07, 0.3);
    const baseFlangeGeo = new THREE.BoxGeometry(0.6, 0.06, 0.6);

    addMesh(tree, runnerGeo, mats.steelDark, -0.95, 0.13, 0);
    addMesh(tree, runnerGeo, mats.steelDark, 0.95, 0.13, 0);
    addMesh(tree, crossGeo, mats.steelDark, 0, 0.13, 0);
    addMesh(tree, baseFlangeGeo, mats.steelMid, 0, 0.24, 0);

    [
      [-0.95, -1.12],
      [-0.95, 1.12],
      [0.95, -1.12],
      [0.95, 1.12]
    ].forEach(([fx, fz]) => {
      addMesh(tree, footGeo, mats.rubberGray, fx, 0.035, fz);
    });

    // Central steel column (4.5 ft tall)
    addMesh(tree, new THREE.BoxGeometry(0.28, 4.5, 0.28), mats.steelDark, 0, 2.42, 0);
    addMesh(tree, new THREE.BoxGeometry(0.32, 0.06, 0.32), mats.rubberGray, 0, 4.69, 0);

    // Optional vertical barbell storage sleeves welded to rear of H-base
    const sleeveHolderGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.72, 14);
    addMesh(tree, sleeveHolderGeo, mats.steelMid, -0.58, 0.54, 0.62);
    addMesh(tree, sleeveHolderGeo, mats.steelMid, 0.58, 0.54, 0.62);

    // 6 Angled chrome horns (3 left, 3 right) loaded with bumper plates
    const hornAngle = 0.08; // ~4.6 deg upward tilt
    const hornTiers = [
      { y: 1.05, len: 1.16, leftIdx: 0, rightIdx: 0, count: 3 }, // 45 lb
      { y: 2.52, len: 1.04, leftIdx: 1, rightIdx: 2, count: 3 }, // 35 lb & 25 lb
      { y: 3.78, len: 0.92, leftIdx: 3, rightIdx: 3, count: 4 }  // 10 lb
    ];

    const rubberStopGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.07, 14);
    const tipCapGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.05, 14);

    hornTiers.forEach((tier) => {
      const hornGeo = new THREE.CylinderGeometry(0.078, 0.078, tier.len, 16);
      [-1, 1].forEach((dir) => {
        const setIdx = dir < 0 ? tier.leftIdx : tier.rightIdx;
        const set = PLATE_SETS[setIdx];
        const tiltZ = dir * (Math.PI / 2 - hornAngle);
        const startX = dir * 0.14;
        const cx = startX + dir * (tier.len / 2) * Math.cos(hornAngle);
        const cy = tier.y + (tier.len / 2) * Math.sin(hornAngle);

        addMesh(tree, hornGeo, mats.chrome, cx, cy, 0, 0, 0, tiltZ);
        addMesh(
          tree,
          rubberStopGeo,
          mats.rubberBlack,
          startX + dir * 0.04,
          tier.y + 0.005,
          0,
          0,
          0,
          tiltZ
        );
        addMesh(
          tree,
          tipCapGeo,
          mats.rubberBlack,
          startX + dir * tier.len * Math.cos(hornAngle),
          tier.y + tier.len * Math.sin(hornAngle),
          0,
          0,
          0,
          tiltZ
        );

        // Queue bumper plates onto this angled horn (in world coordinates)
        for (let p = 0; p < tier.count; p++) {
          const dist = 0.09 + set.thickness / 2 + p * (set.thickness + 0.012);
          const wx = PLATE_TREE.x + startX + dir * dist * Math.cos(hornAngle);
          const wy = tier.y + dist * Math.sin(hornAngle);
          queuePlate(setIdx, wx, wy, PLATE_TREE.z, 0, 0, tiltZ);
        }
      });
    });
  }

  // =========================================================================
  // 10. HEAVY-DUTY PUSH SLED (PROWLER) on 35-yd sled lane at PUSH_SLED (x=11, z=37)
  // =========================================================================
  {
    const sled = new THREE.Group();
    sled.name = 'HeavyDutyPushSled';
    sled.position.set(PUSH_SLED.x, 0, PUSH_SLED.z);
    group.add(sled);

    // Powder-coated crimson steel skis with curved upturned front & rear tips
    const skiShape = new THREE.Shape();
    skiShape.moveTo(-1.35, 0.02);
    skiShape.lineTo(1.35, 0.02);
    skiShape.quadraticCurveTo(1.68, 0.02, 1.85, 0.28);
    skiShape.lineTo(1.78, 0.34);
    skiShape.quadraticCurveTo(1.6, 0.1, 1.32, 0.09);
    skiShape.lineTo(-1.32, 0.09);
    skiShape.quadraticCurveTo(-1.6, 0.1, -1.78, 0.34);
    skiShape.lineTo(-1.85, 0.28);
    skiShape.quadraticCurveTo(-1.68, 0.02, -1.35, 0.02);

    const skiGeo = new THREE.ExtrudeGeometry(skiShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2
    });
    // Orient skis lengthwise along Z (sled lane direction)
    skiGeo.translate(0, 0, -0.18);
    skiGeo.rotateY(Math.PI / 2);

    const wearPadGeo = new THREE.BoxGeometry(0.34, 0.025, 2.62);
    const skiRailGeo = new THREE.BoxGeometry(0.14, 0.18, 2.55);

    [-1.08, 1.08].forEach((sx) => {
      addMesh(sled, skiGeo, mats.crimsonSled, sx, 0, 0);
      addMesh(sled, wearPadGeo, mats.uhmw, sx, 0.012, 0);
      addMesh(sled, skiRailGeo, mats.crimsonSled, sx, 0.18, 0);
    });

    // Heavy slotted steel cross-frame connecting the two skis
    const crossBeamGeo = new THREE.BoxGeometry(2.34, 0.22, 0.26);
    addMesh(sled, crossBeamGeo, mats.crimsonSled, 0, 0.24, -1.05);
    addMesh(sled, crossBeamGeo, mats.crimsonSled, 0, 0.24, 1.05);

    // Slotted center deck frame with traction ribs
    addMesh(sled, new THREE.BoxGeometry(0.96, 0.1, 2.18), mats.steelDark, 0, 0.24, 0);
    const slotGeo = new THREE.BoxGeometry(0.56, 0.02, 0.09);
    for (let sz = -0.82; sz <= 0.82; sz += 0.24) {
      if (Math.abs(sz) < 0.28) continue;
      addMesh(sled, slotGeo, mats.steelHole, 0, 0.295, sz);
    }

    // Harness tow D-ring brackets on front & rear crossbeams
    const towRingGeo = new THREE.TorusGeometry(0.11, 0.024, 8, 16);
    addMesh(sled, towRingGeo, mats.steelMid, 0, 0.24, 1.24, Math.PI / 2, 0, 0);
    addMesh(sled, towRingGeo, mats.steelMid, 0, 0.24, -1.24, Math.PI / 2, 0, 0);

    // Central chrome weight post loaded with two 45 lb bumper plates
    addMesh(sled, new THREE.CylinderGeometry(0.2, 0.24, 0.1, 16), mats.steelDark, 0, 0.34, 0);
    addMesh(sled, new THREE.CylinderGeometry(0.14, 0.14, 0.05, 16), mats.rubberBlack, 0, 0.4, 0);
    addMesh(sled, new THREE.CylinderGeometry(0.082, 0.082, 2.35, 18), mats.chrome, 0, 1.52, 0);
    addMesh(sled, new THREE.CylinderGeometry(0.086, 0.086, 0.06, 16), mats.rubberBlack, 0, 2.71, 0);

    // Queue two horizontal 45 lb bumper plates onto the sled weight post
    const plate45T = PLATE_SETS[0].thickness;
    queuePlate(0, PUSH_SLED.x, 0.43 + plate45T / 2, PUSH_SLED.z, 0, 0, 0);
    queuePlate(0, PUSH_SLED.x, 0.43 + plate45T * 1.5 + 0.015, PUSH_SLED.z, 0, 0, 0);

    // Removable upright push poles (mounted in rear receiver sockets, spare sockets at front)
    const socketGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.42, 14);
    const poleGeo = new THREE.CylinderGeometry(0.072, 0.072, 3.35, 14);
    const gripGeo = new THREE.CylinderGeometry(0.084, 0.084, 2.1, 16);
    const poleCapGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.06, 14);

    [-0.92, 0.92].forEach((px) => {
      // Rear active sockets with tall upright push poles
      addMesh(sled, socketGeo, mats.steelDark, px, 0.38, -1.05);
      addMesh(sled, poleGeo, mats.steelMid, px, 1.96, -1.05);
      addMesh(sled, gripGeo, mats.rubberBlack, px, 2.38, -1.05);
      addMesh(sled, poleCapGeo, mats.crimsonSled, px, 3.64, -1.05);

      // Front spare sockets + low-push drive handle bar
      addMesh(sled, socketGeo, mats.steelDark, px, 0.38, 1.05);
      addMesh(sled, new THREE.CylinderGeometry(0.064, 0.064, 0.74, 12), mats.steelDark, px, 0.65, 1.05);
    });
    // Low-drive horizontal handle crossbar at front (+Z)
    addMesh(
      sled,
      new THREE.CylinderGeometry(0.062, 0.062, 1.92, 14),
      mats.rubberBlack,
      0,
      1.02,
      1.05,
      0,
      0,
      Math.PI / 2
    );
  }

  // =========================================================================
  // BATCHED INSTANCED BUMPER PLATES (All wall racks + plate tree + push sled)
  // =========================================================================
  {
    const platesGroup = new THREE.Group();
    platesGroup.name = 'InstancedBumperPlates';
    group.add(platesGroup);

    PLATE_SETS.forEach((set, idx) => {
      const matrices = plateInstancesByIdx[idx];
      if (!matrices.length) return;

      // 1. Sculpted rubber plate body (beveled rim + recessed face)
      const bodyGeo = createBumperPlateGeometry(set.radius, set.thickness);
      addInstanced(platesGroup, bodyGeo, mats.rubberBlack, matrices);

      // 2. Machined steel center hub
      const hubGeo = new THREE.CylinderGeometry(0.148, 0.148, set.thickness * 0.88, 18);
      addInstanced(platesGroup, hubGeo, mats.stainless, matrices);

      // 3. Subtle IWF accent stripe around outer rim + recessed color ring
      const accentMat = new THREE.MeshStandardMaterial({
        color: set.accent,
        metalness: 0.12,
        roughness: 0.48
      });
      const rimStripeGeo = new THREE.CylinderGeometry(
        set.radius + 0.004,
        set.radius + 0.004,
        set.thickness * 0.22,
        28,
        1,
        true
      );
      addInstanced(platesGroup, rimStripeGeo, accentMat, matrices);

      // Crisp IWF color accent rings on both recessed faces of every plate
      const ht = set.thickness / 2;
      const recess = Math.min(0.024, set.thickness * 0.16);
      const faceY = ht - recess + 0.004;
      const faceRingTopGeo = new THREE.RingGeometry(set.radius * 0.56, set.radius * 0.65, 28);
      faceRingTopGeo.rotateX(-Math.PI / 2);
      faceRingTopGeo.translate(0, faceY, 0);
      addInstanced(platesGroup, faceRingTopGeo, accentMat, matrices);

      const faceRingBotGeo = new THREE.RingGeometry(set.radius * 0.56, set.radius * 0.65, 28);
      faceRingBotGeo.rotateX(Math.PI / 2);
      faceRingBotGeo.translate(0, -faceY, 0);
      addInstanced(platesGroup, faceRingBotGeo, accentMat, matrices);
    });
  }

  // =========================================================================
  // 11. EXTRA OUTDOOR GYM REALISM NEAR ENTRY DOOR (x=100.5, z=-46.5)
  //     Stainless outdoor hydration / bottle filler + compact gym wipe dispenser
  // =========================================================================
  {
    const amenity = new THREE.Group();
    amenity.name = 'HydrationAndWipeStation';
    group.add(amenity);

    // 11a. Stainless Outdoor Hydration / Water-Bottle Filler Station
    const hx = 100.0;
    const hz = -46.55;
    const wallZ = northWallZ(hx);
    const hydro = new THREE.Group();
    hydro.position.set(hx, 0, hz);

    // Heavy bolted stainless steel base flange & main column housing
    addMesh(hydro, new THREE.BoxGeometry(1.52, 0.08, 1.2), mats.steelDark, 0, 0.04, 0);
    addMesh(hydro, new THREE.BoxGeometry(1.36, 4.78, 0.96), mats.stainless, 0, 2.43, 0);
    // Wall tie-back housing extending cleanly to north concrete wall
    const wallGap = Math.max(0.15, Math.abs(hz - wallZ) - 0.42);
    addMesh(hydro, new THREE.BoxGeometry(1.22, 4.65, wallGap + 0.2), mats.steelDark, 0, 2.38, -0.48 - wallGap / 2);

    // Cal Poly green top crown cap
    addMesh(hydro, new THREE.BoxGeometry(1.42, 0.16, 1.02), mats.calPolyGreen, 0, 4.88, 0);

    // Upper recessed bottle-filler alcove (facing +Z into gym)
    const panelTex = createHydrationPanelTexture();
    const panelMat = new THREE.MeshStandardMaterial({
      map: panelTex,
      metalness: 0.25,
      roughness: 0.35
    });
    addMesh(hydro, new THREE.BoxGeometry(1.06, 1.48, 0.08), mats.steelDark, 0, 3.68, 0.46);
    addMesh(hydro, new THREE.PlaneGeometry(0.94, 1.38), panelMat, 0, 3.68, 0.505);
    // Bottle-filler alcove canopy & dispensing nozzle + drain grate
    addMesh(hydro, new THREE.BoxGeometry(1.08, 0.14, 0.42), mats.stainless, 0, 4.38, 0.64);
    addMesh(hydro, new THREE.CylinderGeometry(0.045, 0.035, 0.18, 12), mats.chrome, 0, 4.24, 0.72);
    addMesh(hydro, new THREE.BoxGeometry(1.08, 0.12, 0.46), mats.stainless, 0, 2.94, 0.66);
    addMesh(hydro, new THREE.BoxGeometry(0.86, 0.025, 0.32), mats.steelMid, 0, 3.01, 0.68);

    // Lower ADA drinking fountain basin projecting forward
    addMesh(hydro, new THREE.BoxGeometry(1.18, 0.34, 0.82), mats.stainless, 0, 2.26, 0.62);
    addMesh(hydro, new THREE.CylinderGeometry(0.36, 0.28, 0.14, 18), mats.steelMid, 0, 2.41, 0.72);
    addMesh(hydro, new THREE.CylinderGeometry(0.032, 0.04, 0.16, 10), mats.chrome, 0, 2.52, 0.56, 0.35, 0, 0);
    // Stainless push-bar actuator
    addMesh(hydro, new THREE.BoxGeometry(0.74, 0.14, 0.08), mats.chrome, 0, 2.24, 1.05);

    amenity.add(hydro);

    // 11b. Compact Gym Wipe / Towel Dispenser beside hydration station
    const wx = 101.55;
    const wz = -46.5;
    const wipes = new THREE.Group();
    wipes.position.set(wx, 0, wz);

    // Weighted rubber base ring + stainless body cylinder
    addMesh(wipes, new THREE.CylinderGeometry(0.46, 0.48, 0.1, 20), mats.rubberBlack, 0, 0.05, 0);
    addMesh(wipes, new THREE.CylinderGeometry(0.42, 0.44, 2.86, 20), mats.stainless, 0, 1.53, 0);

    // Cal Poly green wrap graphics panel on front (+Z)
    const wipeSignMat = new THREE.MeshStandardMaterial({
      map: createWipeSignTexture(),
      metalness: 0.2,
      roughness: 0.42
    });
    const labelArcGeo = new THREE.CylinderGeometry(0.432, 0.436, 0.88, 18, 1, true, -Math.PI / 3, (Math.PI * 2) / 3);
    addMesh(wipes, labelArcGeo, wipeSignMat, 0, 2.15, 0);

    // Recessed waste disposal slot
    addMesh(wipes, new THREE.BoxGeometry(0.36, 0.28, 0.12), mats.steelHole, 0, 1.25, 0.39);
    addMesh(wipes, new THREE.BoxGeometry(0.42, 0.05, 0.14), mats.steelDark, 0, 1.4, 0.4);

    // Domed brushed steel lid + dispensing nozzle + peeking wipe tab
    addMesh(wipes, new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.stainless, 0, 2.95, 0);
    addMesh(wipes, new THREE.CylinderGeometry(0.08, 0.1, 0.08, 12), mats.rubberBlack, 0, 3.37, 0);
    addMesh(
      wipes,
      new THREE.PlaneGeometry(0.14, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xf6f8fa, roughness: 0.9, side: THREE.DoubleSide }),
      0,
      3.46,
      0.03,
      0.3,
      0.2,
      0
    );

    amenity.add(wipes);
  }

  return { group };
}
