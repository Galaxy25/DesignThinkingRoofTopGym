import * as THREE from 'three';
import { DOWNLOADED_MODELS, loadNormalizedGLB } from './assetLoader.js';
import { createRealCampusMap } from './realCampusMap.js';

// Deterministic PRNG so trees, campus buildings, and SLO hills are consistent every load
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value-noise helper for natural San Luis Obispo hills & chaparral variation
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function cloneTexture(tex, repeatX, repeatY) {
  const c = tex.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(repeatX, repeatY);
  if (c.image) c.needsUpdate = true;
  return c;
}

// Clean, bright California warm-tan poured architectural concrete pool deck with saw-cut joints
// (Replaces dark interlocking cobblestone texture to match the real Cal Poly Rec Center LEED Gold deck)
function createArchitecturalPoolDeckTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(43107);

  // Base warm-buff California poured concrete tone (calibrated not to clip under midday sun)
  ctx.fillStyle = '#d8cec0';
  ctx.fillRect(0, 0, size, size);

  // Subtle large-format 4x4 architectural concrete slab variation (each slab ~5-6 ft)
  const panels = 4;
  const step = size / panels;
  for (let gy = 0; gy < panels; gy++) {
    for (let gx = 0; gx < panels; gx++) {
      const shift = Math.floor((rng() - 0.5) * 9);
      ctx.fillStyle = `rgb(${216 + shift}, ${206 + shift}, ${192 + shift})`;
      ctx.fillRect(gx * step + 1, gy * step + 1, step - 2, step - 2);
    }
  }

  // Fine broom-finish aggregate grain
  for (let i = 0; i < 18000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const d = Math.floor((rng() - 0.5) * 16);
    ctx.fillStyle = `rgba(${198 + d}, ${188 + d}, ${174 + d}, 0.34)`;
    ctx.fillRect(x, y, 2.2, 1.2);
  }

  // Crisp narrow architectural saw-cut expansion joints
  ctx.strokeStyle = 'rgba(128, 118, 105, 0.42)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= panels; g++) {
    const p = g * step;
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
  }

  // Subtle sunlit bevel highlight along joint edges
  ctx.strokeStyle = 'rgba(245, 240, 232, 0.25)';
  ctx.lineWidth = 1;
  for (let g = 0; g < panels; g++) {
    const p = g * step + 2;
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 12);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DECK_Y = -10.7;

// Pool specifications matching Cal Poly Rec Center aquatic center below the rooftop
const LAP_POOL = {
  cx: 0,
  cz: -37,
  width: 85, // X span (-42.5 .. +42.5)
  depth: 42, // Z span (-58 .. -16)
  basinDepth: 5.6
};

const LEISURE_POOL = {
  cx: -25,
  cz: 107,
  width: 35, // X span (-42.5 .. -7.5)
  depth: 55, // Z span (79.5 .. 134.5)
  basinDepth: 3.8
};

// Shared SLO terrain elevation function (world X, Z in feet relative to campus center)
const TERRAIN_CENTER_X = 30;
const TERRAIN_CENTER_Z = 30;

function sampleSloHillHeight(wx, wz) {
  const dx = wx - TERRAIN_CENTER_X;
  const dz = wz - TERRAIN_CENTER_Z;
  const r = Math.hypot(dx, dz);
  if (r <= 540) return DECK_Y - 0.5;

  const angle = Math.atan2(dz, dx); // 0 = East (+X), PI/2 = South (+Z), PI/-PI = West (-X), -PI/2 = North (-Z)
  const radialT = THREE.MathUtils.clamp((r - 540) / 1450, 0, 1);
  const riseEnvelope = Math.pow(radialT, 1.38) * (1 - 0.14 * Math.pow(Math.max(0, (r - 1850) / 450), 2));

  // Base rolling California coastal foothills
  const broad = fbm2D(wx * 0.0014 + 3.1, wz * 0.0014 - 1.7, 4);
  const ridge = 1 - Math.abs(fbm2D(wx * 0.0026 - 4.2, wz * 0.0026 + 2.8, 3) * 2 - 1);
  let h = (65 + broad * 155 + ridge * 75) * riseEnvelope;

  // Iconic SLO landmarks around the 360-degree horizon:
  // 1. Bishop Peak (NW/W craggy volcanic morro, prominent Nine Sisters peak)
  const bishopAngleDiff = Math.atan2(Math.sin(angle - (-2.55)), Math.cos(angle - (-2.55)));
  const bishopFactor = Math.exp(-Math.pow(bishopAngleDiff / 0.34, 2)) * Math.exp(-Math.pow((r - 1650) / 560, 2));
  h += bishopFactor * 340 * (0.75 + 0.35 * ridge);

  // 2. Cerro San Luis / Madonna Mountain (SW iconic peak)
  const madonnaAngleDiff = Math.atan2(Math.sin(angle - 2.45), Math.cos(angle - 2.45));
  const madonnaFactor = Math.exp(-Math.pow(madonnaAngleDiff / 0.42, 2)) * Math.exp(-Math.pow((r - 1520) / 520, 2));
  h += madonnaFactor * 290 * (0.8 + 0.25 * broad);

  // 3. Poly Canyon / Cuesta Ridge foothills (N / NE)
  const polyAngleDiff = Math.atan2(Math.sin(angle - (-0.85)), Math.cos(angle - (-0.85)));
  const polyFactor = Math.exp(-Math.pow(polyAngleDiff / 0.58, 2)) * Math.exp(-Math.pow((r - 1420) / 600, 2));
  h += polyFactor * 230;

  // 4. Eastern hillside ridge hosting the iconic white Cal Poly "P"
  // Smooth, broad slope facing West toward campus around angle ≈ -0.15 rad (+X, slightly -Z)
  const pRidgeAngleDiff = Math.atan2(Math.sin(angle - (-0.15)), Math.cos(angle - (-0.15)));
  const pRidgeFactor = Math.exp(-Math.pow(pRidgeAngleDiff / 0.48, 2)) * Math.exp(-Math.pow((r - 1220) / 480, 2));
  h += pRidgeFactor * 245;

  // Gentle valley opening toward downtown SLO / ocean (South-Southwest)
  const valleyAngleDiff = Math.atan2(Math.sin(angle - 1.55), Math.cos(angle - 1.55));
  const valleyCut = Math.exp(-Math.pow(valleyAngleDiff / 0.48, 2));
  h *= 1 - 0.45 * valleyCut;

  return DECK_Y - 0.5 + h;
}

export function createCampusContext(textures) {
  const rand = mulberry32(80501);
  const group = new THREE.Group();
  group.name = 'campus-context';

  const animatedWaterTextures = [];
  const swayingPalmCrowns = [];

  // Shared materials
  const copingMat = new THREE.MeshStandardMaterial({
    color: 0xf1ece1,
    roughness: 0.58,
    metalness: 0.04
  });
  const stainlessMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2e8,
    roughness: 0.22,
    metalness: 0.9
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x222726,
    roughness: 0.5,
    metalness: 0.65
  });
  const concreteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd2cab9,
    roughness: 0.82,
    metalness: 0.02
  });
  const calPolyGreenMat = new THREE.MeshStandardMaterial({
    color: 0x154734,
    roughness: 0.72,
    metalness: 0.04
  });
  const umbrellaCreamMat = new THREE.MeshStandardMaterial({
    color: 0xf4ecd8,
    roughness: 0.76,
    metalness: 0.02
  });
  const calPolyGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc9961d,
    roughness: 0.6,
    metalness: 0.15
  });
  const woodBenchMat = new THREE.MeshStandardMaterial({
    color: 0x8f6642,
    roughness: 0.78,
    metalness: 0.04
  });

  // Real downloaded Cal Poly SLO satellite imagery, 7km Terrarium DEM hills, and 411 OSM buildings
  const realCampusMap = createRealCampusMap();
  group.add(realCampusMap.group);

  // Fallback procedural surroundings (hidden automatically as soon as realCampusMap finishes loading)
  const fallbackSurroundingsGroup = new THREE.Group();
  fallbackSurroundingsGroup.name = 'fallback-procedural-surroundings';
  group.add(fallbackSurroundingsGroup);

  if (realCampusMap.ready && typeof realCampusMap.ready.then === 'function') {
    realCampusMap.ready
      .then((res) => {
        if (res && res.loaded) {
          fallbackSurroundingsGroup.visible = false;
        }
      })
      .catch(() => {
        // Keep procedural fallback visible if local map assets fail to load
      });
  }

  // =========================================================================
  // 1. CONTINUOUS CAMPUS GROUND & TRAVERTINE POOL DECK (y = -10.7)
  // =========================================================================
  {
    // Wide seamless campus ground apron beneath everything out to the mountain ring (fallback only)
    const outerGroundGeo = new THREE.CircleGeometry(660, 64);
    outerGroundGeo.rotateX(-Math.PI / 2);
    const outerGroundMat = new THREE.MeshStandardMaterial({
      color: 0x8b9267,
      roughness: 0.96,
      metalness: 0.0
    });
    const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
    outerGround.position.set(TERRAIN_CENTER_X, DECK_Y - 0.55, TERRAIN_CENTER_Z);
    outerGround.receiveShadow = true;
    fallbackSurroundingsGroup.add(outerGround);

    // Subtle campus perimeter concrete plazas, roads, and athletic turf patches (fallback only)
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x5c5e61,
      roughness: 0.92
    });
    const westRoad = new THREE.Mesh(new THREE.PlaneGeometry(36, 760), roadMat);
    westRoad.rotation.x = -Math.PI / 2;
    westRoad.position.set(-148, DECK_Y - 0.42, 40);
    westRoad.receiveShadow = true;
    fallbackSurroundingsGroup.add(westRoad);

    const northRoad = new THREE.Mesh(new THREE.PlaneGeometry(760, 34), roadMat);
    northRoad.rotation.x = -Math.PI / 2;
    northRoad.position.set(30, DECK_Y - 0.42, -162);
    northRoad.receiveShadow = true;
    fallbackSurroundingsGroup.add(northRoad);

    // Intramural sports field lawn to the West (fallback only)
    const fieldMat = new THREE.MeshStandardMaterial({
      color: 0x587d45,
      roughness: 0.92
    });
    const imField = new THREE.Mesh(new THREE.PlaneGeometry(175, 290), fieldMat);
    imField.rotation.x = -Math.PI / 2;
    imField.position.set(-280, DECK_Y - 0.4, 30);
    imField.receiveShadow = true;
    fallbackSurroundingsGroup.add(imField);

    // Crisp white field markings on Intramural lawn
    const fieldLineMat = new THREE.MeshBasicMaterial({ color: 0xe6eee0 });
    const imOutline = new THREE.Mesh(new THREE.RingGeometry(24, 25.2, 36), fieldLineMat);
    imOutline.rotation.x = -Math.PI / 2;
    imOutline.position.set(-280, DECK_Y - 0.36, 30);
    fallbackSurroundingsGroup.add(imOutline);

    // Tennis/basketball courts to the Northwest (fallback only)
    const courtMat = new THREE.MeshStandardMaterial({ color: 0x3b6c5c, roughness: 0.84 });
    const courtSurroundMat = new THREE.MeshStandardMaterial({ color: 0x7e4c41, roughness: 0.88 });
    const courtPad = new THREE.Mesh(new THREE.PlaneGeometry(130, 120), courtSurroundMat);
    courtPad.rotation.x = -Math.PI / 2;
    courtPad.position.set(-255, DECK_Y - 0.4, -225);
    courtPad.receiveShadow = true;
    fallbackSurroundingsGroup.add(courtPad);
    for (let i = 0; i < 2; i++) {
      const innerCourt = new THREE.Mesh(new THREE.PlaneGeometry(46, 86), courtMat);
      innerCourt.rotation.x = -Math.PI / 2;
      innerCourt.position.set(-282 + i * 54, DECK_Y - 0.36, -225);
      innerCourt.receiveShadow = true;
      fallbackSurroundingsGroup.add(innerCourt);
    }

    // Main Poured Architectural Concrete Pool Deck with REAL recessed cutouts for both pools
    // Footprint trimmed to exact Rec Center aquatic deck boundaries (leaving real south sand volleyball courts uncovered!)
    const minX = -96;
    const maxX = 120;
    const minZ = -102;
    const maxZ = 169;

    // In Shape coordinates, (sx, sy) = (x, -z) so rotateX(-PI/2) maps (sx, sy, 0) -> (x, 0, z) with +Y normal
    const deckShape = new THREE.Shape();
    deckShape.moveTo(minX, -minZ);
    deckShape.lineTo(maxX, -minZ);
    deckShape.lineTo(maxX, -maxZ);
    deckShape.lineTo(minX, -maxZ);
    deckShape.closePath();

    const addRectHole = (cx, cz, w, d) => {
      const x0 = cx - w / 2;
      const x1 = cx + w / 2;
      const z0 = cz - d / 2;
      const z1 = cz + d / 2;
      const hole = new THREE.Path();
      hole.moveTo(x0, -z0);
      hole.lineTo(x0, -z1);
      hole.lineTo(x1, -z1);
      hole.lineTo(x1, -z0);
      hole.closePath();
      deckShape.holes.push(hole);
    };

    addRectHole(LAP_POOL.cx, LAP_POOL.cz, LAP_POOL.width, LAP_POOL.depth);
    addRectHole(LEISURE_POOL.cx, LEISURE_POOL.cz, LEISURE_POOL.width, LEISURE_POOL.depth);

    const deckGeo = new THREE.ShapeGeometry(deckShape);
    deckGeo.rotateX(-Math.PI / 2);

    // Normalize UVs to [0..1] across the deck so architectural saw-cut concrete joints tile cleanly
    const posAttr = deckGeo.attributes.position;
    const uvAttr = deckGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      uvAttr.setXY(i, (vx - minX) / (maxX - minX), (vz - minZ) / (maxZ - minZ));
    }
    uvAttr.needsUpdate = true;

    const pouredDeckMap = createArchitecturalPoolDeckTexture();
    const deckNormalMap = textures.concreteNormal ? cloneTexture(textures.concreteNormal, 14, 18) : null;
    const deckRoughnessMap = textures.concreteRoughness ? cloneTexture(textures.concreteRoughness, 14, 18) : null;

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pouredDeckMap,
      normalMap: deckNormalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: deckRoughnessMap,
      roughness: deckRoughnessMap ? 0.92 : 0.84,
      metalness: 0.02
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.y = DECK_Y;
    deckMesh.receiveShadow = true;
    group.add(deckMesh);

    // Subtle concrete apron curb around outer edge of pool deck
    const curbHeight = 0.85;
    const deckW = maxX - minX;
    const deckD = maxZ - minZ;
    const deckCX = (minX + maxX) / 2;
    const deckCZ = (minZ + maxZ) / 2;
    const northCurb = new THREE.Mesh(new THREE.BoxGeometry(deckW, curbHeight, 1.4), concreteTrimMat);
    northCurb.position.set(deckCX, DECK_Y - curbHeight / 2, minZ);
    group.add(northCurb);
    const southCurb = new THREE.Mesh(new THREE.BoxGeometry(deckW, curbHeight, 1.4), concreteTrimMat);
    southCurb.position.set(deckCX, DECK_Y - curbHeight / 2, maxZ);
    group.add(southCurb);
    const westCurb = new THREE.Mesh(new THREE.BoxGeometry(1.4, curbHeight, deckD), concreteTrimMat);
    westCurb.position.set(minX, DECK_Y - curbHeight / 2, deckCZ);
    group.add(westCurb);
  }

  // =========================================================================
  // 2. POOL BUILDER HELPER (Recessed Tiled Basin, Coping, Ladders, Water)
  // =========================================================================
  function buildPoolBasinAndCoping(spec, waterRepeatX, waterRepeatY, waterSpeedX, waterSpeedY) {
    const poolGroup = new THREE.Group();
    const { cx, cz, width, depth, basinDepth } = spec;
    const floorY = DECK_Y - basinDepth;
    const waterY = DECK_Y + 0.25; // Raised coping rim goes to DECK_Y + 0.52 so water sits cleanly below coping lip
    const copingTopY = DECK_Y + 0.52;
    const wallHeight = copingTopY - floorY;

    // Pool floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x9cdde8,
      roughness: 0.55,
      metalness: 0.04
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, floorY, cz);
    floor.receiveShadow = true;
    poolGroup.add(floor);

    // Interior pool plaster walls + deep-blue waterline tile band
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x76c7d9,
      roughness: 0.45,
      metalness: 0.05
    });
    const tileBandMat = new THREE.MeshStandardMaterial({
      color: 0x155d87,
      roughness: 0.24,
      metalness: 0.12
    });

    const wallSpecs = [
      // North wall (facing +Z)
      { x: cx, z: cz - depth / 2, w: width, rotY: 0 },
      // South wall (facing -Z)
      { x: cx, z: cz + depth / 2, w: width, rotY: Math.PI },
      // West wall (facing +X)
      { x: cx - width / 2, z: cz, w: depth, rotY: Math.PI / 2 },
      // East wall (facing -X)
      { x: cx + width / 2, z: cz, w: depth, rotY: -Math.PI / 2 }
    ];

    wallSpecs.forEach((ws) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(ws.w, wallHeight), wallMat);
      wall.position.set(ws.x, floorY + wallHeight / 2, ws.z);
      wall.rotation.y = ws.rotY;
      wall.receiveShadow = true;
      poolGroup.add(wall);

      // Ceramic dark-blue waterline tile trim near top of wall
      const band = new THREE.Mesh(new THREE.PlaneGeometry(ws.w, 0.85), tileBandMat);
      const inset = 0.03;
      const nx = Math.sin(ws.rotY) * inset;
      const nz = Math.cos(ws.rotY) * inset;
      band.position.set(ws.x + nx, copingTopY - 0.5, ws.z + nz);
      band.rotation.y = ws.rotY;
      poolGroup.add(band);
    });

    // Raised white travertine coping rim framing the pool
    const copingW = 1.9;
    const copingH = copingTopY - DECK_Y;
    const copingY = DECK_Y + copingH / 2;

    const northCoping = new THREE.Mesh(new THREE.BoxGeometry(width + copingW * 2, copingH, copingW), copingMat);
    northCoping.position.set(cx, copingY, cz - depth / 2 - copingW / 2);
    northCoping.castShadow = true;
    northCoping.receiveShadow = true;
    poolGroup.add(northCoping);

    const southCoping = new THREE.Mesh(new THREE.BoxGeometry(width + copingW * 2, copingH, copingW), copingMat);
    southCoping.position.set(cx, copingY, cz + depth / 2 + copingW / 2);
    southCoping.castShadow = true;
    southCoping.receiveShadow = true;
    poolGroup.add(southCoping);

    const westCoping = new THREE.Mesh(new THREE.BoxGeometry(copingW, copingH, depth), copingMat);
    westCoping.position.set(cx - width / 2 - copingW / 2, copingY, cz);
    westCoping.castShadow = true;
    westCoping.receiveShadow = true;
    poolGroup.add(westCoping);

    const eastCoping = new THREE.Mesh(new THREE.BoxGeometry(copingW, copingH, depth), copingMat);
    eastCoping.position.set(cx + width / 2 + copingW / 2, copingY, cz);
    eastCoping.castShadow = true;
    eastCoping.receiveShadow = true;
    poolGroup.add(eastCoping);

    // Animated shimmering translucent water surface
    const wMap = cloneTexture(textures.waterMap, waterRepeatX, waterRepeatY);
    const wBump = cloneTexture(textures.waterBump, waterRepeatX * 1.35, waterRepeatY * 1.35);

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x3ec4e0,
      map: wMap,
      bumpMap: wBump,
      bumpScale: 0.24,
      roughness: 0.11,
      metalness: 0.08,
      reflectivity: 0.9,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.35
    });

    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.06, depth - 0.06, 1, 1), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(cx, waterY, cz);
    waterMesh.receiveShadow = true;
    poolGroup.add(waterMesh);

    animatedWaterTextures.push({
      map: wMap,
      bump: wBump,
      speedX: waterSpeedX,
      speedY: waterSpeedY
    });

    return { poolGroup, floorY, waterY, copingTopY };
  }

  function addPoolLadder(parent, x, z, rotY) {
    const ladder = new THREE.Group();
    const railR = 0.09;
    const rungGeo = new THREE.BoxGeometry(1.5, 0.08, 0.26);
    const vertGeo = new THREE.CylinderGeometry(railR, railR, 4.4, 10);
    const archGeo = new THREE.TorusGeometry(0.7, railR, 10, 14, Math.PI);

    [-0.8, 0.8].forEach((side) => {
      // Submerged vertical rail
      const vert = new THREE.Mesh(vertGeo, stainlessMat);
      vert.position.set(side, -0.4, 0.35);
      vert.castShadow = true;
      ladder.add(vert);

      // Curved handrail loop up onto deck
      const arch = new THREE.Mesh(archGeo, stainlessMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(side, 1.8, -0.35);
      arch.castShadow = true;
      ladder.add(arch);

      // Deck anchor post
      const anchor = new THREE.Mesh(new THREE.CylinderGeometry(railR, railR, 1.8, 10), stainlessMat);
      anchor.position.set(side, 0.9, -1.05);
      anchor.castShadow = true;
      ladder.add(anchor);
    });

    for (let i = 0; i < 4; i++) {
      const rung = new THREE.Mesh(rungGeo, stainlessMat);
      rung.position.set(0, -0.3 - i * 0.85, 0.35);
      ladder.add(rung);
    }

    ladder.position.set(x, DECK_Y + 0.52, z);
    ladder.rotation.y = rotY;
    parent.add(ladder);
  }

  // =========================================================================
  // 3. 50-METER LAP POOL at (0, -10.0, -37), size 85 x 42 ft
  // =========================================================================
  {
    const { poolGroup, floorY, waterY, copingTopY } = buildPoolBasinAndCoping(
      LAP_POOL,
      5.5,
      2.8,
      0.042,
      0.024
    );

    const laneCount = 8;
    const laneWidth = LAP_POOL.depth / laneCount; // 5.25 ft per lane
    const startZ = LAP_POOL.cz - LAP_POOL.depth / 2;
    const laneLineMat = new THREE.MeshStandardMaterial({
      color: 0x0b2a47,
      roughness: 0.7
    });

    // Underwater painted dark lane lines + end T-bars
    const lineLen = LAP_POOL.width - 9.0;
    const mainStripeGeo = new THREE.PlaneGeometry(lineLen, 0.72);
    const tBarGeo = new THREE.PlaneGeometry(0.75, 2.7);

    for (let i = 0; i < laneCount; i++) {
      const lz = startZ + (i + 0.5) * laneWidth;

      const stripe = new THREE.Mesh(mainStripeGeo, laneLineMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(LAP_POOL.cx, floorY + 0.04, lz);
      poolGroup.add(stripe);

      [-lineLen / 2, lineLen / 2].forEach((tx) => {
        const tBar = new THREE.Mesh(tBarGeo, laneLineMat);
        tBar.rotation.x = -Math.PI / 2;
        tBar.position.set(LAP_POOL.cx + tx, floorY + 0.045, lz);
        poolGroup.add(tBar);
      });
    }

    // Floating lane dividers (7 ropes) using InstancedMesh for crisp 60fps performance
    const dividerCount = laneCount - 1;
    const buoysPerLine = 84;
    const totalBuoys = dividerCount * buoysPerLine;
    const buoyGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.52, 8);
    buoyGeo.rotateZ(Math.PI / 2);
    const buoyMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.05
    });
    const buoyMesh = new THREE.InstancedMesh(buoyGeo, buoyMat, totalBuoys);
    const dummy = new THREE.Object3D();
    const cRed = new THREE.Color(0xd93829);
    const cGreen = new THREE.Color(0x154734);
    const cGold = new THREE.Color(0xe6ae29);
    const cWhite = new THREE.Color(0xf4f7fa);

    let bi = 0;
    const spanStart = LAP_POOL.cx - LAP_POOL.width / 2 + 0.7;
    const spanStep = (LAP_POOL.width - 1.4) / (buoysPerLine - 1);

    for (let d = 1; d < laneCount; d++) {
      const dz = startZ + d * laneWidth;
      // Stainless tension cable
      const cable = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, LAP_POOL.width - 0.4, 6),
        stainlessMat
      );
      cable.rotation.z = Math.PI / 2;
      cable.position.set(LAP_POOL.cx, waterY + 0.02, dz);
      poolGroup.add(cable);

      for (let k = 0; k < buoysPerLine; k++) {
        const bx = spanStart + k * spanStep;
        dummy.position.set(bx, waterY + 0.04, dz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        buoyMesh.setMatrixAt(bi, dummy.matrix);

        // Competition lane color coding: red 5m end zones, alternating Cal Poly green/gold/white mid-pool
        const distFromEnd = Math.min(k, buoysPerLine - 1 - k);
        let col = cWhite;
        if (distFromEnd < 11) {
          col = cRed;
        } else if (Math.abs(k - buoysPerLine / 2) < 2) {
          col = cGold;
        } else {
          col = Math.floor(k / 3) % 2 === 0 ? cGreen : cWhite;
        }
        buoyMesh.setColorAt(bi, col);
        bi++;
      }
    }
    buoyMesh.instanceMatrix.needsUpdate = true;
    if (buoyMesh.instanceColor) buoyMesh.instanceColor.needsUpdate = true;
    poolGroup.add(buoyMesh);

    // 8 Stainless Starting Blocks along the East end (visible directly below the rooftop glass overlook)
    const blockTopMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f7,
      roughness: 0.6,
      metalness: 0.08
    });
    const blockGripMat = new THREE.MeshStandardMaterial({
      color: 0x154734,
      roughness: 0.85
    });
    const blockX = LAP_POOL.cx + LAP_POOL.width / 2 + 1.15;

    for (let i = 0; i < laneCount; i++) {
      const bz = startZ + (i + 0.5) * laneWidth;
      const block = new THREE.Group();

      // Stainless angled pedestal
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.85, 1.3), stainlessMat);
      ped.position.set(0.2, 0.92, 0);
      ped.castShadow = true;
      block.add(ped);

      // Sloped non-slip launching platform
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.2, 1.85), blockTopMat);
      top.position.set(-0.22, 1.92, 0);
      top.rotation.z = 0.14;
      top.castShadow = true;
      block.add(top);

      // Non-slip dark green traction pad
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 1.65), blockGripMat);
      pad.position.set(-0.22, 2.03, 0);
      pad.rotation.z = 0.14;
      block.add(pad);

      // Backstroke stainless handgrip bar
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 8), stainlessMat);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(-0.85, 0.55, 0);
      block.add(grip);

      block.position.set(blockX, copingTopY, bz);
      poolGroup.add(block);
    }

    // Backstroke pennant flag lines at 15 ft from each end
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.13, 8.2, 10);
    const flagGeo = new THREE.ConeGeometry(0.42, 0.95, 3);
    flagGeo.rotateX(Math.PI);
    const flagColors = [calPolyGreenMat, calPolyGoldMat, umbrellaCreamMat];

    [-LAP_POOL.width / 2 + 15, LAP_POOL.width / 2 - 15].forEach((fx) => {
      const worldX = LAP_POOL.cx + fx;
      [-LAP_POOL.depth / 2 - 2.4, LAP_POOL.depth / 2 + 2.4].forEach((fz) => {
        const pole = new THREE.Mesh(poleGeo, stainlessMat);
        pole.position.set(worldX, DECK_Y + 4.1, LAP_POOL.cz + fz);
        pole.castShadow = true;
        poolGroup.add(pole);
      });

      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, LAP_POOL.depth + 4.8, 6),
        darkIronMat
      );
      wire.rotation.x = Math.PI / 2;
      wire.position.set(worldX, DECK_Y + 7.75, LAP_POOL.cz);
      poolGroup.add(wire);

      const numFlags = 24;
      for (let f = 0; f < numFlags; f++) {
        const fz = startZ + 0.8 + (f / (numFlags - 1)) * (LAP_POOL.depth - 1.6);
        const flag = new THREE.Mesh(flagGeo, flagColors[f % flagColors.length]);
        flag.position.set(worldX, DECK_Y + 7.25, fz);
        poolGroup.add(flag);
      }
    });

    // Pool deck ladders on North and South sides
    addPoolLadder(poolGroup, LAP_POOL.cx - 34, LAP_POOL.cz - LAP_POOL.depth / 2, 0);
    addPoolLadder(poolGroup, LAP_POOL.cx + 31, LAP_POOL.cz - LAP_POOL.depth / 2, 0);
    addPoolLadder(poolGroup, LAP_POOL.cx - 34, LAP_POOL.cz + LAP_POOL.depth / 2, Math.PI);
    addPoolLadder(poolGroup, LAP_POOL.cx + 31, LAP_POOL.cz + LAP_POOL.depth / 2, Math.PI);

    group.add(poolGroup);
  }

  // =========================================================================
  // 4. LEISURE POOL at (-25, -10.0, 107), size 35 x 55 ft
  // =========================================================================
  {
    const { poolGroup, floorY } = buildPoolBasinAndCoping(
      LEISURE_POOL,
      2.8,
      4.2,
      -0.026,
      0.036
    );

    // Underwater wide shallow entry steps along the North end
    const stepMat = new THREE.MeshStandardMaterial({
      color: 0xb7e7f0,
      roughness: 0.5
    });
    for (let s = 0; s < 4; s++) {
      const stepDepth = 1.8;
      const stepH = 0.72 * (4 - s);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(LEISURE_POOL.width - 0.15, stepH, stepDepth),
        stepMat
      );
      step.position.set(
        LEISURE_POOL.cx,
        floorY + stepH / 2,
        LEISURE_POOL.cz - LEISURE_POOL.depth / 2 + stepDepth * (s + 0.5)
      );
      step.receiveShadow = true;
      poolGroup.add(step);
    }

    // Center underwater step handrail
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7.6, 8), stainlessMat);
    rail.rotation.x = Math.PI / 2 + 0.25;
    rail.position.set(LEISURE_POOL.cx, DECK_Y + 0.8, LEISURE_POOL.cz - LEISURE_POOL.depth / 2 + 3.2);
    poolGroup.add(rail);

    // Side ladders
    addPoolLadder(poolGroup, LEISURE_POOL.cx - LEISURE_POOL.width / 2, LEISURE_POOL.cz + 18, Math.PI / 2);
    addPoolLadder(poolGroup, LEISURE_POOL.cx + LEISURE_POOL.width / 2, LEISURE_POOL.cz + 18, -Math.PI / 2);

    // Elevated Lifeguard Chair overlooking the Leisure Pool
    const lgChair = new THREE.Group();
    const legGeo = new THREE.CylinderGeometry(0.09, 0.1, 7.2, 8);
    [
      [-1.0, -1.1],
      [1.0, -1.1],
      [-1.0, 1.1],
      [1.0, 1.1]
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, stainlessMat);
      leg.position.set(lx, 3.6, lz);
      leg.castShadow = true;
      lgChair.add(leg);
    });

    // Platform & seat
    const platform = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 2.8), copingMat);
    platform.position.set(0, 5.2, 0.25);
    platform.castShadow = true;
    lgChair.add(platform);

    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 1.8), copingMat);
    seatBase.position.set(0, 6.8, -0.2);
    seatBase.castShadow = true;
    lgChair.add(seatBase);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.0, 0.22), copingMat);
    seatBack.position.set(0, 7.8, -1.05);
    seatBack.rotation.x = -0.12;
    seatBack.castShadow = true;
    lgChair.add(seatBack);

    // Ladder steps on side of lifeguard tower
    for (let r = 0; r < 5; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 1.8), stainlessMat);
      step.position.set(1.05, 1.0 + r * 0.95, 0);
      lgChair.add(step);
    }

    // Red rescue buoy hanging off the armrest
    const rescueTube = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 2.2, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
    );
    rescueTube.position.set(-1.35, 6.0, 0.2);
    rescueTube.rotation.z = 0.25;
    rescueTube.castShadow = true;
    lgChair.add(rescueTube);

    // Sun umbrella mounted on the lifeguard chair
    const lgPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6.4, 8), stainlessMat);
    lgPole.position.set(0, 9.6, -0.9);
    lgChair.add(lgPole);
    const lgCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.15, 8), calPolyGreenMat);
    lgCanopy.position.set(0, 12.6, -0.9);
    lgCanopy.castShadow = true;
    lgChair.add(lgCanopy);

    lgChair.position.set(-47.5, DECK_Y, 107);
    lgChair.rotation.y = Math.PI / 2; // Facing east across Leisure Pool
    poolGroup.add(lgChair);

    group.add(poolGroup);
  }

  // =========================================================================
  // 5. POOL DECK FURNITURE (Loungers, Cal Poly Umbrellas, Patio Tables, Fence)
  // =========================================================================
  {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x3b403e,
      roughness: 0.45,
      metalness: 0.55
    });
    const slingMat = new THREE.MeshStandardMaterial({
      color: 0xe9e1cf,
      roughness: 0.85
    });

    function createLounger(x, z, rotY) {
      const chair = new THREE.Group();
      // Main bed frame
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 4.4), frameMat);
      bed.position.set(0, 1.0, 0.6);
      bed.castShadow = true;
      chair.add(bed);

      const sling = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 4.15), slingMat);
      sling.position.set(0, 1.09, 0.6);
      chair.add(sling);

      // Reclined backrest
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 2.55), frameMat);
      back.position.set(0, 1.75, -2.55);
      back.rotation.x = 0.64;
      back.castShadow = true;
      chair.add(back);

      const backSling = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 2.35), slingMat);
      backSling.position.set(0, 1.82, -2.5);
      backSling.rotation.x = 0.64;
      chair.add(backSling);

      // Legs
      [
        [-1.0, -1.4],
        [1.0, -1.4],
        [-1.0, 2.35],
        [1.0, 2.35]
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), frameMat);
        leg.position.set(lx, 0.5, lz);
        chair.add(leg);
      });

      chair.position.set(x, DECK_Y, z);
      chair.rotation.y = rotY;
      return chair;
    }

    function createUmbrellaPatioSet(x, z, isGreen = true, withTable = true) {
      const set = new THREE.Group();

      // Weighted granite/iron umbrella base
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.32, 12), darkIronMat);
      base.position.y = 0.16;
      set.add(base);

      // Center anodized pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 8.6, 8), frameMat);
      pole.position.y = 4.3;
      pole.castShadow = true;
      set.add(pole);

      // Octagonal sloped canopy (Cal Poly forest green or warm cream)
      const canopyMat = isGreen ? calPolyGreenMat : umbrellaCreamMat;
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(5.1, 1.55, 8), canopyMat);
      canopy.position.y = 8.45;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      set.add(canopy);

      // Subtle gold finial on top
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), calPolyGoldMat);
      finial.position.y = 9.28;
      set.add(finial);

      if (withTable) {
        // Modern commercial poolside perforated dark-bronze aluminum patio table + 4 sleek sling chairs
        const tableRim = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.12, 24), frameMat);
        tableRim.position.y = 2.48;
        tableRim.castShadow = true;
        tableRim.receiveShadow = true;
        set.add(tableRim);

        const tableInlay = new THREE.Mesh(new THREE.CylinderGeometry(2.18, 2.18, 0.06, 24), copingMat);
        tableInlay.position.y = 2.54;
        tableInlay.receiveShadow = true;
        set.add(tableInlay);

        // Clean 4-leg powder-coated aluminum table spider legs
        for (let l = 0; l < 4; l++) {
          const la = (l * Math.PI) / 2 + Math.PI / 4;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 2.6, 8), frameMat);
          leg.position.set(Math.cos(la) * 1.15, 1.24, Math.sin(la) * 1.15);
          leg.rotation.z = Math.cos(la) * 0.24;
          leg.rotation.x = -Math.sin(la) * 0.24;
          set.add(leg);
        }

        // 4 modern aluminum-frame woven-sling poolside patio chairs
        for (let c = 0; c < 4; c++) {
          const ang = (c * Math.PI) / 2 + 0.4;
          const chairG = new THREE.Group();
          chairG.position.set(Math.cos(ang) * 3.15, 0, Math.sin(ang) * 3.15);
          chairG.rotation.y = -ang;

          const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.1, 1.58), frameMat);
          seatFrame.position.y = 1.48;
          seatFrame.castShadow = true;
          chairG.add(seatFrame);

          const seatSling = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 1.38), slingMat);
          seatSling.position.y = 1.54;
          chairG.add(seatSling);

          const backFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.55, 1.56), frameMat);
          backFrame.position.set(0.74, 2.25, 0);
          backFrame.rotation.z = -0.14;
          backFrame.castShadow = true;
          chairG.add(backFrame);

          const backSlingMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.32, 1.36), slingMat);
          backSlingMesh.position.set(0.7, 2.25, 0);
          backSlingMesh.rotation.z = -0.14;
          chairG.add(backSlingMesh);

          // 4 slim chair legs
          [
            [-0.68, -0.68],
            [-0.68, 0.68],
            [0.68, -0.68],
            [0.68, 0.68]
          ].forEach(([lx, lz]) => {
            const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.48, 6), frameMat);
            cLeg.position.set(lx, 0.74, lz);
            chairG.add(cLeg);
          });

          set.add(chairG);
        }
      }

      set.position.set(x, DECK_Y, z);
      return set;
    }

    const addUmbrellaSet = (ux, uz, green, tbl) => {
      group.add(createUmbrellaPatioSet(ux, uz, green, tbl));
    };

    // Lounger row West of Lap Pool
    for (let i = 0; i < 6; i++) {
      group.add(createLounger(-55, -54 + i * 7.0, Math.PI / 2));
    }
    addUmbrellaSet(-62, -47, true, false);
    addUmbrellaSet(-62, -26, false, false);

    // Lounger rows West of Leisure Pool
    for (let i = 0; i < 5; i++) {
      group.add(createLounger(-57, 84 + i * 11.2, Math.PI / 2));
      group.add(createLounger(-67, 84 + i * 11.2, Math.PI / 2));
    }
    addUmbrellaSet(-62, 90, true, false);
    addUmbrellaSet(-62, 123, false, false);

    // Additional sleek aluminum sling loungers in the shaded west terrace nook (replacing indoor armchair)
    [
      [-74, -4, Math.PI / 2],
      [-74, 6, Math.PI / 2],
      [-74, 54, Math.PI / 2]
    ].forEach(([lx, lz, ry]) => group.add(createLounger(lx, lz, ry)));

    // Sun deck plaza between Lap Pool and Leisure Pool (rich sightline from rooftop glass overlook!)
    const plazaUmbrellas = [
      [-16, 18, true, true],
      [-36, 22, false, true],
      [-58, 20, true, true],
      [-24, 48, false, true],
      [-48, 52, true, true]
    ];
    plazaUmbrellas.forEach(([ux, uz, green, tbl]) => {
      addUmbrellaSet(ux, uz, green, tbl);
    });

    // Lounge chairs facing South along north edge of Leisure Pool
    for (let i = 0; i < 4; i++) {
      group.add(createLounger(-38 + i * 7.8, 69, 0));
    }

    // South sun deck umbrellas & loungers
    addUmbrellaSet(-24, 149, true, true);
    addUmbrellaSet(-48, 149, false, true);
    for (let i = 0; i < 4; i++) {
      group.add(createLounger(-40 + i * 8.5, -72, 0));
    }
    addUmbrellaSet(-36, -80, true, false);
    addUmbrellaSet(-14, -80, false, false);

    // Modern architectural slatted-teak + precast-concrete & dark-steel campus poolside benches
    const benchSlots = [
      [48, -28, -Math.PI / 2],
      [48, -46, -Math.PI / 2],
      [-74, 34, Math.PI / 2],
      [-52, 74, 0],
      [-12, 144, Math.PI]
    ];
    benchSlots.forEach(([bx, bz, ry]) => {
      const bench = new THREE.Group();
      bench.position.set(bx, DECK_Y, bz);
      bench.rotation.y = ry;

      // 4 crisp spaced teak seat slats
      for (let s = 0; s < 4; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 0.36), woodBenchMat);
        slat.position.set(0, 1.56, -0.66 + s * 0.44);
        slat.castShadow = true;
        slat.receiveShadow = true;
        bench.add(slat);
      }

      // Dark-anodized aluminum frame rail & precast concrete architectural end blocks
      const rail = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 1.5), frameMat);
      rail.position.y = 1.42;
      bench.add(rail);
      [-2.4, 2.4].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.46, 1.75), concreteTrimMat);
        leg.position.set(lx, 0.73, 0);
        leg.castShadow = true;
        leg.receiveShadow = true;
        bench.add(leg);
      });

      group.add(bench);
    });

    // Modern LEED Gold cylindrical brushed-steel & dark-bronze dual-stream campus trash/recycling stations
    const recyclingAccentMat = new THREE.MeshStandardMaterial({
      color: 0x1d5f8a,
      roughness: 0.45,
      metalness: 0.25
    });
    function createCampusWasteStation(x, z, rotY) {
      const station = new THREE.Group();
      station.position.set(x, DECK_Y, z);
      station.rotation.y = rotY;

      [
        { offsetX: -0.95, accent: calPolyGreenMat }, // Landfill / Compost
        { offsetX: 0.95, accent: recyclingAccentMat } // Recycling
      ].forEach(({ offsetX, accent }) => {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.68, 2.55, 16), frameMat);
        body.position.set(offsetX, 1.28, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        station.add(body);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.2, 16), accent);
        collar.position.set(offsetX, 2.52, 0);
        station.add(collar);

        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 0.36, 16), stainlessMat);
        lid.position.set(offsetX, 2.78, 0);
        lid.castShadow = true;
        station.add(lid);

        const slot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), darkIronMat);
        slot.position.set(offsetX, 2.95, 0);
        station.add(slot);
      });

      return station;
    }

    [
      [46, -21, -Math.PI / 2],
      [-74, 23, Math.PI / 2],
      [-48, 134, Math.PI / 2]
    ].forEach(([tx, tz, ry]) => group.add(createCampusWasteStation(tx, tz, ry)));

    // Keep only sparse architectural perimeter planter boxes & entrance potted greenery from verified CC0 .glb assets
    const glbPropsGroup = new THREE.Group();
    glbPropsGroup.name = 'poolside-glb-props';
    group.add(glbPropsGroup);

    const mountGLBProp = (modelKey, x, z, rotY = 0, sizeOverride = null) => {
      const entry = DOWNLOADED_MODELS[modelKey];
      if (!entry) return;
      loadNormalizedGLB(entry.url, sizeOverride || entry.defaultSizeFt)
        .then((obj) => {
          obj.position.set(x, DECK_Y, z);
          obj.rotation.y = rotY;
          glbPropsGroup.add(obj);
        })
        .catch((err) => {
          console.warn(`[campusContext] Failed to load ${modelKey}:`, err);
        });
    };

    // Architectural perimeter planter boxes framing the poolside terrace
    [
      [-10, 4, 0],
      [-38, 4, 0],
      [-52, 64, Math.PI / 2],
      [-10, 74, 0]
    ].forEach(([px, pz, ry]) => mountGLBProp('planter_box', px, pz, ry, 4.8));

    // Sparse perimeter potted foliage flanking the main deck entrances
    [
      ['potted_plant_01', 46, -15, 0.3, 4.0],
      ['potted_plant_01', 46, -59, 1.1, 4.0],
      ['potted_plant_01', -46, 138, 0.5, 4.0]
    ].forEach(([key, px, pz, ry, sz]) => mountGLBProp(key, px, pz, ry, sz));

    // Perimeter Pool Complex Wrought-Iron Fence & Concrete Pilasters
    const fenceSegments = [
      // West fence line (x = -90, z = -94..168)
      { x0: -90, z0: -94, x1: -90, z1: 168 },
      // North fence line (x = -90..66, z = -94)
      { x0: -90, z0: -94, x1: 66, z1: -94 },
      // South fence line (x = -90..14, z = 168)
      { x0: -90, z0: 168, x1: 14, z1: 168 }
    ];

    const picketPositions = [];
    const pilasterGeo = new THREE.BoxGeometry(1.5, 6.4, 1.5);
    const picketGeo = new THREE.BoxGeometry(0.11, 5.6, 0.11);

    fenceSegments.forEach(({ x0, z0, x1, z1 }) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);

      // Top & bottom horizontal fence rails
      [0.65, 5.55].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, len), darkIronMat);
        rail.position.set((x0 + x1) / 2, DECK_Y + ry, (z0 + z1) / 2);
        rail.rotation.y = yaw;
        group.add(rail);
      });

      // Architectural concrete pilasters every ~32 ft
      const numSpans = Math.max(2, Math.round(len / 32));
      for (let s = 0; s <= numSpans; s++) {
        const t = s / numSpans;
        const px = x0 + dx * t;
        const pz = z0 + dz * t;
        const pil = new THREE.Mesh(pilasterGeo, concreteTrimMat);
        pil.position.set(px, DECK_Y + 3.2, pz);
        pil.castShadow = true;
        pil.receiveShadow = true;
        group.add(pil);
      }

      // Collect pickets for a single InstancedMesh
      const step = 1.6;
      const count = Math.floor(len / step);
      for (let p = 1; p < count; p++) {
        const t = p / count;
        picketPositions.push([x0 + dx * t, DECK_Y + 3.1, z0 + dz * t]);
      }
    });

    const pickets = new THREE.InstancedMesh(picketGeo, darkIronMat, picketPositions.length);
    const pDummy = new THREE.Object3D();
    picketPositions.forEach(([px, py, pz], idx) => {
      pDummy.position.set(px, py, pz);
      pDummy.updateMatrix();
      pickets.setMatrixAt(idx, pDummy.matrix);
    });
    pickets.instanceMatrix.needsUpdate = true;
    group.add(pickets);
  }

  // =========================================================================
  // 6. CAMPUS GREENERY: CALIFORNIA FAN PALMS & COASTAL LIVE OAKS
  // =========================================================================
  {
    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x7b6956,
      roughness: 0.94
    });
    const palmFrondMat = new THREE.MeshStandardMaterial({
      color: 0x3b6e35,
      roughness: 0.72,
      side: THREE.DoubleSide
    });
    const palmFrondLightMat = new THREE.MeshStandardMaterial({
      color: 0x4f8440,
      roughness: 0.68,
      side: THREE.DoubleSide
    });
    const oakBarkMat = new THREE.MeshStandardMaterial({
      color: 0x4d4034,
      roughness: 0.95
    });
    const oakCanopyMats = [
      new THREE.MeshStandardMaterial({ color: 0x3b5934, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x49693d, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0x2f4b2b, roughness: 0.9 })
    ];
    const planterSoilMat = new THREE.MeshStandardMaterial({
      color: 0x4a392c,
      roughness: 0.96
    });
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0x4f7541,
      roughness: 0.85
    });

    // Reusable naturally arched palm frond geometry extending outward along +Z with +Y up
    // Rises slightly from the crownshaft, crests, then droops gracefully downward toward the pointed tip
    const frondGeo = new THREE.PlaneGeometry(2.3, 8.8, 2, 8);
    const fPos = frondGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i);
      const fy = fPos.getY(i); // -4.4 .. +4.4
      const t = THREE.MathUtils.clamp((fy + 4.4) / 8.8, 0, 1); // 0 at stem base -> 1 at frond tip
      const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const reachZ = t * 8.8;
      const archY = Math.sin(t * Math.PI * 0.85) * 1.35 - t * t * 2.65;
      const vFold = Math.abs(fx) * 0.24; // Leaflet edges fold gently downward from center spine
      fPos.setXYZ(i, fx * widthProfile, archY - vFold, reachZ);
    }
    frondGeo.computeVertexNormals();

    function createFanPalm(x, z, height = 28, leanX = 0.08, leanZ = 0.04) {
      const palm = new THREE.Group();
      palm.position.set(x, DECK_Y - 0.85, z);

      // Curved segmented California fan palm trunk
      const segs = 8;
      const segH = height / segs;
      let curX = 0;
      let curY = 0;
      let curZ = 0;

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const rBot = THREE.MathUtils.lerp(0.95, 0.44, t0);
        const rTop = THREE.MathUtils.lerp(0.95, 0.44, t1);
        const dx = leanX * segH * (0.5 + t0);
        const dz = leanZ * segH * (0.5 + t0);

        const segMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(rTop, rBot, segH + 0.15, 8),
          palmTrunkMat
        );
        segMesh.position.set(curX + dx * 0.5, curY + segH * 0.5, curZ + dz * 0.5);
        segMesh.rotation.z = -Math.atan2(dx, segH);
        segMesh.rotation.x = Math.atan2(dz, segH);
        segMesh.castShadow = true;
        segMesh.receiveShadow = true;
        palm.add(segMesh);

        curX += dx;
        curY += segH;
        curZ += dz;
      }

      // Dry petticoat / crownshaft collar
      const crownShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.55, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x6b5c47, roughness: 0.95 })
      );
      crownShaft.position.set(curX, curY - 0.5, curZ);
      palm.add(crownShaft);

      // Animated multi-frond crown pivot
      const crown = new THREE.Group();
      crown.position.set(curX, curY + 0.2, curZ);

      // Three lush natural palm frond tiers (+rotation.x tilts +Z frond tips downward, -rotation.x tilts upward)
      const frondTiers = [
        { count: 8, tiltX: 0.34, scale: 1.08, mat: palmFrondMat },       // Lower drooping outer skirt
        { count: 7, tiltX: -0.04, scale: 1.0, mat: palmFrondLightMat },  // Mid arching canopy
        { count: 5, tiltX: -0.46, scale: 0.78, mat: palmFrondLightMat }  // Upper emerging center fronds
      ];

      frondTiers.forEach((tier, ti) => {
        for (let f = 0; f < tier.count; f++) {
          const az = (f / tier.count) * Math.PI * 2 + ti * 0.52 + rand() * 0.25;
          const holder = new THREE.Group();
          holder.rotation.y = az;
          const leaf = new THREE.Mesh(frondGeo, tier.mat);
          leaf.rotation.x = tier.tiltX + (rand() - 0.5) * 0.12;
          leaf.scale.setScalar(tier.scale * (height / 28));
          leaf.castShadow = true;
          holder.add(leaf);
          crown.add(holder);
        }
      });

      palm.add(crown);
      swayingPalmCrowns.push({
        crown,
        phase: rand() * Math.PI * 2,
        amp: 0.025 + rand() * 0.02,
        speed: 0.85 + rand() * 0.45
      });

      return palm;
    }

    function createLiveOak(x, z, scale = 1.0) {
      const oak = new THREE.Group();
      oak.position.set(x, DECK_Y - 0.9, z);

      // Gnarled main trunk
      const trunkH = 7.5 * scale;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75 * scale, 1.25 * scale, trunkH, 7),
        oakBarkMat
      );
      trunk.position.y = trunkH / 2;
      trunk.rotation.z = (rand() - 0.5) * 0.15;
      trunk.castShadow = true;
      oak.add(trunk);

      // Spreading boughs
      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + rand() * 0.6;
        const limb = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32 * scale, 0.55 * scale, 6.2 * scale, 6),
          oakBarkMat
        );
        limb.position.set(Math.cos(ang) * 2.1 * scale, trunkH + 1.2 * scale, Math.sin(ang) * 2.1 * scale);
        limb.rotation.z = -Math.cos(ang) * 0.62;
        limb.rotation.x = Math.sin(ang) * 0.62;
        limb.castShadow = true;
        oak.add(limb);
      }

      // Layered broad coastal live oak canopy clusters
      const puffs = [
        [0, 12.2, 0, 6.4],
        [-4.5, 10.6, 2.2, 4.9],
        [4.6, 11.0, -1.8, 5.1],
        [1.5, 10.4, 4.4, 4.6],
        [-2.4, 10.8, -4.2, 4.7],
        [0.4, 14.5, 0.5, 4.4]
      ];
      puffs.forEach(([px, py, pz, pr], idx) => {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(pr * scale, 1),
          oakCanopyMats[idx % oakCanopyMats.length]
        );
        puff.position.set(px * scale, py * scale, pz * scale);
        puff.scale.set(1.12, 0.76, 1.08);
        puff.rotation.set(rand() * 2, rand() * 2, rand() * 2);
        puff.castShadow = true;
        puff.receiveShadow = true;
        oak.add(puff);
      });

      return oak;
    }

    // Raised concrete planter beds with California fan palms & low Mediterranean shrubs
    const planterCoords = [
      [-82, -55, 10, 10],
      [-82, 26, 10, 14],
      [-82, 116, 10, 12],
      [-74, 160, 12, 8],
      [-20, 160, 14, 8]
    ];
    planterCoords.forEach(([px, pz, pw, pd]) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.5, pd), concreteTrimMat);
      box.position.set(px, DECK_Y + 0.75, pz);
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);

      const soil = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.8, 0.15, pd - 0.8), planterSoilMat);
      soil.position.set(px, DECK_Y + 1.48, pz);
      group.add(soil);

      for (let s = 0; s < 4; s++) {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 + rand() * 0.65, 1), shrubMat);
        bush.position.set(
          px + (rand() - 0.5) * (pw - 2.6),
          DECK_Y + 2.0,
          pz + (rand() - 0.5) * (pd - 2.6)
        );
        bush.scale.set(1.2, 0.72, 1.15);
        bush.castShadow = true;
        group.add(bush);
      }
    });

    // Signature California Fan Palms framing the pool deck & skyline
    const palmPlacements = [
      [-82, -55, 32, 0.08, 0.05],
      [-82, 24, 35, 0.07, -0.04],
      [-82, 31, 27, -0.05, 0.08],
      [-82, 116, 33, 0.09, 0.03],
      [-74, 160, 30, -0.06, -0.05],
      [-20, 160, 34, 0.05, -0.07],
      [-98, -82, 36, 0.06, 0.06],
      [-60, -99, 29, -0.04, 0.08],
      [-25, -101, 35, 0.05, 0.05],
      [18, -101, 31, -0.06, 0.06],
      [52, -98, 28, -0.08, 0.04],
      [-101, -18, 34, 0.07, -0.03],
      [-101, 68, 30, 0.08, 0.05],
      [-100, 148, 33, 0.04, -0.07]
    ];
    palmPlacements.forEach(([px, pz, ph, lx, lz]) => {
      group.add(createFanPalm(px, pz, ph, lx, lz));
    });

    // Coastal Live Oaks framing the West/North Rec Center greenbelt (keeping south sand volleyball courts clear!)
    const perimeterOakPlacements = [
      [-115, -112, 1.15],
      [-114, -34, 1.05],
      [-114, 52, 1.2],
      [-114, 134, 1.1],
      [-110, 174, 1.15],
      [-14, -126, 1.15],
      [42, -128, 1.0]
    ];
    perimeterOakPlacements.forEach(([ox, oz, sc]) => {
      group.add(createLiveOak(ox, oz, sc));
    });

    // Distant oaks outside the Rec Center parcel (fallback only so they never clip real OSM buildings/roads)
    const distantOakPlacements = [
      [-175, -96, 1.3],
      [-182, 95, 1.25],
      [-168, 205, 1.2],
      [188, -118, 1.15],
      [205, 185, 1.25]
    ];
    distantOakPlacements.forEach(([ox, oz, sc]) => {
      fallbackSurroundingsGroup.add(createLiveOak(ox, oz, sc));
    });
  }

  // =========================================================================
  // 7. SURROUNDING CAL POLY CAMPUS BUILDINGS (Architectural Masses)
  // =========================================================================
  {
    const stuccoPalette = [
      new THREE.MeshStandardMaterial({ color: 0xddd1bc, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0xd2c0a5, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0xc9b49a, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.86 })
    ];
    const terracottaRoofMat = new THREE.MeshStandardMaterial({ color: 0x9c4e3a, roughness: 0.78 });
    const metalRoofMat = new THREE.MeshStandardMaterial({ color: 0x5c6966, roughness: 0.52, metalness: 0.42 });
    const flatRoofMat = new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.92 });
    const windowBandMat = new THREE.MeshStandardMaterial({
      color: 0x2d4352,
      roughness: 0.24,
      metalness: 0.55
    });

    function addCampusBuilding({ x, z, w, h, d, rotY = 0, roofType = 'hip', stuccoIdx = 0 }) {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stuccoPalette[stuccoIdx % stuccoPalette.length]);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      b.add(body);

      // Horizontal architectural window ribbons per story
      const stories = Math.max(1, Math.round(h / 13));
      for (let s = 0; s < stories; s++) {
        const wy = 7.5 + s * (h / stories);
        if (wy > h - 3.5) continue;
        const winFrontBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 3.6, d + 0.35), windowBandMat);
        winFrontBack.position.y = wy;
        b.add(winFrontBack);

        const winSides = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 3.6, d * 0.82), windowBandMat);
        winSides.position.y = wy;
        b.add(winSides);
      }

      // Roof architectural form
      if (roofType === 'hip') {
        const roofH = Math.min(12, Math.min(w, d) * 0.18);
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(Math.hypot(w, d) * 0.54, roofH, 4),
          terracottaRoofMat
        );
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(w / Math.hypot(w, d) * 1.48, 1, d / Math.hypot(w, d) * 1.48);
        roof.position.y = h + roofH / 2;
        roof.castShadow = true;
        b.add(roof);
      } else if (roofType === 'metal') {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2.5, 2.2, d + 2.5), metalRoofMat);
        roof.position.y = h + 1.1;
        b.add(roof);
      } else {
        // Parapet flat roof
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 2.0, d + 1.2), concreteTrimMat);
        parapet.position.y = h + 0.9;
        b.add(parapet);
        const cap = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, d - 0.5), flatRoofMat);
        cap.rotation.x = -Math.PI / 2;
        cap.position.y = h + 1.95;
        b.add(cap);
      }

      b.position.set(x, DECK_Y - 0.45, z);
      b.rotation.y = rotY;
      fallbackSurroundingsGroup.add(b);
    }

    const campusBuildings = [
      // North campus (Kinesiology, Sports Complex, Parking Structure)
      { x: -120, z: -265, w: 120, h: 32, d: 68, rotY: 0.05, roofType: 'metal', stuccoIdx: 0 },
      { x: 48, z: -280, w: 145, h: 38, d: 78, rotY: -0.04, roofType: 'flat', stuccoIdx: 3 },
      { x: 235, z: -245, w: 110, h: 36, d: 74, rotY: 0.12, roofType: 'hip', stuccoIdx: 1 },
      // West campus (beyond Intramural fields & Grand Ave)
      { x: -425, z: -135, w: 96, h: 38, d: 78, rotY: 0.08, roofType: 'hip', stuccoIdx: 1 },
      { x: -435, z: 45, w: 112, h: 42, d: 92, rotY: -0.05, roofType: 'metal', stuccoIdx: 0 },
      { x: -395, z: 220, w: 120, h: 34, d: 76, rotY: 0.15, roofType: 'hip', stuccoIdx: 2 },
      // South campus (University Union, Kennedy Library, Academic Quads)
      { x: -165, z: 315, w: 135, h: 34, d: 86, rotY: -0.06, roofType: 'metal', stuccoIdx: 0 },
      { x: 25, z: 325, w: 150, h: 48, d: 92, rotY: 0.02, roofType: 'flat', stuccoIdx: 3 },
      { x: 215, z: 300, w: 128, h: 36, d: 74, rotY: -0.1, roofType: 'hip', stuccoIdx: 1 },
      // East campus (behind Rec Center Building 43 toward Poly Canyon / Yakʔitʸutʸu dorms)
      { x: 295, z: -65, w: 92, h: 40, d: 115, rotY: 0.06, roofType: 'hip', stuccoIdx: 2 },
      { x: 315, z: 105, w: 105, h: 44, d: 122, rotY: -0.04, roofType: 'metal', stuccoIdx: 0 },
      { x: 435, z: 15, w: 115, h: 38, d: 95, rotY: 0.18, roofType: 'hip', stuccoIdx: 1 }
    ];
    campusBuildings.forEach(addCampusBuilding);
  }

  // =========================================================================
  // 8. SCULPTED 3D SAN LUIS OBISPO MOUNTAIN RING + ICONIC HILLSIDE "P"
  // =========================================================================
  {
    const innerR = 540;
    const outerR = 2250;
    const radialSegs = 30;
    const angularSegs = 144;

    const ringGeo = new THREE.BufferGeometry();
    const vertsPerRing = angularSegs + 1;
    const totalVerts = (radialSegs + 1) * vertsPerRing;
    const positions = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    const indices = [];

    const colValley = new THREE.Color(0x8e9262); // Dry coastal grass / campus transition
    const colGoldGrass = new THREE.Color(0xb8a369); // Sunlit SLO golden chaparral
    const colSageOak = new THREE.Color(0x52653d); // Coastal live oak & sage ravines
    const colVolcanicRock = new THREE.Color(0x7c766c); // Nine Sisters dacite ridges
    const tmpCol = new THREE.Color();

    for (let ri = 0; ri <= radialSegs; ri++) {
      const rt = ri / radialSegs;
      // Non-linear radial distribution for higher resolution along near-mid slopes
      const r = innerR + Math.pow(rt, 1.25) * (outerR - innerR);

      for (let ai = 0; ai <= angularSegs; ai++) {
        const at = ai / angularSegs;
        const theta = at * Math.PI * 2;
        const wx = TERRAIN_CENTER_X + Math.cos(theta) * r;
        const wz = TERRAIN_CENTER_Z + Math.sin(theta) * r;
        const wy = ri === 0 ? DECK_Y - 0.55 : sampleSloHillHeight(wx, wz);

        const idx = ri * vertsPerRing + ai;
        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = wy;
        positions[idx * 3 + 2] = wz;

        // Vertex color blending from valley grass -> golden chaparral -> sage/oak patches -> rocky peaks
        const relH = Math.max(0, wy - DECK_Y);
        const chaparralPatch = fbm2D(wx * 0.0045 + 7.2, wz * 0.0045 - 3.4, 3);

        tmpCol.copy(colValley);
        const grassBlend = THREE.MathUtils.clamp((relH - 12) / 140, 0, 1);
        tmpCol.lerp(colGoldGrass, grassBlend);

        // Dark green sage/oak clusters in hollows & mid slopes
        const oakBlend = THREE.MathUtils.clamp((chaparralPatch - 0.42) * 2.2, 0, 0.72) *
          THREE.MathUtils.clamp(relH / 55, 0, 1);
        tmpCol.lerp(colSageOak, oakBlend);

        // Exposed rocky dacite crests on the highest peaks (Bishop Peak, Cerro San Luis)
        const rockBlend = THREE.MathUtils.clamp((relH - 225) / 180, 0, 0.85);
        tmpCol.lerp(colVolcanicRock, rockBlend);

        colors[idx * 3] = tmpCol.r;
        colors[idx * 3 + 1] = tmpCol.g;
        colors[idx * 3 + 2] = tmpCol.b;
      }
    }

    for (let ri = 0; ri < radialSegs; ri++) {
      for (let ai = 0; ai < angularSegs; ai++) {
        const a = ri * vertsPerRing + ai;
        const b = (ri + 1) * vertsPerRing + ai;
        const c = (ri + 1) * vertsPerRing + (ai + 1);
        const d = ri * vertsPerRing + (ai + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    ringGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ringGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ringGeo.setIndex(indices);
    ringGeo.computeVertexNormals();

    const hillMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0
    });
    const hillMesh = new THREE.Mesh(ringGeo, hillMat);
    hillMesh.receiveShadow = false; // Outside directional shadow frustum; avoids shadow edge artifacts
    fallbackSurroundingsGroup.add(hillMesh);

    // =======================================================================
    // ICONIC CAL POLY HILLSIDE "P" ON THE EASTERN SLOPE
    // =======================================================================
    // Positioned on the inner West-facing eastern hillside slope (~1040 ft East, slightly North)
    const pAngle = -0.15;
    const pRadius = 1040;
    const px = TERRAIN_CENTER_X + Math.cos(pAngle) * pRadius;
    const pz = TERRAIN_CENTER_Z + Math.sin(pAngle) * pRadius;
    const py = sampleSloHillHeight(px, pz);

    // Estimate local hillside surface normal via finite differences so the "P" hugs the slope cleanly
    const eps = 12;
    const hL = sampleSloHillHeight(px - eps, pz);
    const hR = sampleSloHillHeight(px + eps, pz);
    const hD = sampleSloHillHeight(px, pz - eps);
    const hU = sampleSloHillHeight(px, pz + eps);
    const surfNormal = new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();

    // Build bold classic Cal Poly hillside "P" shape in local XY plane (width ~44 ft, height ~64 ft)
    const pShape = new THREE.Shape();
    pShape.moveTo(-20, -32);
    pShape.lineTo(-20, 32);
    pShape.lineTo(6, 32);
    pShape.quadraticCurveTo(24, 32, 24, 13);
    pShape.quadraticCurveTo(24, -6, 6, -6);
    pShape.lineTo(-6, -6);
    pShape.lineTo(-6, -32);
    pShape.closePath();

    // Inner counter hole of the "P" bowl
    const pHole = new THREE.Path();
    pHole.moveTo(-6, 6);
    pHole.lineTo(4, 6);
    pHole.quadraticCurveTo(11, 6, 11, 13.5);
    pHole.quadraticCurveTo(11, 21, 4, 21);
    pHole.lineTo(-6, 21);
    pHole.closePath();
    pShape.holes.push(pHole);

    const pGeo = new THREE.ExtrudeGeometry(pShape, {
      depth: 3.2,
      bevelEnabled: false
    });
    pGeo.translate(0, 0, -0.8);

    const pMat = new THREE.MeshStandardMaterial({
      color: 0xf7f6f0,
      emissive: 0x2a2924,
      emissiveIntensity: 0.16,
      roughness: 0.82
    });
    const hillsideP = new THREE.Mesh(pGeo, pMat);

    // Orient local +Z along hillside surface normal and local +Y pointing uphill
    const upDir = new THREE.Vector3(0, 1, 0);
    const rightDir = new THREE.Vector3().crossVectors(upDir, surfNormal).normalize();
    const slopeUpDir = new THREE.Vector3().crossVectors(surfNormal, rightDir).normalize();
    const pBasis = new THREE.Matrix4().makeBasis(rightDir, slopeUpDir, surfNormal);
    hillsideP.quaternion.setFromRotationMatrix(pBasis);
    hillsideP.position.set(px, py, pz).addScaledVector(surfNormal, 2.8);
    fallbackSurroundingsGroup.add(hillsideP);
  }

  // =========================================================================
  // 9. PER-FRAME ANIMATION UPDATE (Shimmering Pool Water + Swaying Fan Palms)
  // =========================================================================
  function update(elapsedSeconds) {
    const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;

    // Smooth dual-layer water UV scroll for shimmering caustic & ripple motion
    for (let i = 0; i < animatedWaterTextures.length; i++) {
      const w = animatedWaterTextures[i];
      w.map.offset.set(
        (t * w.speedX) % 1,
        (t * w.speedY + Math.sin(t * 0.45 + i) * 0.015) % 1
      );
      w.bump.offset.set(
        (-t * w.speedX * 1.35) % 1,
        (t * w.speedY * 1.15 + Math.cos(t * 0.6 + i) * 0.02) % 1
      );
    }

    // Gentle San Luis Obispo coastal breeze swaying the California fan palm crowns
    for (let i = 0; i < swayingPalmCrowns.length; i++) {
      const p = swayingPalmCrowns[i];
      p.crown.rotation.z = Math.sin(t * p.speed + p.phase) * p.amp;
      p.crown.rotation.x = Math.cos(t * p.speed * 0.78 + p.phase * 1.3) * p.amp * 0.75;
    }
  }

  return { group, update };
}
