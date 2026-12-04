import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DEFAULT_BASE_URL = './assets/map';

// Detailed Rec Center + Pool Deck exclusion / grading footprint in local scene feet
// Pool deck: x in [-120..120], z in [-140..220] at y = -10.7
// Rec Center Building 43: x in [14..187], z in [-102..154] at y = -10.75
const SITE_MIN_X = -122;
const SITE_MAX_X = 190;
const SITE_MIN_Z = -142;
const SITE_MAX_Z = 174;
const SITE_BLEND_DIST_FT = 105;

// Recessed aquatic center basins (lap pool floor y=-16.3, leisure pool floor y=-14.5)
const BASIN_BOXES = [
  { minX: -48, maxX: 48, minZ: -64, maxZ: -10 }, // 50m Lap Pool
  { minX: -48, maxX: -2, minZ: 74, maxZ: 140 }   // Leisure Pool
];

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function boxDistance2D(x, z, minX, maxX, minZ, maxZ) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0;
  return Math.hypot(dx, dz);
}

function tileToLatLng(tx, ty, z) {
  const n = 2 ** z;
  const lng = (tx / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat, lng };
}

function latLngToTile(lat, lng, z) {
  const n = 2 ** z;
  const tx = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const ty =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { tx, ty };
}

// Gently attenuate exponential fog depth on distant real SLO hills so Bishop Peak,
// Cerro San Luis, and the Cal Poly "P" hillside stay clearly legible in every time preset.
function applyAtmosphericFogScale(material, fogScale) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'vFogDepth = - mvPosition.z;',
      `vFogDepth = - mvPosition.z * ${fogScale.toFixed(3)};`
    );
  };
  material.customProgramCacheKey = () => `real-campus-fog-${fogScale.toFixed(3)}`;
}

// Create a crisp procedural California stucco + subtle story-window facade texture for OSM buildings
function createCampusFacadeTexture(baseHex, windowTintHex, withWindows = true) {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle stucco plaster mottling
  let seed = baseHex.split('').reduce((a, ch) => a + ch.charCodeAt(0) * 31, 17);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1 + rand() * 3.5;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,250,240,0.055)' : 'rgba(65,52,38,0.055)';
    ctx.fillRect(x, y, r, r);
  }

  // Subtle horizontal concrete floor-slab stringcourse
  ctx.fillStyle = 'rgba(255,252,244,0.16)';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = 'rgba(40,34,28,0.12)';
  ctx.fillRect(0, 6, w, 3);

  if (withWindows) {
    // 4 architectural window bays across each 48 ft repeat, 2 stories vertically per tile
    const bays = 4;
    const bayW = w / bays;
    for (let story = 0; story < 2; story++) {
      const sy = story * (h / 2);
      const winY = sy + 36;
      const winH = 44;

      // Subtle architectural sunshade brow above windows
      ctx.fillStyle = 'rgba(38,32,26,0.22)';
      ctx.fillRect(0, winY - 4, w, 4);

      for (let b = 0; b < bays; b++) {
        const wx = b * bayW + 6;
        const ww = bayW - 12;
        ctx.fillStyle = windowTintHex;
        ctx.fillRect(wx, winY, ww, winH);

        // Soft sky reflection gradient inside glass
        const grad = ctx.createLinearGradient(wx, winY, wx, winY + winH);
        grad.addColorStop(0, 'rgba(180,215,235,0.28)');
        grad.addColorStop(0.55, 'rgba(70,98,118,0.08)');
        grad.addColorStop(1, 'rgba(20,30,38,0.26)');
        ctx.fillStyle = grad;
        ctx.fillRect(wx, winY, ww, winH);

        // Center aluminum mullion
        ctx.fillStyle = 'rgba(210,218,220,0.45)';
        ctx.fillRect(wx + ww * 0.5 - 1, winY, 2, winH);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// Create a subtle architectural roof texture (terracotta tiles, standing-seam metal, or gravel)
function createRoofTexture(baseHex, stripeHex, spacing = 12) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = stripeHex;
  for (let x = 0; x < size; x += spacing) {
    ctx.fillRect(x, 0, Math.max(1, spacing * 0.18), size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function loadTextureAsync(loader, url) {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => resolve(tex),
      undefined,
      () => resolve(null)
    );
  });
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Build a non-indexed BufferGeometry for the exterior walls of a 2D footprint polygon
function createBuildingWallGeometry(pts, yBottom, yTop, uvScaleU = 48, uvScaleV = 27) {
  // Normalize polygon winding to CW in XZ (area2 > 0) so outward normals always face away from building
  let area2 = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area2 += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  const ring = area2 >= 0 ? pts : [...pts].reverse();
  const n = ring.length;
  const height = Math.max(1, yTop - yBottom);

  const positions = new Float32Array(n * 6 * 3);
  const normals = new Float32Array(n * 6 * 3);
  const uvs = new Float32Array(n * 6 * 2);

  let pIdx = 0;
  let nIdx = 0;
  let uIdx = 0;
  let perimU = 0;

  for (let i = 0; i < n; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % n];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1e-4) continue;

    // Outward unit normal in XZ for CW polygon (+X East, +Z South)
    const nx = dz / segLen;
    const nz = -dx / segLen;

    const u0 = perimU / uvScaleU;
    perimU += segLen;
    const u1 = perimU / uvScaleU;
    const v0 = 0;
    const v1 = height / uvScaleV;

    // Triangle 1: (b0, t0, b1) -> outward normal (nx, 0, nz)
    positions[pIdx++] = x0;
    positions[pIdx++] = yBottom;
    positions[pIdx++] = z0;
    positions[pIdx++] = x0;
    positions[pIdx++] = yTop;
    positions[pIdx++] = z0;
    positions[pIdx++] = x1;
    positions[pIdx++] = yBottom;
    positions[pIdx++] = z1;

    // Triangle 2: (b1, t0, t1) -> outward normal (nx, 0, nz)
    positions[pIdx++] = x1;
    positions[pIdx++] = yBottom;
    positions[pIdx++] = z1;
    positions[pIdx++] = x0;
    positions[pIdx++] = yTop;
    positions[pIdx++] = z0;
    positions[pIdx++] = x1;
    positions[pIdx++] = yTop;
    positions[pIdx++] = z1;

    for (let k = 0; k < 6; k++) {
      normals[nIdx++] = nx;
      normals[nIdx++] = 0;
      normals[nIdx++] = nz;
    }

    uvs[uIdx++] = u0;
    uvs[uIdx++] = v0;
    uvs[uIdx++] = u0;
    uvs[uIdx++] = v1;
    uvs[uIdx++] = u1;
    uvs[uIdx++] = v0;

    uvs[uIdx++] = u1;
    uvs[uIdx++] = v0;
    uvs[uIdx++] = u0;
    uvs[uIdx++] = v1;
    uvs[uIdx++] = u1;
    uvs[uIdx++] = v1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, pIdx), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals.subarray(0, nIdx), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs.subarray(0, uIdx), 2));
  return geo;
}

// Build a non-indexed triangulated roof cap at y = yRoof with world-scale UVs
function createBuildingRoofGeometry(pts, yRoof) {
  const shape = new THREE.Shape();
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  shape.closePath();

  const indexed = new THREE.ShapeGeometry(shape);
  indexed.rotateX(-Math.PI / 2);
  indexed.translate(0, yRoof, 0);

  const geo = indexed.index ? indexed.toNonIndexed() : indexed;
  if (geo !== indexed) indexed.dispose();

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / 36, pos.getZ(i) / 36);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Loads pre-downloaded real-world Cal Poly SLO geographic data (no API key needed):
 *  - Esri World Imagery satellite orthophotos (high-res campus + 7km SLO hills)
 *  - AWS Open Data Terrarium elevation DEM (real Bishop Peak, Cerro San Luis, Poly Mountain)
 *  - OpenStreetMap campus building footprints (400+ surrounding Cal Poly & SLO buildings)
 *
 * Returns `{ group, ready }` immediately so the 3D scene starts smoothly while assets load.
 */
export function createRealCampusMap(options = {}) {
  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const group = new THREE.Group();
  group.name = 'real-campus-map';

  const ready = (async () => {
    try {
      const textureLoader = new THREE.TextureLoader();

      const [meta, elevData, bldgData, campusSatTex, hillsSatTex] = await Promise.all([
        fetchJsonSafe(`${baseUrl}/map_meta.json`),
        fetchJsonSafe(`${baseUrl}/slo_elevation.json`),
        fetchJsonSafe(`${baseUrl}/calpoly_buildings.json`),
        loadTextureAsync(textureLoader, `${baseUrl}/calpoly_satellite.jpg`),
        loadTextureAsync(textureLoader, `${baseUrl}/slo_hills_satellite.jpg`)
      ]);

      if (!meta || !meta.anchor) {
        return { loaded: false, buildingCount: 0 };
      }

      const {
        originLat,
        originLng,
        headingDeg = 15,
        poolDeckY = -10.7,
        feetPerDegLat = 364609.3,
        feetPerDegLng = 298328.3
      } = meta.anchor;

      const hRad = THREE.MathUtils.degToRad(headingDeg);
      const cosH = Math.cos(hRad);
      const sinH = Math.sin(hRad);

      function latLngToScene(lat, lng) {
        const eastFt = (lng - originLng) * feetPerDegLng;
        const southFt = -(lat - originLat) * feetPerDegLat;
        return [
          eastFt * cosH - southFt * sinH,
          eastFt * sinH + southFt * cosH
        ];
      }

      function sceneToLatLng(sx, sz) {
        const eastFt = sx * cosH + sz * sinH;
        const southFt = -sx * sinH + sz * cosH;
        return {
          lat: originLat - southFt / feetPerDegLat,
          lng: originLng + eastFt / feetPerDegLng
        };
      }

      // 1. Real SLO Elevation DEM Bilinear Sampler
      const hasDem =
        elevData &&
        Array.isArray(elevData.elevationsFt) &&
        elevData.width > 1 &&
        elevData.height > 1 &&
        meta.elevation?.tiles;

      const demW = hasDem ? elevData.width : 0;
      const demH = hasDem ? elevData.height : 0;
      const demArr = hasDem ? elevData.elevationsFt : null;
      const demTiles = hasDem ? meta.elevation.tiles : null;
      const demZoom = hasDem ? meta.elevation.zoom || 15 : 15;

      function sampleDemRelFtByTile(tx, ty) {
        if (!hasDem) return 0;
        const u = THREE.MathUtils.clamp(
          (tx - demTiles.minX) / (demTiles.maxX - demTiles.minX),
          0,
          1
        );
        const v = THREE.MathUtils.clamp(
          (ty - demTiles.minY) / (demTiles.maxY - demTiles.minY),
          0,
          1
        );
        const gx = u * (demW - 1);
        const gy = v * (demH - 1);
        const x0 = Math.min(demW - 2, Math.floor(gx));
        const y0 = Math.min(demH - 2, Math.floor(gy));
        const fx = gx - x0;
        const fy = gy - y0;

        const r0 = y0 * demW;
        const r1 = (y0 + 1) * demW;
        const h00 = demArr[r0 + x0];
        const h10 = demArr[r0 + x0 + 1];
        const h01 = demArr[r1 + x0];
        const h11 = demArr[r1 + x0 + 1];

        const top = h00 * (1 - fx) + h10 * fx;
        const bot = h01 * (1 - fx) + h11 * fx;
        return top * (1 - fy) + bot * fy;
      }

      function sampleDemRelFt(sx, sz) {
        if (!hasDem) return 0;
        const { lat, lng } = sceneToLatLng(sx, sz);
        const { tx, ty } = latLngToTile(lat, lng, demZoom);
        return sampleDemRelFtByTile(tx, ty);
      }

      // Final terrain elevation Y in scene feet:
      // - Depressed smoothly to y=-18.5 right beneath our recessed Lap & Leisure pool basins
      // - Held flat at y=-11.45 under our travertine pool deck & custom Rec Center (zero Z-fighting!)
      // - Smoothly blends back into 100% real Terrarium SLO elevation outside the pool deck
      function sampleTerrainY(sx, sz, precomputedRelFt = null) {
        const relFt = precomputedRelFt !== null ? precomputedRelFt : sampleDemRelFt(sx, sz);
        const naturalY = poolDeckY - 0.35 + relFt;
        const siteFloorY = poolDeckY - 0.75; // -11.45 ft (0.75 ft below travertine deck)

        // Check recessed pool basins first
        let minBasinDist = Infinity;
        for (let i = 0; i < BASIN_BOXES.length; i++) {
          const b = BASIN_BOXES[i];
          const d = boxDistance2D(sx, sz, b.minX, b.maxX, b.minZ, b.maxZ);
          if (d < minBasinDist) minBasinDist = d;
        }

        const siteDist = boxDistance2D(sx, sz, SITE_MIN_X, SITE_MAX_X, SITE_MIN_Z, SITE_MAX_Z);
        let y = naturalY;
        if (siteDist < SITE_BLEND_DIST_FT) {
          const t = smoothstep(0, SITE_BLEND_DIST_FT, siteDist);
          y = THREE.MathUtils.lerp(siteFloorY, naturalY, t);
        }

        if (minBasinDist < 22) {
          const bt = smoothstep(0, 22, minBasinDist);
          y = THREE.MathUtils.lerp(poolDeckY - 7.8, y, bt); // -18.5 ft under pools
        }
        return y;
      }

      // Helper to build a real Web-Mercator-aligned 3D terrain mesh from tile bounds + satellite texture
      function buildSatelliteTerrainMesh({
        name,
        layerMeta,
        texture,
        segments,
        receiveShadow,
        fogScale,
        innerCutoutBounds = null,
        edgeSkirtDrop = 0
      }) {
        if (!layerMeta || !layerMeta.tiles) return null;
        const { minX, maxX, minY, maxY } = layerMeta.tiles;
        const z = layerMeta.zoom;

        const vertsPerRow = segments + 1;
        const totalVerts = vertsPerRow * vertsPerRow;
        const positions = new Float32Array(totalVerts * 3);
        const uvs = new Float32Array(totalVerts * 2);
        const indices = [];

        for (let row = 0; row <= segments; row++) {
          const v = row / segments; // 0 = North, 1 = South
          const ty = minY + v * (maxY - minY);

          for (let col = 0; col <= segments; col++) {
            const u = col / segments; // 0 = West, 1 = East
            const tx = minX + u * (maxX - minX);

            const { lat, lng } = tileToLatLng(tx, ty, z);
            const [sx, sz] = latLngToScene(lat, lng);

            // Sample real Terrarium DEM at exact Mercator position
            let relFt = 0;
            if (hasDem) {
              const scale = 2 ** (demZoom - z);
              relFt = sampleDemRelFtByTile(tx * scale, ty * scale);
            }
            let sy = sampleTerrainY(sx, sz, relFt);

            // Slightly depress the outer coarse mesh inside the high-res campus patch so zero Z-fighting occurs
            if (innerCutoutBounds) {
              const pad = 0.03;
              const innerScale = 2 ** (innerCutoutBounds.zoom - z);
              const itx = tx * innerScale;
              const ity = ty * innerScale;
              const spanX = innerCutoutBounds.maxX - innerCutoutBounds.minX;
              const spanY = innerCutoutBounds.maxY - innerCutoutBounds.minY;
              const nu = (itx - innerCutoutBounds.minX) / spanX;
              const nv = (ity - innerCutoutBounds.minY) / spanY;
              if (nu > pad && nu < 1 - pad && nv > pad && nv < 1 - pad) {
                const margin = Math.min(nu - pad, 1 - pad - nu, nv - pad, 1 - pad - nv);
                const dropT = smoothstep(0, 0.06, margin);
                sy -= 2.2 * dropT;
              }
            }

            // Gently tuck the outermost 3% rim of the high-res campus patch into the wide hills mesh
            if (edgeSkirtDrop !== 0) {
              const edgeMargin = Math.min(u, 1 - u, v, 1 - v);
              const rimT = 1 - smoothstep(0, 0.035, edgeMargin);
              sy += edgeSkirtDrop * rimT;
            }

            const idx = row * vertsPerRow + col;
            positions[idx * 3] = sx;
            positions[idx * 3 + 1] = sy;
            positions[idx * 3 + 2] = sz;

            // Three.js flipY=true maps image top (North, v=0) -> uv.y = 1.0
            uvs[idx * 2] = u;
            uvs[idx * 2 + 1] = 1 - v;
          }
        }

        for (let row = 0; row < segments; row++) {
          for (let col = 0; col < segments; col++) {
            const nw = row * vertsPerRow + col;
            const ne = nw + 1;
            const sw = (row + 1) * vertsPerRow + col;
            const se = sw + 1;
            // CCW triangles facing +Y UP
            indices.push(nw, sw, ne);
            indices.push(ne, sw, se);
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();

        if (texture) {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = THREE.ClampToEdgeWrapping;
          texture.wrapT = THREE.ClampToEdgeWrapping;
          texture.anisotropy = receiveShadow ? 12 : 8;
          texture.needsUpdate = true;
        }

        const mat = new THREE.MeshStandardMaterial({
          map: texture || null,
          // Subtle warm-neutral dampening keeps bright satellite rooftops from clipping under midday California sun
          color: texture ? 0xeae6dd : 0x9b9676,
          roughness: 0.96,
          metalness: 0.0
        });
        applyAtmosphericFogScale(mat, fogScale);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = name;
        mesh.receiveShadow = receiveShadow;
        mesh.castShadow = false;
        return mesh;
      }

      // 2. Wide Regional San Luis Obispo 3D Hills Terrain (~7 km x 7 km, Bishop Peak, Cerro San Luis, Poly Mtn)
      const innerCutout = meta.campusSatellite?.tiles
        ? { ...meta.campusSatellite.tiles, zoom: meta.campusSatellite.zoom }
        : null;

      if (meta.hillsSatellite) {
        const hillsMesh = buildSatelliteTerrainMesh({
          name: 'slo-hills-terrain',
          layerMeta: meta.hillsSatellite,
          texture: hillsSatTex,
          segments: 127,
          receiveShadow: false,
          fogScale: 0.27,
          innerCutoutBounds: innerCutout
        });
        if (hillsMesh) group.add(hillsMesh);
      }

      // 3. High-Res Cal Poly Campus 3D Satellite Terrain (~1.75 km x 1.75 km at ~1m/px)
      if (meta.campusSatellite) {
        const campusMesh = buildSatelliteTerrainMesh({
          name: 'calpoly-campus-terrain',
          layerMeta: meta.campusSatellite,
          texture: campusSatTex,
          segments: 128,
          receiveShadow: true,
          fogScale: 0.27,
          edgeSkirtDrop: -1.6
        });
        if (campusMesh) group.add(campusMesh);
      }

      // 4. Real OpenStreetMap Cal Poly Campus & SLO Neighborhood Buildings (batched for 60fps!)
      let buildingCount = 0;
      if (bldgData && Array.isArray(bldgData.buildings) && bldgData.buildings.length > 0) {
        const buildingsGroup = new THREE.Group();
        buildingsGroup.name = 'osm-calpoly-buildings';

        // Warm California Mission stucco palettes with subtle window bands for campus structures
        const campusWallMats = [
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#d2c5ae', '#2a3e4c', true),
            roughness: 0.9,
            metalness: 0.03
          }),
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#c8b498', '#283b48', true),
            roughness: 0.9,
            metalness: 0.03
          }),
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#bda88c', '#2d4150', true),
            roughness: 0.9,
            metalness: 0.03
          }),
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#ccc7bc', '#283a47', true),
            roughness: 0.87,
            metalness: 0.05
          })
        ];

        const residentialWallMats = [
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#cfc4b1', '#35454f', false),
            roughness: 0.92,
            metalness: 0.02
          }),
          new THREE.MeshStandardMaterial({
            map: createCampusFacadeTexture('#bfb09c', '#35454f', false),
            roughness: 0.92,
            metalness: 0.02
          })
        ];

        const roofMats = {
          terracotta: new THREE.MeshStandardMaterial({
            map: createRoofTexture('#9f523d', '#86402e', 10),
            roughness: 0.82,
            metalness: 0.04
          }),
          metal: new THREE.MeshStandardMaterial({
            map: createRoofTexture('#636f6c', '#4d5855', 14),
            roughness: 0.56,
            metalness: 0.32
          }),
          flat: new THREE.MeshStandardMaterial({
            map: createRoofTexture('#9d978c', '#8e887e', 24),
            roughness: 0.92,
            metalness: 0.02
          }),
          shingle: new THREE.MeshStandardMaterial({
            map: createRoofTexture('#7b6c5d', '#695b4d', 12),
            roughness: 0.9,
            metalness: 0.02
          })
        };

        // Match atmospheric fog feel softly across campus buildings
        [...campusWallMats, ...residentialWallMats, ...Object.values(roofMats)].forEach((m) => {
          applyAtmosphericFogScale(m, 0.38);
        });

        const campusWallBuckets = [[], [], [], []];
        const resWallBuckets = [[], []];
        const roofBuckets = {
          terracotta: [],
          metal: [],
          flat: [],
          shingle: []
        };

        for (let i = 0; i < bldgData.buildings.length; i++) {
          const b = bldgData.buildings[i];
          if (!b || !Array.isArray(b.pts) || b.pts.length < 3) continue;

          // Sit every building solidly into the real DEM slope (embedded 5 ft below centroid ground)
          const groundY = sampleTerrainY(b.cx, b.cz);
          const yBottom = groundY - 5.0;
          const yTop = groundY + (Number.isFinite(b.h) ? b.h : 22);

          try {
            const wallGeo = createBuildingWallGeometry(b.pts, yBottom, yTop);
            const roofGeo = createBuildingRoofGeometry(b.pts, yTop + 0.06);

            if (b.kind === 'residential') {
              resWallBuckets[(b.tone || 0) % resWallBuckets.length].push(wallGeo);
            } else {
              campusWallBuckets[(b.tone || 0) % campusWallBuckets.length].push(wallGeo);
            }

            const roofKey = roofBuckets[b.roof] ? b.roof : 'flat';
            roofBuckets[roofKey].push(roofGeo);
            buildingCount++;
          } catch {
            // Skip any degenerate OSM polygon cleanly
          }
        }

        const addMergedBucket = (geos, mat, name, castShadow) => {
          if (!geos || geos.length === 0) return;
          const merged = mergeGeometries(geos, false);
          geos.forEach((g) => g.dispose());
          if (!merged) return;
          const mesh = new THREE.Mesh(merged, mat);
          mesh.name = name;
          mesh.castShadow = castShadow;
          mesh.receiveShadow = true;
          buildingsGroup.add(mesh);
        };

        campusWallBuckets.forEach((geos, idx) => {
          addMergedBucket(geos, campusWallMats[idx], `osm-campus-walls-${idx}`, true);
        });
        resWallBuckets.forEach((geos, idx) => {
          addMergedBucket(geos, residentialWallMats[idx], `osm-residential-walls-${idx}`, false);
        });
        Object.entries(roofBuckets).forEach(([key, geos]) => {
          addMergedBucket(geos, roofMats[key], `osm-roofs-${key}`, key !== 'shingle');
        });

        group.add(buildingsGroup);
      }

      return { loaded: true, buildingCount };
    } catch (err) {
      console.warn('Real Cal Poly campus map failed to load:', err);
      return { loaded: false, buildingCount: 0 };
    }
  })();

  return { group, ready };
}
