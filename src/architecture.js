import * as THREE from 'three';
import { ROOFTOP_POLY, CAP_HEIGHT, YARD_MARKS } from './layout.js';

const SLAB_DEPTH = 10.75;
const SLAB_TOP_Y = -0.04;
const RAILING_HEIGHT = 5.56;
const RAILING_EDGES = [2, 5, 6, 7, 8, 9, 10];
const CONCRETE_WALL_EDGES = [0, 1];
const TERRACOTTA_WALL_EDGES = [3, 4];

// Apply triplanar world-scale UVs (in feet) to a BoxGeometry so tiled procedural
// textures (configured in world-unit repeat rates in textures.js) never stretch.
function makeWorldBoxGeometry(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, x, z);
    } else if (nx > 0.5) {
      uv.setXY(i, z, y);
    } else {
      uv.setXY(i, x, y);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function makePolygonShape(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  return shape;
}

function getEdgeInfo(idx) {
  const [x0, z0] = ROOFTOP_POLY[idx];
  const [x1, z1] = ROOFTOP_POLY[(idx + 1) % ROOFTOP_POLY.length];
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const tx = dx / len;
  const tz = dz / len;
  // ROOFTOP_POLY is clockwise in XZ (+Y up), so (tz, -tx) points outward
  const nx = tz;
  const nz = -tx;
  const rotY = Math.atan2(-tz, tx);
  return { x0, z0, x1, z1, dx, dz, len, tx, tz, nx, nz, rotY };
}

// Create a group whose local +X runs along edge idx (0..len),
// local +Y is up, local +Z points inward onto the rooftop, and local -Z points outward.
function createEdgeGroup(idx) {
  const info = getEdgeInfo(idx);
  const g = new THREE.Group();
  g.position.set(info.x0, 0, info.z0);
  g.rotation.y = info.rotY;
  return { group: g, info };
}

// Exact 2D mitered offset of ROOFTOP_POLY along outward normal (d > 0 = outward, d < 0 = inward)
function offsetPolygon(points, d) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    let dx1 = curr[0] - prev[0];
    let dz1 = curr[1] - prev[1];
    const l1 = Math.hypot(dx1, dz1);
    dx1 /= l1;
    dz1 /= l1;
    const nx1 = dz1;
    const nz1 = -dx1;

    let dx2 = next[0] - curr[0];
    let dz2 = next[1] - curr[1];
    const l2 = Math.hypot(dx2, dz2);
    dx2 /= l2;
    dz2 /= l2;
    const nx2 = dz2;
    const nz2 = -dx2;

    const p1x = curr[0] + nx1 * d;
    const p1z = curr[1] + nz1 * d;
    const p2x = curr[0] + nx2 * d;
    const p2z = curr[1] + nz2 * d;

    const denom = dx1 * dz2 - dz1 * dx2;
    if (Math.abs(denom) < 1e-4) {
      out.push([p2x, p2z]);
    } else {
      const t = ((p2x - p1x) * dz2 - (p2z - p1z) * dx2) / denom;
      const ix = p1x + dx1 * t;
      const iz = p1z + dz1 * t;
      // Clamp extreme miter spikes
      const dist = Math.hypot(ix - curr[0], iz - curr[1]);
      if (dist > Math.abs(d) * 3.0) {
        const mx = (nx1 + nx2) * 0.5;
        const mz = (nz1 + nz2) * 0.5;
        const ml = Math.hypot(mx, mz) || 1;
        out.push([curr[0] + (mx / ml) * d, curr[1] + (mz / ml) * d]);
      } else {
        out.push([ix, iz]);
      }
    }
  }
  return out;
}

// Create a crisp athletic stencil number texture for turf yardage markings
function createYardNumberTexture(numStr) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.save();
  ctx.font = '800 132px "Arial Black", "Impact", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(246, 248, 244, 0.94)';
  ctx.fillText(numStr, 128, 102);

  // Subtle stencil break line for authentic field-paint look
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 96, 256, 3);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Architectural sign texture ("ROOFTOP FITNESS")
function createEntrySignTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');

  // Cal Poly Forest Green background with gold accent bar
  ctx.fillStyle = '#154734';
  ctx.fillRect(0, 0, 512, 192);

  ctx.fillStyle = '#bd8b13';
  ctx.fillRect(0, 0, 14, 192);
  ctx.fillRect(28, 126, 456, 4);

  ctx.strokeStyle = 'rgba(243, 188, 116, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#f8f6f0';
  ctx.font = '700 44px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ROOFTOP FITNESS', 36, 76);

  ctx.fillStyle = '#f3bc74';
  ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
  ctx.fillText('CAL POLY REC CENTER  ·  BLDG 43', 38, 154);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Caution hazard stripe texture for bare roof mode
function createHazardStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4a017';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1f2124';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 26, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Utility door warning plaque for bare roof mode
function createRoofAccessSignTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e0d5';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(8, 8, 240, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAUTION', 128, 35);
  ctx.fillStyle = '#1e2226';
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('ROOF ACCESS ONLY', 128, 76);
  ctx.font = '600 14px Arial, sans-serif';
  ctx.fillText('AUTHORIZED PERSONNEL', 128, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Deterministic fast PRNG for crisp architectural surface textures
function makePrng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seamless natural outdoor athletic FieldTurf albedo + fine synthetic fiber bump
// (no muddy dirt clods, no hard stripes, ~9.1 ft seamless tile on world-unit ShapeGeometry)
function createSyntheticTurfTextures() {
  const albedo = document.createElement('canvas');
  const bump = document.createElement('canvas');
  albedo.width = bump.width = 512;
  albedo.height = bump.height = 512;
  const ctx = albedo.getContext('2d');
  const bctx = bump.getContext('2d');
  const rand = makePrng(4309);

  // Soft seamless cosine mowing-sheen blend (#6b7f55 <-> #73885c): warm sun-lit California sage-olive turf
  for (let y = 0; y < 512; y++) {
    const wave = 0.5 + 0.5 * Math.cos((y / 512) * Math.PI * 2);
    const r = Math.round(107 + wave * 8);
    const g = Math.round(127 + wave * 9);
    const b = Math.round(85 + wave * 7);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 512, 1);
  }
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Helper to wrap tiny strokes seamlessly across 512x512 tile boundaries
  const drawWrapped = (targetCtx, x, y, w, h) => {
    targetCtx.fillRect(x, y, w, h);
    if (x + w > 512) targetCtx.fillRect(x - 512, y, w, h);
    if (y + h > 512) targetCtx.fillRect(x, y - 512, w, h);
  };

  // Fine micro-grain synthetic grass fibers + warm sun-dried blade specks + tiny rubber infill
  for (let i = 0; i < 52000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = rand();
    if (r < 0.045) {
      ctx.fillStyle = 'rgba(42, 46, 38, 0.48)';
      drawWrapped(ctx, x, y, 1.4, 1.4);
      bctx.fillStyle = '#5c5c5c';
      drawWrapped(bctx, x, y, 1.4, 1.4);
    } else if (r < 0.11) {
      // Subtle warm sun-bleached thatch / dry-blade specks for realistic outdoor turf
      const d = Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgba(${142 + d},${143 + d},${102 + Math.floor(d * 0.7)},0.55)`;
      drawWrapped(ctx, x, y, 1.0, 2.2);
      bctx.fillStyle = '#929292';
      drawWrapped(bctx, x, y, 1.0, 2.2);
    } else {
      const wave = 0.5 + 0.5 * Math.cos((y / 512) * Math.PI * 2);
      const d = Math.floor((rand() - 0.5) * 18);
      const R = Math.max(40, Math.min(255, 107 + Math.round(wave * 8) + Math.floor(d * 0.75)));
      const G = Math.max(55, Math.min(255, 127 + Math.round(wave * 9) + d));
      const B = Math.max(35, Math.min(255, 85 + Math.round(wave * 7) + Math.floor(d * 0.65)));
      ctx.fillStyle = `rgba(${R},${G},${B},0.72)`;
      const fw = 0.9 + rand() * 1.1;
      const fh = 1.6 + rand() * 2.4;
      drawWrapped(ctx, x, y, fw, fh);

      const bv = Math.floor(114 + rand() * 34);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      drawWrapped(bctx, x, y, fw, fh);
    }
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.11, 0.11); // ~9.1 ft per tile
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.11, 0.11);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

// Rich warm terracotta clay accent stucco (#a95c48) for Building 43 gym walls
function createArchitecturalClayTextures() {
  const albedo = document.createElement('canvas');
  const bump = document.createElement('canvas');
  albedo.width = bump.width = 512;
  albedo.height = bump.height = 512;
  const ctx = albedo.getContext('2d');
  const bctx = bump.getContext('2d');
  const rand = makePrng(4317);

  ctx.fillStyle = '#a95c48';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Subtle architectural panel control joints
  ctx.strokeStyle = 'rgba(90, 44, 34, 0.22)';
  ctx.lineWidth = 2;
  bctx.strokeStyle = '#626262';
  bctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(512, y);
    bctx.stroke();
  }
  for (let x = 0; x < 512; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Fine uniform sand-float stucco micro-grain
  for (let i = 0; i < 24000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const d = Math.floor((rand() - 0.5) * 16);
    ctx.fillStyle = `rgba(${169 + d},${92 + Math.floor(d * 0.65)},${72 + Math.floor(d * 0.55)},0.44)`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 128 + d * 2;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.1, 0.1);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.1, 0.1);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

// Warm golden California sandstone stucco & architectural concrete (#d6c4a8)
function createArchitecturalConcreteTextures() {
  const albedo = document.createElement('canvas');
  const bump = document.createElement('canvas');
  albedo.width = bump.width = 512;
  albedo.height = bump.height = 512;
  const ctx = albedo.getContext('2d');
  const bctx = bump.getContext('2d');
  const rand = makePrng(4323);

  ctx.fillStyle = '#d6c4a8';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Subtle architectural expansion/panel reveals
  ctx.strokeStyle = 'rgba(124, 104, 80, 0.2)';
  ctx.lineWidth = 2;
  bctx.strokeStyle = '#646464';
  bctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(512, y);
    bctx.stroke();
  }
  for (let x = 0; x < 512; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Fine smooth warm sandstone/mineral stucco speckle
  for (let i = 0; i < 22000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const d = Math.floor((rand() - 0.5) * 14);
    ctx.fillStyle = `rgba(${214 + d},${196 + Math.floor(d * 0.9)},${168 + Math.floor(d * 0.8)},0.44)`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 128 + d * 2;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.12, 0.12);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.12, 0.12);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

// Deck drain slotted grate texture
function createDrainGrateTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7e868d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#1f2428';
  for (let y = 12; y < 118; y += 16) {
    ctx.fillRect(12, y, 44, 7);
    ctx.fillRect(72, y, 44, 7);
  }
  ctx.strokeStyle = '#aeb6bd';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 122);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Helper to create a curved barrel-vaulted standing-seam roof section along local Z
function createBarrelVaultRoof(spanX, lengthZ, riseY, roofMat, ribMat, glassMat, mullionMat) {
  const vaultGroup = new THREE.Group();
  const halfSpan = spanX / 2;
  const segments = 24;
  const thickness = 0.7;

  // Extruded arched roof shell
  const archShape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -halfSpan + t * spanX;
    const y = Math.sin(t * Math.PI) * riseY;
    if (i === 0) archShape.moveTo(x, y);
    else archShape.lineTo(x, y);
  }
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const x = -halfSpan + t * spanX;
    const y = Math.sin(t * Math.PI) * riseY - thickness;
    archShape.lineTo(x, y);
  }
  archShape.closePath();

  const shellGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: lengthZ,
    bevelEnabled: false,
    curveSegments: 16
  });
  shellGeo.translate(0, 0, -lengthZ / 2);
  const shell = new THREE.Mesh(shellGeo, roofMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  vaultGroup.add(shell);

  // Standing-seam raised ribs spaced along Z
  const ribSpacing = 5.0;
  const ribCount = Math.floor(lengthZ / ribSpacing);
  const ribShape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -halfSpan + t * spanX;
    const y = Math.sin(t * Math.PI) * riseY + 0.16;
    if (i === 0) ribShape.moveTo(x, y);
    else ribShape.lineTo(x, y);
  }
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const x = -halfSpan + t * spanX;
    const y = Math.sin(t * Math.PI) * riseY - 0.05;
    ribShape.lineTo(x, y);
  }
  ribShape.closePath();

  const singleRibGeo = new THREE.ExtrudeGeometry(ribShape, {
    depth: 0.14,
    bevelEnabled: false
  });
  const ribInst = new THREE.InstancedMesh(singleRibGeo, ribMat, ribCount + 1);
  const dummy = new THREE.Object3D();
  for (let i = 0; i <= ribCount; i++) {
    const z = -lengthZ / 2 + (i / ribCount) * (lengthZ - 0.16);
    dummy.position.set(0, 0, z);
    dummy.updateMatrix();
    ribInst.setMatrixAt(i, dummy.matrix);
  }
  ribInst.castShadow = false;
  ribInst.receiveShadow = true;
  vaultGroup.add(ribInst);

  // Curved end-wall lunette glazing + vertical mullions at both Z ends
  const lunetteShape = new THREE.Shape();
  lunetteShape.moveTo(-halfSpan + 0.5, 0);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -halfSpan + 0.5 + t * (spanX - 1.0);
    const y = Math.sin(t * Math.PI) * (riseY - thickness * 0.9);
    lunetteShape.lineTo(x, Math.max(0, y));
  }
  lunetteShape.lineTo(halfSpan - 0.5, 0);
  lunetteShape.closePath();

  const lunetteGeo = new THREE.ShapeGeometry(lunetteShape);
  [-lengthZ / 2 + 0.6, lengthZ / 2 - 0.6].forEach((endZ) => {
    const glass = new THREE.Mesh(lunetteGeo, glassMat);
    glass.position.z = endZ;
    vaultGroup.add(glass);

    // Vertical mullions across the lunette
    const mCount = Math.max(3, Math.floor(spanX / 7));
    for (let m = 1; m < mCount; m++) {
      const t = m / mCount;
      const mx = -halfSpan + t * spanX;
      const mh = Math.sin(t * Math.PI) * (riseY - thickness * 0.85);
      if (mh > 0.6) {
        const mullion = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, mh, 0.24),
          mullionMat
        );
        mullion.position.set(mx, mh / 2, endZ);
        vaultGroup.add(mullion);
      }
    }
  });

  return vaultGroup;
}

export function createArchitecture(textures) {
  const group = new THREE.Group();
  group.name = 'architectureRoot';

  const proposedGroup = new THREE.Group();
  proposedGroup.name = 'proposedArchitecture';

  const bareRoofGroup = new THREE.Group();
  bareRoofGroup.name = 'bareRoofArchitecture';

  // Clean architectural surfaces tailored to real Cal Poly Building 43 (CannonDesign LEED Gold)
  const fieldTurf = createSyntheticTurfTextures();
  const mutedClay = createArchitecturalClayTextures();
  const cleanConcrete = createArchitecturalConcreteTextures();

  // --- Shared PBR Materials ---
  const makeSurfaceMat = ({
    color = 0xffffff,
    map,
    bumpMap,
    normalMap,
    roughnessMap,
    bumpScale = 0.04,
    normalScale = 0.25,
    roughness = 0.88,
    metalness = 0.04
  }) => {
    const opts = { color, map, roughness, metalness };
    if (normalMap) {
      opts.normalMap = normalMap;
      opts.normalScale = new THREE.Vector2(normalScale, normalScale);
    } else if (bumpMap) {
      opts.bumpMap = bumpMap;
      opts.bumpScale = bumpScale;
    }
    if (roughnessMap) {
      opts.roughnessMap = roughnessMap;
      opts.roughness = Math.max(roughness, 0.9);
    }
    return new THREE.MeshStandardMaterial(opts);
  };

  // Warm golden California sandstone stucco & light architectural concrete
  const concreteWallMat = makeSurfaceMat({
    color: 0xfbf4e8,
    map: cleanConcrete.map,
    bumpMap: cleanConcrete.bumpMap,
    bumpScale: 0.035,
    roughness: 0.87,
    metalness: 0.02
  });

  const slabConcreteMat = makeSurfaceMat({
    color: 0xeee1cb,
    map: cleanConcrete.map,
    bumpMap: cleanConcrete.bumpMap,
    bumpScale: 0.045,
    roughness: 0.89,
    metalness: 0.03
  });

  const copingMat = makeSurfaceMat({
    color: 0xfff8ec,
    map: cleanConcrete.map,
    bumpMap: cleanConcrete.bumpMap,
    bumpScale: 0.03,
    roughness: 0.84,
    metalness: 0.03
  });

  // Rich warm terracotta clay accent (#a95c48) for Edges 3 & 4 gym walls
  const terracottaMat = makeSurfaceMat({
    color: 0xffffff,
    map: mutedClay.map,
    bumpMap: mutedClay.bumpMap,
    bumpScale: 0.04,
    roughness: 0.86,
    metalness: 0.02
  });

  // Main Building 43 warm golden California sandstone stucco (#d6c4a8)
  const stuccoWarmMat = makeSurfaceMat({
    color: 0xffffff,
    map: cleanConcrete.map,
    bumpMap: cleanConcrete.bumpMap,
    bumpScale: 0.035,
    roughness: 0.87,
    metalness: 0.02
  });

  // Deeper warm golden sandstone (#cbb696) for Building 43 podium & upper accents
  const podiumSandstoneMat = makeSurfaceMat({
    color: 0xf4e6ce,
    map: cleanConcrete.map,
    bumpMap: cleanConcrete.bumpMap,
    bumpScale: 0.04,
    roughness: 0.88,
    metalness: 0.02
  });

  // Brushed silver-gray architectural metal cladding panels (#bfc7cd)
  const metalCladdingMat = new THREE.MeshStandardMaterial({
    color: 0xbfc7cd,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.18, 0.18),
    metalness: 0.62,
    roughness: 0.36
  });

  // Dark charcoal/bronze window mullions (#343a3e) for Building 43 upper curtain walls
  const darkMullionMat = new THREE.MeshStandardMaterial({
    color: 0x343a3e,
    metalness: 0.68,
    roughness: 0.36
  });

  const silverAluminumMat = new THREE.MeshStandardMaterial({
    color: 0xd3dae0,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.22, 0.22),
    metalness: 0.82,
    roughness: 0.26
  });

  const brushedStainlessMat = new THREE.MeshStandardMaterial({
    color: 0xdce2e8,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.18, 0.18),
    metalness: 0.9,
    roughness: 0.2
  });

  const darkAnodizedMat = new THREE.MeshStandardMaterial({
    color: 0x343a3e,
    metalness: 0.7,
    roughness: 0.34
  });

  const soffitDarkMat = new THREE.MeshStandardMaterial({
    color: 0x454a4f,
    metalness: 0.45,
    roughness: 0.55
  });

  // Bright-silver Kalzip standing-seam barrel-vault aluminum roof
  const standingSeamRoofMat = new THREE.MeshStandardMaterial({
    color: 0xc4ccd2,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.22, 0.22),
    metalness: 0.62,
    roughness: 0.35
  });

  const standingSeamRibMat = new THREE.MeshStandardMaterial({
    color: 0xa4aeb6,
    metalness: 0.68,
    roughness: 0.32
  });

  const clerestoryGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a495e,
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.76,
    reflectivity: 0.9,
    clearcoat: 0.8,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide
  });

  const interiorDarkMat = new THREE.MeshStandardMaterial({
    color: 0x222629,
    roughness: 0.92,
    metalness: 0.05
  });

  const interiorWarmGlowMat = new THREE.MeshStandardMaterial({
    color: 0xefe3ce,
    emissive: 0xffd59c,
    emissiveIntensity: 0.32,
    roughness: 0.85
  });

  const railingGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x99d1dc,
    roughness: 0.05,
    metalness: 0.06,
    transparent: true,
    opacity: 0.32,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  const doorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xa9cfd6,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
    reflectivity: 0.92,
    clearcoat: 1.0,
    envMapIntensity: 1.35,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  const turfMat = makeSurfaceMat({
    color: 0xffffff,
    map: fieldTurf.map,
    bumpMap: fieldTurf.bumpMap,
    bumpScale: 0.035,
    roughness: 0.92,
    metalness: 0.0
  });

  const bareRoofMat = makeSurfaceMat({
    color: 0xffffff,
    map: textures.bareRoofMap,
    bumpMap: textures.bareRoofBump,
    normalMap: textures.bareRoofNormal,
    roughnessMap: textures.bareRoofRoughness,
    bumpScale: 0.18,
    normalScale: 0.9,
    roughness: 0.95,
    metalness: 0.02
  });

  const paintLineMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6f2,
    roughness: 0.8,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const galvanizedMat = new THREE.MeshStandardMaterial({
    color: 0x9ca4ab,
    map: textures.metalMap || null,
    normalMap: textures.metalNormal || null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: textures.metalRoughness || null,
    metalness: 0.68,
    roughness: 0.44
  });

  const weatheredHvacMat = makeSurfaceMat({
    color: 0xc2beb4,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    normalMap: textures.concreteNormal,
    bumpScale: 0.03,
    normalScale: 0.3,
    metalness: 0.42,
    roughness: 0.56
  });

  const rubberPadMat = makeSurfaceMat({
    color: 0x303438,
    map: textures.rubberMap || null,
    bumpMap: textures.rubberBump,
    normalMap: textures.rubberNormal,
    bumpScale: 0.05,
    normalScale: 0.5,
    roughness: 0.88,
    metalness: 0.05
  });

  // =========================================================================
  // 1. SHARED BASE STRUCTURE (always visible in group)
  // =========================================================================

  // 1A. Extruded Rooftop Structural Slab beneath ROOFTOP_POLY (y=-10.75..y=-0.04)
  const rooftopShape = makePolygonShape(ROOFTOP_POLY);
  const slabGeo = new THREE.ExtrudeGeometry(rooftopShape, {
    depth: SLAB_DEPTH,
    bevelEnabled: false
  });
  const slabMesh = new THREE.Mesh(slabGeo, slabConcreteMat);
  slabMesh.rotation.x = -Math.PI / 2;
  slabMesh.position.y = SLAB_TOP_Y - SLAB_DEPTH;
  slabMesh.castShadow = true;
  slabMesh.receiveShadow = true;
  group.add(slabMesh);

  // 1B. Mitered Perimeter Concrete Coping Cap (y=-0.04..CAP_HEIGHT)
  const copingOuter = offsetPolygon(ROOFTOP_POLY, 0.52);
  const copingInner = offsetPolygon(ROOFTOP_POLY, -0.14);
  const copingShape = makePolygonShape(copingOuter);
  const copingHole = new THREE.Path();
  copingInner.forEach(([x, z], idx) => {
    if (idx === 0) copingHole.moveTo(x, -z);
    else copingHole.lineTo(x, -z);
  });
  copingHole.closePath();
  copingShape.holes.push(copingHole);

  const copingDepth = CAP_HEIGHT - SLAB_TOP_Y;
  const copingGeo = new THREE.ExtrudeGeometry(copingShape, {
    depth: copingDepth,
    bevelEnabled: false
  });
  const copingMesh = new THREE.Mesh(copingGeo, copingMat);
  copingMesh.rotation.x = -Math.PI / 2;
  copingMesh.position.y = SLAB_TOP_Y;
  copingMesh.castShadow = true;
  copingMesh.receiveShadow = true;
  group.add(copingMesh);

  // 1C. Exterior Parapet Fascia, Soffit Reveal, & Pool-Level Facade Articulation
  RAILING_EDGES.forEach((edgeIdx) => {
    const { group: eg, info } = createEdgeGroup(edgeIdx);
    const len = info.len;

    // Upper concrete fascia cornice projecting slightly outward
    const fascia = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.72, 1.25, 0.36),
      copingMat
    );
    fascia.position.set(len / 2, -0.68, -0.34);
    fascia.castShadow = true;
    fascia.receiveShadow = true;
    eg.add(fascia);

    // Anodized aluminum drip edge flashing beneath the fascia
    const dripEdge = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.76, 0.14, 0.42),
      darkAnodizedMat
    );
    dripEdge.position.set(len / 2, -1.34, -0.35);
    eg.add(dripEdge);

    // Recessed shadow soffit band
    const soffitReveal = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.4, 0.42, 0.18),
      soffitDarkMat
    );
    soffitReveal.position.set(len / 2, -1.62, -0.14);
    eg.add(soffitReveal);

    // Mid-height architectural spandrel band on pool-facing podium walls
    const midBand = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.5, 0.65, 0.24),
      copingMat
    );
    midBand.position.set(len / 2, -5.8, -0.22);
    midBand.receiveShadow = true;
    eg.add(midBand);

    // Structural concrete pilasters along longer pool-facing edges
    if (len > 12) {
      const bayCount = Math.max(2, Math.round(len / 20));
      for (let b = 0; b <= bayCount; b++) {
        const px = (b / bayCount) * len;
        const pilaster = new THREE.Mesh(
          makeWorldBoxGeometry(1.35, 9.4, 0.52),
          slabConcreteMat
        );
        pilaster.position.set(px, -6.05, -0.26);
        pilaster.castShadow = true;
        pilaster.receiveShadow = true;
        eg.add(pilaster);
      }

      // Recessed ground-floor Rec Center poolside windows/louvers on long edges
      if (len > 24) {
        const winBays = Math.floor(len / 20);
        for (let b = 0; b < winBays; b++) {
          const cx = ((b + 0.5) / winBays) * len;
          const bw = Math.min(11.5, (len / winBays) * 0.62);
          const backing = new THREE.Mesh(
            new THREE.BoxGeometry(bw, 4.2, 0.12),
            interiorDarkMat
          );
          backing.position.set(cx, -8.3, -0.06);
          eg.add(backing);

          const winGlass = new THREE.Mesh(
            new THREE.BoxGeometry(bw - 0.3, 3.9, 0.08),
            clerestoryGlassMat
          );
          winGlass.position.set(cx, -8.3, -0.14);
          eg.add(winGlass);

          const frameTop = new THREE.Mesh(
            new THREE.BoxGeometry(bw + 0.2, 0.22, 0.28),
            darkAnodizedMat
          );
          frameTop.position.set(cx, -6.15, -0.16);
          eg.add(frameTop);
        }
      }
    }

    group.add(eg);
  });

  // 1D. Edges 0 & 1: 10 ft tall Textured Architectural Concrete/Stucco Walls
  // Door opening sits along Edge 0 centered at x=105 -> local s=34.62, width=3.5 ft
  const DOOR_LOCAL_S = 34.62;
  const DOOR_OPEN_W = 3.7;
  const DOOR_OPEN_H = 7.4;
  const WALL_H_CONCRETE = 10.0;
  const WALL_THICK_CONCRETE = 1.15;

  // Edge 0 (North wall with doorway opening)
  {
    const { group: eg, info } = createEdgeGroup(0);
    const len = info.len;
    const leftEnd = DOOR_LOCAL_S - DOOR_OPEN_W / 2;
    const rightStart = DOOR_LOCAL_S + DOOR_OPEN_W / 2;
    const rightLen = len - rightStart + 0.6; // extend slightly into corner 1

    // Left wall segment
    const leftSeg = new THREE.Mesh(
      makeWorldBoxGeometry(leftEnd + 0.5, WALL_H_CONCRETE, WALL_THICK_CONCRETE),
      concreteWallMat
    );
    leftSeg.position.set((leftEnd - 0.5) / 2, WALL_H_CONCRETE / 2, -WALL_THICK_CONCRETE / 2);
    leftSeg.castShadow = true;
    leftSeg.receiveShadow = true;
    eg.add(leftSeg);

    // Right wall segment
    const rightSeg = new THREE.Mesh(
      makeWorldBoxGeometry(rightLen, WALL_H_CONCRETE, WALL_THICK_CONCRETE),
      concreteWallMat
    );
    rightSeg.position.set(
      rightStart + rightLen / 2,
      WALL_H_CONCRETE / 2,
      -WALL_THICK_CONCRETE / 2
    );
    rightSeg.castShadow = true;
    rightSeg.receiveShadow = true;
    eg.add(rightSeg);

    // Lintel above doorway
    const lintelH = WALL_H_CONCRETE - DOOR_OPEN_H;
    const lintel = new THREE.Mesh(
      makeWorldBoxGeometry(DOOR_OPEN_W + 0.04, lintelH, WALL_THICK_CONCRETE),
      concreteWallMat
    );
    lintel.position.set(
      DOOR_LOCAL_S,
      DOOR_OPEN_H + lintelH / 2,
      -WALL_THICK_CONCRETE / 2
    );
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    eg.add(lintel);

    // Subtle horizontal architectural stucco reveal lines
    [3.4, 6.8].forEach((ry) => {
      const revL = new THREE.Mesh(
        new THREE.BoxGeometry(leftEnd - 0.4, 0.07, 0.05),
        soffitDarkMat
      );
      revL.position.set(leftEnd / 2, ry, 0.01);
      eg.add(revL);
    });

    // End return pilaster at vertex 0 (where glass railing edge 10 meets wall 0)
    const endPier0 = new THREE.Mesh(
      makeWorldBoxGeometry(0.9, WALL_H_CONCRETE + 0.1, WALL_THICK_CONCRETE + 0.25),
      copingMat
    );
    endPier0.position.set(-0.25, WALL_H_CONCRETE / 2, -WALL_THICK_CONCRETE / 2);
    endPier0.castShadow = true;
    endPier0.receiveShadow = true;
    eg.add(endPier0);

    // Parapet cap flashing along top of wall 0
    const cap0 = new THREE.Mesh(
      new THREE.BoxGeometry(len + 1.5, 0.24, WALL_THICK_CONCRETE + 0.34),
      darkAnodizedMat
    );
    cap0.position.set(len / 2 + 0.1, WALL_H_CONCRETE + 0.12, -WALL_THICK_CONCRETE / 2);
    cap0.castShadow = true;
    cap0.receiveShadow = true;
    eg.add(cap0);

    // Recessed interior lobby vestibule behind the doorway (for depth behind glass door)
    const vestDepth = 6.5;
    const vestW = 6.0;
    const vestH = 8.4;
    const vestBack = new THREE.Mesh(
      new THREE.BoxGeometry(vestW, vestH, 0.2),
      interiorWarmGlowMat
    );
    vestBack.position.set(DOOR_LOCAL_S, vestH / 2, -WALL_THICK_CONCRETE - vestDepth);
    eg.add(vestBack);

    const vestFloor = new THREE.Mesh(
      new THREE.BoxGeometry(vestW, 0.15, vestDepth + 1.0),
      copingMat
    );
    vestFloor.position.set(DOOR_LOCAL_S, -0.06, -WALL_THICK_CONCRETE - vestDepth / 2);
    eg.add(vestFloor);

    const vestCeil = new THREE.Mesh(
      new THREE.BoxGeometry(vestW, 0.2, vestDepth + 1.0),
      interiorWarmGlowMat
    );
    vestCeil.position.set(DOOR_LOCAL_S, vestH, -WALL_THICK_CONCRETE - vestDepth / 2);
    eg.add(vestCeil);

    [-vestW / 2, vestW / 2].forEach((sideX) => {
      const sideWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, vestH, vestDepth + 0.5),
        stuccoWarmMat
      );
      sideWall.position.set(
        DOOR_LOCAL_S + sideX,
        vestH / 2,
        -WALL_THICK_CONCRETE - vestDepth / 2
      );
      eg.add(sideWall);
    });

    // Warm recessed lobby ceiling light fixture strip
    const lobbyLightPanel = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.08, 2.2),
      new THREE.MeshStandardMaterial({
        color: 0xfff5e0,
        emissive: 0xffdca8,
        emissiveIntensity: 1.15,
        roughness: 0.3
      })
    );
    lobbyLightPanel.position.set(DOOR_LOCAL_S, vestH - 0.14, -WALL_THICK_CONCRETE - 2.4);
    eg.add(lobbyLightPanel);

    group.add(eg);
  }

  // Edge 1 (East concrete/stucco wall)
  {
    const { group: eg, info } = createEdgeGroup(1);
    const len = info.len;

    const wall1 = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.8, WALL_H_CONCRETE, WALL_THICK_CONCRETE),
      concreteWallMat
    );
    wall1.position.set(len / 2, WALL_H_CONCRETE / 2, -WALL_THICK_CONCRETE / 2);
    wall1.castShadow = true;
    wall1.receiveShadow = true;
    eg.add(wall1);

    // Subtle horizontal architectural stucco reveal lines
    [3.4, 6.8].forEach((ry) => {
      const rev = new THREE.Mesh(
        new THREE.BoxGeometry(len - 0.5, 0.07, 0.05),
        soffitDarkMat
      );
      rev.position.set(len / 2, ry, 0.01);
      eg.add(rev);
    });

    // End return pilaster at vertex 2 (where short glass edge 2 starts)
    const endPier2 = new THREE.Mesh(
      makeWorldBoxGeometry(0.85, WALL_H_CONCRETE + 0.1, WALL_THICK_CONCRETE + 0.25),
      copingMat
    );
    endPier2.position.set(len + 0.15, WALL_H_CONCRETE / 2, -WALL_THICK_CONCRETE / 2);
    endPier2.castShadow = true;
    endPier2.receiveShadow = true;
    eg.add(endPier2);

    // Parapet cap flashing along top of wall 1
    const cap1 = new THREE.Mesh(
      new THREE.BoxGeometry(len + 1.4, 0.24, WALL_THICK_CONCRETE + 0.34),
      darkAnodizedMat
    );
    cap1.position.set(len / 2, WALL_H_CONCRETE + 0.12, -WALL_THICK_CONCRETE / 2);
    cap1.castShadow = true;
    cap1.receiveShadow = true;
    eg.add(cap1);

    group.add(eg);
  }

  // 1E. Edges 3 & 4: 12 ft tall Cal Poly Rec Center Terracotta Walls
  // with Recessed Aluminum Clerestory Windows (y=8.4..11.6), Silver Mullions every 5 ft,
  // and Overhanging Aluminum Roof Coping/Fascia at y=12.3
  const WALL_H_TERRA = 12.0;
  const WALL_THICK_TERRA = 1.25;
  const CLERESTORY_BOTTOM = 8.4;
  const CLERESTORY_TOP = 11.6;
  const CLERESTORY_H = CLERESTORY_TOP - CLERESTORY_BOTTOM;

  TERRACOTTA_WALL_EDGES.forEach((edgeIdx) => {
    const { group: eg, info } = createEdgeGroup(edgeIdx);
    const len = info.len;

    // Lower solid terracotta wall (y=0..8.4)
    const lowerWall = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.9, CLERESTORY_BOTTOM, WALL_THICK_TERRA),
      terracottaMat
    );
    lowerWall.position.set(len / 2, CLERESTORY_BOTTOM / 2, -WALL_THICK_TERRA / 2);
    lowerWall.castShadow = true;
    lowerWall.receiveShadow = true;
    eg.add(lowerWall);

    // Architectural concrete base plinth at bottom of terracotta wall
    const plinth = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.6, 0.55, 0.1),
      copingMat
    );
    plinth.position.set(len / 2, 0.28, 0.03);
    plinth.receiveShadow = true;
    eg.add(plinth);

    // Subtle light sandstone concrete pilasters avoiding mat rack (s=16) and plyo stack (s=6.3) on edge 3
    const pilasterStops =
      edgeIdx === 3 ? [0.4, 28, 52, 76, len - 0.4] : [0.4, 24, 48, 72, 96, len - 0.4];
    pilasterStops.forEach((px) => {
      const pil = new THREE.Mesh(
        makeWorldBoxGeometry(0.95, CLERESTORY_BOTTOM, 0.12),
        podiumSandstoneMat
      );
      pil.position.set(px, CLERESTORY_BOTTOM / 2, 0.04);
      pil.castShadow = true;
      pil.receiveShadow = true;
      eg.add(pil);
    });

    // End corner piers framing the clerestory band (y=8.4..12.0)
    [0.5, len - 0.5].forEach((endX) => {
      const cornerPier = new THREE.Mesh(
        makeWorldBoxGeometry(1.1, WALL_H_TERRA - CLERESTORY_BOTTOM, WALL_THICK_TERRA),
        podiumSandstoneMat
      );
      cornerPier.position.set(
        endX,
        CLERESTORY_BOTTOM + (WALL_H_TERRA - CLERESTORY_BOTTOM) / 2,
        -WALL_THICK_TERRA / 2
      );
      cornerPier.castShadow = true;
      cornerPier.receiveShadow = true;
      eg.add(cornerPier);
    });

    // Upper brushed silver-gray architectural frieze above clerestory (y=11.6..12.0)
    const upperFrieze = new THREE.Mesh(
      makeWorldBoxGeometry(len + 0.9, WALL_H_TERRA - CLERESTORY_TOP, WALL_THICK_TERRA),
      metalCladdingMat
    );
    upperFrieze.position.set(
      len / 2,
      CLERESTORY_TOP + (WALL_H_TERRA - CLERESTORY_TOP) / 2,
      -WALL_THICK_TERRA / 2
    );
    upperFrieze.castShadow = true;
    upperFrieze.receiveShadow = true;
    eg.add(upperFrieze);

    // Deep recessed interior dark gym backing behind clerestory
    const windowSpan = len - 2.0;
    const clerestoryBacking = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan, CLERESTORY_H + 0.2, 0.22),
      interiorDarkMat
    );
    clerestoryBacking.position.set(
      len / 2,
      CLERESTORY_BOTTOM + CLERESTORY_H / 2,
      -WALL_THICK_TERRA + 0.12
    );
    eg.add(clerestoryBacking);

    // Subtle interior warm gym ceiling glow strip visible behind glass
    const gymGlowBand = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan - 1.0, 0.65, 0.08),
      interiorWarmGlowMat
    );
    gymGlowBand.position.set(
      len / 2,
      CLERESTORY_TOP - 0.55,
      -WALL_THICK_TERRA + 0.26
    );
    eg.add(gymGlowBand);

    // Recessed reflective aluminum clerestory glass strip
    const glassStrip = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan, CLERESTORY_H - 0.12, 0.08),
      clerestoryGlassMat
    );
    glassStrip.position.set(len / 2, CLERESTORY_BOTTOM + CLERESTORY_H / 2, -0.36);
    eg.add(glassStrip);

    // Continuous brushed-silver aluminum sill (y=8.4) and head transom (y=11.6)
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan + 0.2, 0.16, 0.56),
      silverAluminumMat
    );
    sill.position.set(len / 2, CLERESTORY_BOTTOM + 0.04, -0.18);
    sill.castShadow = true;
    sill.receiveShadow = true;
    eg.add(sill);

    const headBar = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan + 0.2, 0.16, 0.52),
      silverAluminumMat
    );
    headBar.position.set(len / 2, CLERESTORY_TOP - 0.04, -0.2);
    eg.add(headBar);

    // Horizontal mid-transom bar across clerestory
    const midTransom = new THREE.Mesh(
      new THREE.BoxGeometry(windowSpan, 0.1, 0.24),
      silverAluminumMat
    );
    midTransom.position.set(len / 2, CLERESTORY_BOTTOM + CLERESTORY_H * 0.5, -0.32);
    eg.add(midTransom);

    // Silver aluminum vertical mullions every 5 ft
    const mullionStep = 5.0;
    const mullionCount = Math.floor(windowSpan / mullionStep);
    const mullionGeo = new THREE.BoxGeometry(0.15, CLERESTORY_H, 0.34);
    const mullionInst = new THREE.InstancedMesh(
      mullionGeo,
      silverAluminumMat,
      mullionCount + 1
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i <= mullionCount; i++) {
      const mx = 1.0 + (i / mullionCount) * windowSpan;
      dummy.position.set(mx, CLERESTORY_BOTTOM + CLERESTORY_H / 2, -0.3);
      dummy.updateMatrix();
      mullionInst.setMatrixAt(i, dummy.matrix);
    }
    mullionInst.castShadow = true;
    mullionInst.receiveShadow = true;
    eg.add(mullionInst);

    // Overhanging aluminum roof coping / fascia centered around y=12.3
    const eaveDepth = 2.65; // overhangs ~1.4 ft inward over the clerestory!
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(len + 2.4, 0.64, eaveDepth),
      silverAluminumMat
    );
    fascia.position.set(len / 2, 12.32, 0.18);
    fascia.castShadow = true;
    fascia.receiveShadow = true;
    eg.add(fascia);

    // Crisp darker soffit underside & top trim reveal on the overhanging eave
    const eaveSoffit = new THREE.Mesh(
      new THREE.BoxGeometry(len + 2.2, 0.08, eaveDepth - 0.16),
      soffitDarkMat
    );
    eaveSoffit.position.set(len / 2, 11.98, 0.18);
    eg.add(eaveSoffit);

    const eaveCapTrim = new THREE.Mesh(
      new THREE.BoxGeometry(len + 2.5, 0.1, eaveDepth + 0.1),
      darkAnodizedMat
    );
    eaveCapTrim.position.set(len / 2, 12.66, 0.18);
    eg.add(eaveCapTrim);

    group.add(eg);
  });

  // 1F. Realistic Rec Center Building 43 Massing behind Walls 0, 1, 3, and 4
  const bldgGroup = new THREE.Group();
  bldgGroup.name = 'recCenterBuilding43';

  // Wing A — North Entry & Fitness Atrium behind Edge 0 (x=70..146, z=-49..-102)
  // Stays well east of the lap pool (which ends at x=42.5) and clears the entry lobby vestibule
  {
    // Main lower architectural stucco base behind the lobby vestibule (z=-55.5..-102)
    const northBase = new THREE.Mesh(
      makeWorldBoxGeometry(74, 20.8, 46.5),
      stuccoWarmMat
    );
    northBase.position.set(107.2, -0.35, -78.75);
    northBase.castShadow = true;
    northBase.receiveShadow = true;
    bldgGroup.add(northBase);

    // Flanking lower connector wings on left & right of the recessed lobby vestibule
    const northFlankL = new THREE.Mesh(
      makeWorldBoxGeometry(31.6, 20.8, 7.0),
      stuccoWarmMat
    );
    northFlankL.position.set(86.0, -0.35, -52.5);
    northFlankL.castShadow = true;
    northFlankL.receiveShadow = true;
    bldgGroup.add(northFlankL);

    const northFlankR = new THREE.Mesh(
      makeWorldBoxGeometry(35.8, 20.8, 7.6),
      stuccoWarmMat
    );
    northFlankR.position.set(126.3, -0.35, -52.1);
    northFlankR.castShadow = true;
    northFlankR.receiveShadow = true;
    bldgGroup.add(northFlankR);

    // Dark parapet rim around lower north wing
    const northBaseCap = new THREE.Mesh(
      new THREE.BoxGeometry(74.6, 0.35, 53.0),
      darkAnodizedMat
    );
    northBaseCap.position.set(107.2, 10.2, -75.6);
    bldgGroup.add(northBaseCap);

    // Upper stepped-back Rec Center 2nd-story Cardio/Lobby Volume (sandstone stucco + metal band)
    const northUpper = new THREE.Mesh(
      makeWorldBoxGeometry(64, 12.2, 42),
      podiumSandstoneMat
    );
    northUpper.position.set(108.5, 16.0, -77.5);
    northUpper.castShadow = true;
    northUpper.receiveShadow = true;
    bldgGroup.add(northUpper);

    // Brushed silver-gray architectural metal cladding frieze wrapping North Upper Wing
    const northMetalBand = new THREE.Mesh(
      new THREE.BoxGeometry(64.5, 2.2, 42.5),
      metalCladdingMat
    );
    northMetalBand.position.set(108.5, 21.0, -77.5);
    northMetalBand.castShadow = true;
    bldgGroup.add(northMetalBand);

    // Continuous clerestory window band wrapping south & west faces of North Upper Wing
    const northWinS = new THREE.Mesh(
      new THREE.BoxGeometry(60, 4.2, 0.35),
      clerestoryGlassMat
    );
    northWinS.position.set(108.5, 17.6, -56.4);
    bldgGroup.add(northWinS);

    const northWinW = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 4.2, 38),
      clerestoryGlassMat
    );
    northWinW.position.set(76.4, 17.6, -77.5);
    bldgGroup.add(northWinW);

    // Dark charcoal/bronze vertical mullions on North Atrium glazing
    for (let mx = 80; mx <= 136; mx += 7) {
      const nm = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 4.4, 0.44),
        darkMullionMat
      );
      nm.position.set(mx, 17.6, -56.35);
      bldgGroup.add(nm);
    }

    // Horizontal aluminum sun-shading louvers on the west pool-facing facade
    for (let ly = 0; ly < 4; ly++) {
      const shadeFin = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.14, 38.4),
        silverAluminumMat
      );
      shadeFin.position.set(75.8, 16.0 + ly * 1.15, -77.5);
      shadeFin.castShadow = true;
      bldgGroup.add(shadeFin);
    }

    // Shallow barrel-vaulted metal roof crowning North Wing
    const northVault = createBarrelVaultRoof(
      44,
      66,
      5.0,
      standingSeamRoofMat,
      standingSeamRibMat,
      clerestoryGlassMat,
      darkMullionMat
    );
    northVault.rotation.y = Math.PI / 2;
    northVault.position.set(108.5, 22.1, -77.5);
    bldgGroup.add(northVault);
  }

  // Wing B — East Multi-Purpose / Climbing Wall Wing behind Edge 1 (x=112..187, z=-48.5..25.4)
  {
    const eastBasePoly = [
      [113.2, -48.5],
      [187.0, -48.5],
      [187.0, 25.4],
      [112.1, 25.4]
    ];
    const eastBaseGeo = new THREE.ExtrudeGeometry(makePolygonShape(eastBasePoly), {
      depth: 20.85,
      bevelEnabled: false
    });
    const eastBase = new THREE.Mesh(eastBaseGeo, concreteWallMat);
    eastBase.rotation.x = -Math.PI / 2;
    eastBase.position.y = -10.75;
    eastBase.castShadow = true;
    eastBase.receiveShadow = true;
    bldgGroup.add(eastBase);

    const eastUpper = new THREE.Mesh(
      makeWorldBoxGeometry(62, 16.5, 66),
      stuccoWarmMat
    );
    eastUpper.position.set(154.0, 18.2, -12.0);
    eastUpper.castShadow = true;
    eastUpper.receiveShadow = true;
    bldgGroup.add(eastUpper);

    // Brushed silver-gray architectural metal pilasters on west face overlooking the strength zone
    for (let pz = -40; pz <= 16; pz += 14) {
      const accentPier = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 16.2, 2.2),
        metalCladdingMat
      );
      accentPier.position.set(122.7, 18.2, pz);
      accentPier.castShadow = true;
      bldgGroup.add(accentPier);
    }

    // Upper clerestory band facing west toward rooftop
    const eastClerestory = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 4.4, 60),
      clerestoryGlassMat
    );
    eastClerestory.position.set(122.9, 22.4, -12.0);
    bldgGroup.add(eastClerestory);

    const eastEave = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.75, 68),
      silverAluminumMat
    );
    eastEave.position.set(122.8, 26.6, -12.0);
    eastEave.castShadow = true;
    bldgGroup.add(eastEave);

    // Barrel vault roof over East Wing
    const eastVault = createBarrelVaultRoof(
      62,
      68,
      6.8,
      standingSeamRoofMat,
      standingSeamRibMat,
      clerestoryGlassMat,
      darkMullionMat
    );
    eastVault.position.set(154.0, 26.4, -12.0);
    bldgGroup.add(eastVault);
  }

  // Wing C — Main Gymnasium Hall behind Edges 3 & 4 (hugging the exact angled wall footprint!)
  {
    // Lower podium polygon strictly on the outward side of edges 3 & 4 (zero poke-through!)
    const gymPodiumPoly = [
      [111.4, 25.4],
      [187.0, 25.4],
      [187.0, 154.0],
      [14.2, 154.0],
      [14.2, 147.2],
      [16.0, 29.9]
    ];
    const podiumShape = makePolygonShape(gymPodiumPoly);
    const podiumGeo = new THREE.ExtrudeGeometry(podiumShape, {
      depth: 22.9,
      bevelEnabled: false
    });
    const podiumMesh = new THREE.Mesh(podiumGeo, podiumSandstoneMat);
    podiumMesh.rotation.x = -Math.PI / 2;
    podiumMesh.position.y = -10.75;
    podiumMesh.castShadow = true;
    podiumMesh.receiveShadow = true;
    bldgGroup.add(podiumMesh);

    // Dark flat roof membrane covering the podium setback terrace (y=12.18)
    const podiumRoofCap = new THREE.Mesh(
      new THREE.ShapeGeometry(podiumShape),
      bareRoofMat
    );
    podiumRoofCap.rotation.x = -Math.PI / 2;
    podiumRoofCap.position.y = 12.18;
    podiumRoofCap.receiveShadow = true;
    bldgGroup.add(podiumRoofCap);

    // Tall Main Upper Gymnasium Volume — warm California sandstone/buff stucco + silver metal upper cladding
    const gymUpper = new THREE.Mesh(
      makeWorldBoxGeometry(154, 17.0, 108),
      stuccoWarmMat
    );
    gymUpper.position.set(103.0, 20.6, 92.5);
    gymUpper.castShadow = true;
    gymUpper.receiveShadow = true;
    bldgGroup.add(gymUpper);

    // Brushed silver-gray architectural metal cladding frieze wrapping the upper gym parapet
    const gymMetalBand = new THREE.Mesh(
      new THREE.BoxGeometry(154.6, 2.4, 108.6),
      metalCladdingMat
    );
    gymMetalBand.position.set(103.0, 27.9, 92.5);
    gymMetalBand.castShadow = true;
    bldgGroup.add(gymMetalBand);

    // Subtle muted-clay architectural accent plinth strip along base of upper gym
    const gymAccentBand = new THREE.Mesh(
      makeWorldBoxGeometry(154.4, 2.8, 108.4),
      terracottaMat
    );
    gymAccentBand.position.set(103.0, 13.6, 92.5);
    gymAccentBand.receiveShadow = true;
    bldgGroup.add(gymAccentBand);

    // Upper gymnasium clerestory strips facing North (toward main rooftop) & West (toward sled lane)
    const gymClerestoryN = new THREE.Mesh(
      new THREE.BoxGeometry(148, 4.8, 0.35),
      clerestoryGlassMat
    );
    gymClerestoryN.position.set(103.0, 24.4, 38.4);
    bldgGroup.add(gymClerestoryN);

    const gymClerestoryW = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 4.8, 102),
      clerestoryGlassMat
    );
    gymClerestoryW.position.set(25.9, 24.4, 92.5);
    bldgGroup.add(gymClerestoryW);

    // Dark charcoal/bronze vertical mullions across upper gym clerestories
    const upperMullionGeo = new THREE.BoxGeometry(0.22, 5.0, 0.45);
    for (let mx = 31; mx <= 175; mx += 8) {
      const m = new THREE.Mesh(upperMullionGeo, darkMullionMat);
      m.position.set(mx, 24.4, 38.35);
      bldgGroup.add(m);
    }
    const upperMullionWGeo = new THREE.BoxGeometry(0.45, 5.0, 0.22);
    for (let mz = 44; mz <= 140; mz += 8) {
      const m = new THREE.Mesh(upperMullionWGeo, darkMullionMat);
      m.position.set(25.85, 24.4, mz);
      bldgGroup.add(m);
    }

    // Overhanging upper gym silver eaves
    const gymEaveN = new THREE.Mesh(
      new THREE.BoxGeometry(158, 0.9, 3.2),
      silverAluminumMat
    );
    gymEaveN.position.set(103.0, 29.1, 38.0);
    gymEaveN.castShadow = true;
    bldgGroup.add(gymEaveN);

    const gymEaveW = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 112),
      silverAluminumMat
    );
    gymEaveW.position.set(25.4, 29.1, 92.5);
    gymEaveW.castShadow = true;
    bldgGroup.add(gymEaveW);

    // Twin iconic Cal Poly Rec Center curved barrel-vaulted standing-seam roofs
    const vaultWest = createBarrelVaultRoof(
      76,
      110,
      8.5,
      standingSeamRoofMat,
      standingSeamRibMat,
      clerestoryGlassMat,
      darkMullionMat
    );
    vaultWest.position.set(64.5, 29.1, 92.5);
    bldgGroup.add(vaultWest);

    const vaultEast = createBarrelVaultRoof(
      76,
      110,
      8.5,
      standingSeamRoofMat,
      standingSeamRibMat,
      clerestoryGlassMat,
      darkMullionMat
    );
    vaultEast.position.set(141.5, 29.1, 92.5);
    bldgGroup.add(vaultEast);

    // Architectural louvered mechanical vents / intake screens on the upper gym & podium roof
    const buildLouverBox = (x, y, z, w, h, d) => {
      const lg = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), soffitDarkMat);
      box.castShadow = true;
      box.receiveShadow = true;
      lg.add(box);
      const slatCount = Math.max(3, Math.floor(h / 0.55));
      for (let s = 0; s < slatCount; s++) {
        const sy = -h / 2 + 0.35 + (s / Math.max(1, slatCount - 1)) * (h - 0.7);
        const slat = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.14, 0.14, d + 0.14),
          silverAluminumMat
        );
        slat.position.y = sy;
        lg.add(slat);
      }
      lg.position.set(x, y, z);
      bldgGroup.add(lg);
    };

    // Louvered wall vents on upper gym west & north walls
    buildLouverBox(25.8, 16.5, 62, 0.6, 3.6, 9.0);
    buildLouverBox(25.8, 16.5, 118, 0.6, 3.6, 9.0);
    buildLouverBox(64.0, 16.5, 38.3, 10.0, 3.6, 0.6);
    buildLouverBox(132.0, 16.5, 38.3, 10.0, 3.6, 0.6);
    // Roof mechanical louver screen on North wing terrace
    buildLouverBox(126.0, 12.6, -54.0, 14.0, 4.8, 8.0);
  }

  group.add(bldgGroup);

  // =========================================================================
  // 2. PROPOSED GYM ARCHITECTURE (proposedGroup)
  // =========================================================================

  // 2A. Synthetic Athletic Turf covering ROOFTOP_POLY (y=0.0)
  const turfGeo = new THREE.ShapeGeometry(rooftopShape);
  const turfMesh = new THREE.Mesh(turfGeo, turfMat);
  turfMesh.rotation.x = -Math.PI / 2;
  turfMesh.position.y = 0.0;
  turfMesh.receiveShadow = true;
  proposedGroup.add(turfMesh);

  // 2B. Crisp Painted Yardage Lines, Side Boundaries & Stencil Yard Numbers
  const markingsGroup = new THREE.Group();
  const numberTexCache = new Map();
  const getNumberMat = (num) => {
    const key = String(num);
    if (!numberTexCache.has(key)) {
      const tex = createYardNumberTexture(key);
      numberTexCache.set(
        key,
        new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          roughness: 0.82,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        })
      );
    }
    return numberTexCache.get(key);
  };

  const LINE_Y = 0.016;
  const NUM_Y = 0.022;

  YARD_MARKS.forEach(({ n, z, left, right, runId }) => {
    const span = right - left;
    const midX = (left + right) / 2;

    if (n % 5 === 0) {
      // Solid 5-yard stripe
      const lineGeo = new THREE.PlaneGeometry(span, 0.24);
      const line = new THREE.Mesh(lineGeo, paintLineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(midX, LINE_Y, z);
      line.receiveShadow = true;
      markingsGroup.add(line);

      // Crisp stencil yard numbers
      const mat = getNumberMat(n);
      if (runId === 'sled') {
        const numPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.55), mat);
        numPlane.rotation.x = -Math.PI / 2;
        // Place at x=4.1 so it stays completely clear of the push sled at x=11, z=37
        numPlane.position.set(4.1, NUM_Y, z + (n === 35 ? -1.45 : 1.45));
        numPlane.receiveShadow = true;
        markingsGroup.add(numPlane);
      } else {
        // Main run: crisp numbers on left side & right side (clear of benches at x=78.5..91.5)
        const numL = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.85), mat);
        numL.rotation.x = -Math.PI / 2;
        numL.position.set(left + 3.4, NUM_Y, z + (n === 20 ? -1.6 : 1.6));
        numL.receiveShadow = true;
        markingsGroup.add(numL);

        const numR = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.85), mat);
        numR.rotation.x = -Math.PI / 2;
        numR.position.set(right - 3.0, NUM_Y, z + (n === 20 ? -1.6 : 1.6));
        numR.receiveShadow = true;
        markingsGroup.add(numR);
      }
    } else {
      // 1-yard hash marks
      const hashW = runId === 'sled' ? 0.95 : 1.35;
      const hashGeo = new THREE.PlaneGeometry(hashW, 0.12);

      const hLeft = new THREE.Mesh(hashGeo, paintLineMat);
      hLeft.rotation.x = -Math.PI / 2;
      hLeft.position.set(left + hashW / 2 + 0.15, LINE_Y, z);
      hLeft.receiveShadow = true;
      markingsGroup.add(hLeft);

      const hRight = new THREE.Mesh(hashGeo, paintLineMat);
      hRight.rotation.x = -Math.PI / 2;
      hRight.position.set(right - hashW / 2 - 0.15, LINE_Y, z);
      hRight.receiveShadow = true;
      markingsGroup.add(hRight);

      // Center hash tick on wide main run
      if (runId === 'main') {
        const hMid = new THREE.Mesh(
          new THREE.PlaneGeometry(1.1, 0.1),
          paintLineMat
        );
        hMid.rotation.x = -Math.PI / 2;
        hMid.position.set(midX, LINE_Y, z);
        hMid.receiveShadow = true;
        markingsGroup.add(hMid);
      }
    }
  });

  // Painted side boundary lines framing the 35-yd sled track
  [1.4, 12.0].forEach((bx) => {
    const sideLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 105.24),
      paintLineMat
    );
    sideLine.rotation.x = -Math.PI / 2;
    sideLine.position.set(bx, LINE_Y, 86.5);
    sideLine.receiveShadow = true;
    markingsGroup.add(sideLine);
  });

  // Right boundary line of the main turf run
  const mainRightLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 60.24),
    paintLineMat
  );
  mainRightLine.rotation.x = -Math.PI / 2;
  mainRightLine.position.set(103.0, LINE_Y, -9.0);
  mainRightLine.receiveShadow = true;
  markingsGroup.add(mainRightLine);

  proposedGroup.add(markingsGroup);

  // 2C. Architectural Tempered Glass Railing on Edge 2 and Edges 5..10
  // Height 5.56 ft, brushed stainless posts every ~4 ft, base shoe channel,
  // glass standoffs, reflective blue-green glass panels, continuous top handrail
  const railingGroup = new THREE.Group();
  const postMatrices = [];
  const flangeMatrices = [];
  const standoffMatrices = [];
  const saddleMatrices = [];
  const tempObj = new THREE.Object3D();

  const RAIL_OUTWARD_OFFSET = -0.18; // slightly outward onto the perimeter coping curb
  const SHOE_H = 0.36;
  const GLASS_BOTTOM = CAP_HEIGHT + SHOE_H - 0.04;
  const GLASS_TOP = RAILING_HEIGHT - 0.3;
  const GLASS_H = GLASS_TOP - GLASS_BOTTOM;
  const POST_H = RAILING_HEIGHT - CAP_HEIGHT - 0.14;
  const HANDRAIL_Y = RAILING_HEIGHT - 0.095;

  RAILING_EDGES.forEach((edgeIdx) => {
    const { group: eg, info } = createEdgeGroup(edgeIdx);
    const len = info.len;

    // Continuous extruded base shoe channel sitting on coping curb
    const baseShoe = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.24, SHOE_H, 0.26),
      brushedStainlessMat
    );
    baseShoe.position.set(len / 2, CAP_HEIGHT + SHOE_H / 2, RAIL_OUTWARD_OFFSET);
    baseShoe.castShadow = true;
    baseShoe.receiveShadow = true;
    eg.add(baseShoe);

    // Dark EPDM glazing gasket along top of base shoe
    const gasket = new THREE.Mesh(
      new THREE.BoxGeometry(len + 0.16, 0.04, 0.14),
      darkAnodizedMat
    );
    gasket.position.set(len / 2, CAP_HEIGHT + SHOE_H + 0.01, RAIL_OUTWARD_OFFSET);
    eg.add(gasket);

    // Continuous cylindrical brushed stainless top handrail (radius 0.095 ft -> top at 5.56 ft)
    const handrailGeo = new THREE.CylinderGeometry(0.095, 0.095, len + 0.26, 14);
    handrailGeo.rotateZ(Math.PI / 2);
    const handrail = new THREE.Mesh(handrailGeo, brushedStainlessMat);
    handrail.position.set(len / 2, HANDRAIL_Y, RAIL_OUTWARD_OFFSET);
    handrail.castShadow = true;
    handrail.receiveShadow = true;
    eg.add(handrail);

    // Panels & Posts spaced every ~4 ft
    const numPanels = Math.max(1, Math.round(len / 4.0));
    const panelStep = len / numPanels;

    for (let i = 0; i <= numPanels; i++) {
      const px = i * panelStep;
      const worldX = info.x0 + info.tx * px + info.nx * (-RAIL_OUTWARD_OFFSET);
      const worldZ = info.z0 + info.tz * px + info.nz * (-RAIL_OUTWARD_OFFSET);

      // Post matrix
      tempObj.position.set(worldX, CAP_HEIGHT + POST_H / 2, worldZ);
      tempObj.rotation.set(0, info.rotY, 0);
      tempObj.scale.set(1, 1, 1);
      tempObj.updateMatrix();
      postMatrices.push(tempObj.matrix.clone());

      // Base bolted flange plate matrix
      tempObj.position.set(worldX, CAP_HEIGHT + 0.04, worldZ);
      tempObj.updateMatrix();
      flangeMatrices.push(tempObj.matrix.clone());

      // Top handrail saddle bracket matrix
      tempObj.position.set(worldX, HANDRAIL_Y - 0.12, worldZ);
      tempObj.updateMatrix();
      saddleMatrices.push(tempObj.matrix.clone());
    }

    // Individual tempered glass panels + stainless standoffs
    for (let i = 0; i < numPanels; i++) {
      const pCenterX = (i + 0.5) * panelStep;
      const panelW = Math.max(0.5, panelStep - 0.19);
      const glassPanel = new THREE.Mesh(
        new THREE.BoxGeometry(panelW, GLASS_H, 0.06),
        railingGlassMat
      );
      glassPanel.position.set(
        pCenterX,
        GLASS_BOTTOM + GLASS_H / 2,
        RAIL_OUTWARD_OFFSET
      );
      eg.add(glassPanel);

      // 4 circular brushed stainless glass standoff clamps per panel
      const clampOffsetsX = [
        i * panelStep + 0.24,
        (i + 1) * panelStep - 0.24
      ];
      const clampYs = [GLASS_BOTTOM + 0.65, GLASS_TOP - 0.65];
      clampOffsetsX.forEach((cx) => {
        const wx = info.x0 + info.tx * cx + info.nx * (-RAIL_OUTWARD_OFFSET);
        const wz = info.z0 + info.tz * cx + info.nz * (-RAIL_OUTWARD_OFFSET);
        clampYs.forEach((cy) => {
          tempObj.position.set(wx, cy, wz);
          tempObj.rotation.set(0, info.rotY, 0);
          tempObj.scale.set(1, 1, 1);
          tempObj.updateMatrix();
          standoffMatrices.push(tempObj.matrix.clone());
        });
      });
    }

    railingGroup.add(eg);
  });

  // Spherical stainless handrail corner elbows at railing vertices 5..10
  const elbowGeo = new THREE.SphereGeometry(0.115, 12, 10);
  [5, 6, 7, 8, 9, 10].forEach((vIdx) => {
    const infoPrev = getEdgeInfo(vIdx - 1);
    const infoCurr = getEdgeInfo(vIdx);
    const [vx, vz] = ROOFTOP_POLY[vIdx];
    const avgNx = (infoPrev.nx + infoCurr.nx) * 0.5;
    const avgNz = (infoPrev.nz + infoCurr.nz) * 0.5;
    const elbow = new THREE.Mesh(elbowGeo, brushedStainlessMat);
    elbow.position.set(
      vx + avgNx * (-RAIL_OUTWARD_OFFSET),
      HANDRAIL_Y,
      vz + avgNz * (-RAIL_OUTWARD_OFFSET)
    );
    railingGroup.add(elbow);
  });

  // Instanced stainless steel posts, flanges, saddles, & glass standoffs
  const buildInstanced = (geo, mat, matrices, castShadow = true) => {
    if (!matrices.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    railingGroup.add(inst);
  };

  buildInstanced(
    new THREE.BoxGeometry(0.15, POST_H, 0.18),
    brushedStainlessMat,
    postMatrices,
    true
  );
  buildInstanced(
    new THREE.BoxGeometry(0.32, 0.08, 0.34),
    darkAnodizedMat,
    flangeMatrices,
    false
  );
  buildInstanced(
    new THREE.CylinderGeometry(0.055, 0.055, 0.18, 8),
    brushedStainlessMat,
    saddleMatrices,
    false
  );
  const standoffGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.18, 12);
  standoffGeo.rotateX(Math.PI / 2);
  buildInstanced(standoffGeo, brushedStainlessMat, standoffMatrices, false);

  proposedGroup.add(railingGroup);

  // 2D. Detailed Glass Entry Door at (105, 0, -47) + "ROOFTOP FITNESS" Sign
  {
    const { group: eg } = createEdgeGroup(0);
    const doorGroup = new THREE.Group();
    const doorW = 3.5;
    const doorH = 7.2;
    doorGroup.position.set(DOOR_LOCAL_S, 0, 0.05);

    // Dark anodized aluminum outer frame (left jamb, right jamb, head)
    const jambGeo = new THREE.BoxGeometry(0.22, doorH + 0.2, 0.62);
    const leftJamb = new THREE.Mesh(jambGeo, darkAnodizedMat);
    leftJamb.position.set(-doorW / 2 - 0.05, (doorH + 0.2) / 2, -0.2);
    leftJamb.castShadow = true;
    doorGroup.add(leftJamb);

    const rightJamb = new THREE.Mesh(jambGeo, darkAnodizedMat);
    rightJamb.position.set(doorW / 2 + 0.05, (doorH + 0.2) / 2, -0.2);
    rightJamb.castShadow = true;
    doorGroup.add(rightJamb);

    const headFrame = new THREE.Mesh(
      new THREE.BoxGeometry(doorW + 0.34, 0.28, 0.68),
      darkAnodizedMat
    );
    headFrame.position.set(0, doorH + 0.12, -0.2);
    headFrame.castShadow = true;
    doorGroup.add(headFrame);

    // ADA brushed aluminum threshold sill plate
    const sillPlate = new THREE.Mesh(
      new THREE.BoxGeometry(doorW + 0.34, 0.11, 0.82),
      silverAluminumMat
    );
    sillPlate.position.set(0, 0.055, -0.05);
    sillPlate.receiveShadow = true;
    doorGroup.add(sillPlate);

    // Door leaf aluminum stiles & bottom kickplate
    const stileGeo = new THREE.BoxGeometry(0.18, doorH - 0.12, 0.18);
    [-doorW / 2 + 0.14, doorW / 2 - 0.14].forEach((sx) => {
      const stile = new THREE.Mesh(stileGeo, darkAnodizedMat);
      stile.position.set(sx, doorH / 2, -0.06);
      doorGroup.add(stile);
    });

    const kickPlate = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 0.2, 0.85, 0.18),
      darkAnodizedMat
    );
    kickPlate.position.set(0, 0.48, -0.06);
    doorGroup.add(kickPlate);

    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 0.2, 0.22, 0.18),
      darkAnodizedMat
    );
    topRail.position.set(0, doorH - 0.16, -0.06);
    doorGroup.add(topRail);

    // Commercial tempered door glass pane
    const doorPane = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 0.42, doorH - 1.15, 0.05),
      doorGlassMat
    );
    doorPane.position.set(0, 0.9 + (doorH - 1.15) / 2, -0.06);
    doorGroup.add(doorPane);

    // Stainless horizontal panic push bar across door
    const pushBarRail = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 0.55, 0.2, 0.14),
      brushedStainlessMat
    );
    pushBarRail.position.set(0, 3.35, 0.12);
    pushBarRail.castShadow = true;
    doorGroup.add(pushBarRail);

    [-1.2, 1.2].forEach((bx) => {
      const mount = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.24, 0.16),
        darkAnodizedMat
      );
      mount.position.set(bx, 3.35, 0.04);
      doorGroup.add(mount);
    });

    // Vertical brushed stainless tubular pull handle
    const handleBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 1.55, 12),
      brushedStainlessMat
    );
    handleBar.position.set(-doorW / 2 + 0.42, 3.85, 0.22);
    handleBar.castShadow = true;
    doorGroup.add(handleBar);

    [3.22, 4.48].forEach((hy) => {
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10),
        brushedStainlessMat
      );
      stand.rotation.x = Math.PI / 2;
      stand.position.set(-doorW / 2 + 0.42, hy, 0.1);
      doorGroup.add(stand);
    });

    // Subtle interior lobby glow accent behind the glass door
    const lobbyGlowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(doorW - 0.3, doorH - 0.4),
      new THREE.MeshBasicMaterial({
        color: 0xffe4b8,
        transparent: true,
        opacity: 0.18,
        depthWrite: false
      })
    );
    lobbyGlowPlane.position.set(0, doorH / 2, -0.45);
    doorGroup.add(lobbyGlowPlane);

    eg.add(doorGroup);

    // "ROOFTOP FITNESS" Architectural Sign mounted right beside the door (clear of hydration station)
    const signGroup = new THREE.Group();
    signGroup.position.set(DOOR_LOCAL_S + 3.85, 5.2, 0.09);

    const signBackplate = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.22, 0.08),
      brushedStainlessMat
    );
    signBackplate.castShadow = true;
    signGroup.add(signBackplate);

    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 1.14),
      new THREE.MeshStandardMaterial({
        map: createEntrySignTexture(),
        roughness: 0.35,
        metalness: 0.15
      })
    );
    signFace.position.z = 0.045;
    signGroup.add(signFace);

    // 4 brushed stainless sign standoff studs
    [
      [-1.44, 0.46],
      [1.44, 0.46],
      [-1.44, -0.46],
      [1.44, -0.46]
    ].forEach(([sx, sy]) => {
      const stud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.14, 10),
        brushedStainlessMat
      );
      stud.rotation.x = Math.PI / 2;
      stud.position.set(sx, sy, -0.02);
      signGroup.add(stud);
    });

    eg.add(signGroup);
    proposedGroup.add(eg);
  }

  // 2E. Perimeter Deck Drains & Subtle Wall-Base Architectural Trim
  {
    const drainMat = new THREE.MeshStandardMaterial({
      map: createDrainGrateTexture(),
      metalness: 0.72,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const drainGeo = new THREE.PlaneGeometry(1.1, 1.1);
    const drainCoords = [
      [73.2, -46.2],
      [109.2, -45.6],
      [108.4, 21.8],
      [62.0, 24.4],
      [22.5, 26.8],
      [11.4, 52.0],
      [10.8, 92.0],
      [10.2, 134.0],
      [3.0, 144.2],
      [3.2, 16.0],
      [48.5, 16.4]
    ];
    drainCoords.forEach(([dx, dz]) => {
      const drain = new THREE.Mesh(drainGeo, drainMat);
      drain.rotation.x = -Math.PI / 2;
      drain.position.set(dx, 0.012, dz);
      drain.receiveShadow = true;
      proposedGroup.add(drain);
    });

    // Subtle dark anodized architectural base flashing trim along concrete & terracotta walls
    [...CONCRETE_WALL_EDGES, ...TERRACOTTA_WALL_EDGES].forEach((edgeIdx) => {
      const { group: eg, info } = createEdgeGroup(edgeIdx);
      if (edgeIdx === 0) {
        const leftLen = DOOR_LOCAL_S - DOOR_OPEN_W / 2;
        const tL = new THREE.Mesh(
          new THREE.BoxGeometry(leftLen, 0.28, 0.06),
          darkAnodizedMat
        );
        tL.position.set(leftLen / 2, 0.14, 0.04);
        eg.add(tL);

        const rightStart = DOOR_LOCAL_S + DOOR_OPEN_W / 2;
        const rightLen = info.len - rightStart;
        const tR = new THREE.Mesh(
          new THREE.BoxGeometry(rightLen, 0.28, 0.06),
          darkAnodizedMat
        );
        tR.position.set(rightStart + rightLen / 2, 0.14, 0.04);
        eg.add(tR);
      } else {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(info.len, 0.28, 0.06),
          darkAnodizedMat
        );
        trim.position.set(info.len / 2, 0.14, 0.04);
        eg.add(trim);
      }
      proposedGroup.add(eg);
    });
  }

  // =========================================================================
  // 3. EXISTING BARE ROOF ARCHITECTURE (bareRoofGroup — Before/After Demo)
  // =========================================================================

  // 3A. Weathered Gravel/Membrane Roof Surface covering ROOFTOP_POLY (y=0.0)
  const bareRoofMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(rooftopShape),
    bareRoofMat
  );
  bareRoofMesh.rotation.x = -Math.PI / 2;
  bareRoofMesh.position.y = 0.0;
  bareRoofMesh.receiveShadow = true;
  bareRoofGroup.add(bareRoofMesh);

  // Weathered bitumen maintenance walkway pads from utility door to HVAC & hatch
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0x3a3d40,
    bumpMap: textures.rubberBump,
    bumpScale: 0.06,
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  [
    [104.5, -36, 3.2, 20],
    [98, -26, 14, 3.2],
    [88, -14, 3.2, 22],
    [79, 4, 18, 3.2]
  ].forEach(([wx, wz, ww, wd]) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(ww, wd), walkwayMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(wx, 0.015, wz);
    pad.receiveShadow = true;
    bareRoofGroup.add(pad);
  });

  // 3B. Utilitarian Steel Roof Access Door at (105, 0, -47) in Bare Roof Mode
  {
    const { group: eg } = createEdgeGroup(0);
    const utilDoor = new THREE.Group();
    utilDoor.position.set(DOOR_LOCAL_S, 0, 0.02);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 7.4, 0.55),
      soffitDarkMat
    );
    frame.position.set(0, 3.7, -0.25);
    utilDoor.add(frame);

    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 7.1, 0.22),
      galvanizedMat
    );
    leaf.position.set(0, 3.58, -0.05);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    utilDoor.add(leaf);

    const lever = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.1, 0.24),
      darkAnodizedMat
    );
    lever.position.set(-1.25, 3.3, 0.14);
    utilDoor.add(lever);

    const warnPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.75),
      new THREE.MeshStandardMaterial({
        map: createRoofAccessSignTexture(),
        roughness: 0.5
      })
    );
    warnPlaque.position.set(0, 5.1, 0.08);
    utilDoor.add(warnPlaque);

    eg.add(utilDoor);
    bareRoofGroup.add(eg);
  }

  // 3C. Standard Low Concrete Parapet + Galvanized Metal Safety Pipe Rail along Pool Edges
  {
    const PARAPET_H = 1.65;
    const PIPE_TOP_Y = 3.65;
    const PIPE_MID_Y = 2.65;
    const barePostMatrices = [];

    RAILING_EDGES.forEach((edgeIdx) => {
      const { group: eg, info } = createEdgeGroup(edgeIdx);
      const len = info.len;

      // Standard low weathered concrete parapet curb
      const parapet = new THREE.Mesh(
        makeWorldBoxGeometry(len + 0.55, PARAPET_H, 0.72),
        slabConcreteMat
      );
      parapet.position.set(len / 2, PARAPET_H / 2, -0.18);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      eg.add(parapet);

      // Galvanized sheet metal coping cap
      const sheetCap = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.6, 0.12, 0.84),
        galvanizedMat
      );
      sheetCap.position.set(len / 2, PARAPET_H + 0.06, -0.18);
      sheetCap.castShadow = true;
      eg.add(sheetCap);

      // Galvanized twin horizontal safety pipes
      [PIPE_TOP_Y, PIPE_MID_Y].forEach((py) => {
        const pipeGeo = new THREE.CylinderGeometry(0.075, 0.075, len + 0.25, 10);
        pipeGeo.rotateZ(Math.PI / 2);
        const pipe = new THREE.Mesh(pipeGeo, galvanizedMat);
        pipe.position.set(len / 2, py, -0.18);
        pipe.castShadow = true;
        eg.add(pipe);
      });

      // Vertical pipe stanchions every ~7 ft
      const bays = Math.max(1, Math.round(len / 7.0));
      for (let i = 0; i <= bays; i++) {
        const px = (i / bays) * len;
        const wx = info.x0 + info.tx * px + info.nx * 0.18;
        const wz = info.z0 + info.tz * px + info.nz * 0.18;
        tempObj.position.set(wx, PARAPET_H + (PIPE_TOP_Y - PARAPET_H) / 2, wz);
        tempObj.rotation.set(0, info.rotY, 0);
        tempObj.scale.set(1, 1, 1);
        tempObj.updateMatrix();
        barePostMatrices.push(tempObj.matrix.clone());
      }

      bareRoofGroup.add(eg);
    });

    const pipePostGeo = new THREE.CylinderGeometry(
      0.075,
      0.075,
      PIPE_TOP_Y - PARAPET_H,
      10
    );
    const barePostsInst = new THREE.InstancedMesh(
      pipePostGeo,
      galvanizedMat,
      barePostMatrices.length
    );
    barePostMatrices.forEach((m, idx) => barePostsInst.setMatrixAt(idx, m));
    barePostsInst.castShadow = true;
    barePostsInst.receiveShadow = true;
    bareRoofGroup.add(barePostsInst);
  }

  // 3D. Existing Rooftop Mechanical Details (2 Weathered HVAC Units, Ducting,
  // Exhaust Fans, Conduit Runs, Roof Hatch, & OSHA Warning Stripes)
  const buildHvacUnit = (x, z, w, h, d, rotY, ductToWallLen) => {
    const unit = new THREE.Group();
    unit.position.set(x, 0, z);
    unit.rotation.y = rotY;

    // Steel equipment curb / rail base
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.6, 0.75, d + 0.6),
      darkAnodizedMat
    );
    curb.position.y = 0.375;
    curb.castShadow = true;
    curb.receiveShadow = true;
    unit.add(curb);

    // Main weathered galvanized AHU box
    const body = new THREE.Mesh(
      makeWorldBoxGeometry(w, h, d),
      weatheredHvacMat
    );
    body.position.y = 0.75 + h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    unit.add(body);

    // Recessed access panel seams & latches
    for (let i = -1; i <= 1; i++) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.26, h * 0.72, 0.08),
        galvanizedMat
      );
      panel.position.set(i * (w * 0.31), 0.75 + h * 0.5, d / 2 + 0.02);
      unit.add(panel);
    }

    // Dark intake louver bank on one side
    const louverBack = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.42, h * 0.58, 0.14),
      interiorDarkMat
    );
    louverBack.position.set(-w * 0.22, 0.75 + h * 0.54, -d / 2 - 0.03);
    unit.add(louverBack);
    for (let s = 0; s < 6; s++) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.44, 0.08, 0.2),
        galvanizedMat
      );
      slat.position.set(
        -w * 0.22,
        0.75 + h * 0.3 + s * (h * 0.095),
        -d / 2 - 0.06
      );
      unit.add(slat);
    }

    // Twin top condenser fan shrouds + fan blades
    [-w * 0.24, w * 0.24].forEach((fx) => {
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(1.55, 1.65, 0.7, 18),
        darkAnodizedMat
      );
      shroud.position.set(fx, 0.75 + h + 0.35, 0);
      shroud.castShadow = true;
      unit.add(shroud);

      const fanCore = new THREE.Mesh(
        new THREE.CylinderGeometry(1.42, 1.42, 0.15, 16),
        interiorDarkMat
      );
      fanCore.position.set(fx, 0.75 + h + 0.58, 0);
      unit.add(fanCore);

      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.06, 0.32),
          galvanizedMat
        );
        blade.position.set(fx, 0.75 + h + 0.67, 0);
        blade.rotation.y = (b * Math.PI) / 3;
        unit.add(blade);
      }
    });

    // Insulated galvanized sheet-metal duct run + elbow into roof/wall
    if (ductToWallLen > 0) {
      const duct = new THREE.Mesh(
        new THREE.BoxGeometry(ductToWallLen, 2.2, 2.5),
        galvanizedMat
      );
      duct.position.set(w / 2 + ductToWallLen / 2, 2.6, 0);
      duct.castShadow = true;
      duct.receiveShadow = true;
      unit.add(duct);

      // Duct support stanchions
      for (let dx = 2.5; dx < ductToWallLen; dx += 4.5) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 1.5, 2.8),
          darkAnodizedMat
        );
        leg.position.set(w / 2 + dx, 0.75, 0);
        leg.castShadow = true;
        unit.add(leg);
      }
    }

    // Electrical disconnect box on unistrut post
    const discPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 3.6, 0.18),
      galvanizedMat
    );
    discPost.position.set(-w / 2 - 0.85, 1.8, d / 2 - 0.4);
    unit.add(discPost);

    const discBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.25, 0.55),
      weatheredHvacMat
    );
    discBox.position.set(-w / 2 - 0.85, 3.1, d / 2 - 0.4);
    discBox.castShadow = true;
    unit.add(discBox);

    bareRoofGroup.add(unit);
  };

  // AHU #1 in the main north-east strength area (with duct connecting into East wall)
  buildHvacUnit(92, -22, 12.0, 5.4, 6.2, 0, 13.8);
  // AHU #2 in the south-central zone (with duct heading into South terracotta wall)
  buildHvacUnit(68, 11, 10.5, 4.8, 5.4, -Math.PI / 2, 10.6);

  // Classic spun-aluminum rooftop exhaust fans ("mushroom" vents)
  const buildExhaustFan = (x, z, scale = 1) => {
    const fan = new THREE.Group();
    fan.position.set(x, 0, z);
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(2.2 * scale, 1.1 * scale, 2.2 * scale),
      darkAnodizedMat
    );
    curb.position.y = 0.55 * scale;
    curb.castShadow = true;
    fan.add(curb);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15 * scale, 1.65 * scale, 1.25 * scale, 16),
      galvanizedMat
    );
    hood.position.y = 1.65 * scale;
    hood.castShadow = true;
    fan.add(hood);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95 * scale, 1.2 * scale, 0.25 * scale, 16),
      silverAluminumMat
    );
    cap.position.y = 2.38 * scale;
    fan.add(cap);
    bareRoofGroup.add(fan);
  };
  buildExhaustFan(79, -38, 0.95);
  buildExhaustFan(48, 21, 0.85);
  buildExhaustFan(7.5, 58, 0.9);
  buildExhaustFan(7.0, 110, 0.85);

  // Rooftop Access Hatch (Bilco-style galvanized metal hatch + yellow safety grab rail)
  {
    const hatch = new THREE.Group();
    hatch.position.set(82, 0, -4);

    const hCurb = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.15, 4.4),
      galvanizedMat
    );
    hCurb.position.y = 0.575;
    hCurb.castShadow = true;
    hCurb.receiveShadow = true;
    hatch.add(hCurb);

    const hLid = new THREE.Mesh(
      new THREE.BoxGeometry(4.15, 0.24, 4.75),
      silverAluminumMat
    );
    hLid.position.y = 1.26;
    hLid.castShadow = true;
    hatch.add(hLid);

    const safetyYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.42,
      metalness: 0.35
    });
    const grabPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 3.8, 10),
      safetyYellowMat
    );
    grabPost.position.set(2.35, 1.9, 1.6);
    grabPost.castShadow = true;
    hatch.add(grabPost);

    bareRoofGroup.add(hatch);
  }

  // Galvanized EMT Conduit Runs on Rubber Sleeper Blocks
  const addConduitRun = (x0, z0, x1, z1) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(-dz, dx);

    const runGroup = new THREE.Group();
    runGroup.position.set(x0, 0, z0);
    runGroup.rotation.y = angle;

    // Twin parallel EMT conduit pipes
    [-0.24, 0.24].forEach((offsetZ) => {
      const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, len, 8);
      pipeGeo.rotateZ(Math.PI / 2);
      const pipe = new THREE.Mesh(pipeGeo, galvanizedMat);
      pipe.position.set(len / 2, 0.36, offsetZ);
      pipe.castShadow = true;
      runGroup.add(pipe);
    });

    // Rubber sleeper support blocks every 8 ft
    const sleeperCount = Math.max(2, Math.floor(len / 8));
    for (let i = 0; i <= sleeperCount; i++) {
      const sx = (i / sleeperCount) * len;
      const sleeper = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.28, 1.05),
        rubberPadMat
      );
      sleeper.position.set(sx, 0.14, 0);
      sleeper.castShadow = true;
      runGroup.add(sleeper);
    }

    bareRoofGroup.add(runGroup);
  };

  addConduitRun(92, -46.5, 92, -25.5);
  addConduitRun(86, -22, 68, 8);
  addConduitRun(12.2, 32, 10.6, 122);

  // OSHA Yellow/Black Hazard Warning Stripes along roof edge setback & around hatch/HVAC
  const hazardBaseTex = createHazardStripeTexture();
  const addHazardStrip = (x0, z0, x1, z1, width = 0.75) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const tex = hazardBaseTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, len / 3.5), 1);

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, width), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.rotation.z = -Math.atan2(dz, dx);
    strip.position.set((x0 + x1) / 2, 0.018, (z0 + z1) / 2);
    strip.receiveShadow = true;
    bareRoofGroup.add(strip);
  };

  // Edge safety setback stripes overlooking pools & around roof hatch
  addHazardStrip(55.5, 11.0, 74.0, -45.5, 0.75);
  addHazardStrip(4.0, 141.0, 4.0, 6.0, 0.75);
  addHazardStrip(78.5, -7.8, 85.5, -7.8, 0.55);
  addHazardStrip(78.5, -0.2, 85.5, -0.2, 0.55);

  group.add(proposedGroup);
  group.add(bareRoofGroup);

  function setProposedVisible(visible) {
    const showProposed = Boolean(visible);
    proposedGroup.visible = showProposed;
    bareRoofGroup.visible = !showProposed;
  }

  setProposedVisible(true);

  return {
    group,
    proposedGroup,
    bareRoofGroup,
    setProposedVisible
  };
}
