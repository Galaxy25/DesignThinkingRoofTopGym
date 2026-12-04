import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { loadDaylightHDRI } from './assetLoader.js';

export const TIME_PRESETS = {
  morning: {
    label: 'Morning',
    elevation: 26,
    azimuth: 112,
    sunColor: 0xffe0b2,
    sunIntensity: 1.95,
    hemiSky: 0x9ec5e8,
    hemiGround: 0x5c5344,
    hemiIntensity: 0.52,
    fillColor: 0x9bc0e0,
    fillIntensity: 0.16,
    fogColor: 0x9cc0d8,
    fogDensity: 0.00032,
    turbidity: 3.8,
    rayleigh: 1.6,
    mieCoefficient: 0.0035,
    mieDirectionalG: 0.8,
    exposure: 0.78,
    envIntensity: 0.4,
    useDaylightHDRI: true,
    nightLights: 0
  },
  midday: {
    label: 'SLO Midday',
    elevation: 48,
    azimuth: 162,
    sunColor: 0xfff0d4,
    sunIntensity: 2.15,
    hemiSky: 0x8fbce6,
    hemiGround: 0x5a5547,
    hemiIntensity: 0.55,
    fillColor: 0x9ec2e6,
    fillIntensity: 0.18,
    fogColor: 0x8fb8d6,
    fogDensity: 0.00024,
    turbidity: 2.4,
    rayleigh: 1.45,
    mieCoefficient: 0.0025,
    mieDirectionalG: 0.78,
    exposure: 0.8,
    envIntensity: 0.42,
    useDaylightHDRI: true,
    nightLights: 0
  },
  golden: {
    label: 'Golden Hour',
    elevation: 13,
    azimuth: 248,
    sunColor: 0xffa652,
    sunIntensity: 2.2,
    hemiSky: 0xe6a87c,
    hemiGround: 0x4b4238,
    hemiIntensity: 0.5,
    fillColor: 0xd99b6c,
    fillIntensity: 0.16,
    fogColor: 0xc99672,
    fogDensity: 0.00038,
    turbidity: 7.5,
    rayleigh: 2.5,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.85,
    exposure: 0.82,
    envIntensity: 0.36,
    useDaylightHDRI: true,
    nightLights: 0.65
  },
  dusk: {
    label: 'Twilight',
    elevation: 2.5,
    azimuth: 266,
    sunColor: 0xff7b47,
    sunIntensity: 0.65,
    hemiSky: 0x3b537a,
    hemiGround: 0x1f2825,
    hemiIntensity: 0.45,
    fillColor: 0x45608a,
    fillIntensity: 0.14,
    fogColor: 0x263950,
    fogDensity: 0.00055,
    turbidity: 9.5,
    rayleigh: 3.0,
    mieCoefficient: 0.006,
    mieDirectionalG: 0.88,
    exposure: 0.88,
    envIntensity: 0.32,
    useDaylightHDRI: false,
    nightLights: 1.0
  }
};

export function createSkyAndLighting(scene, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(6500);
  scene.add(sky);

  const sunVec = new THREE.Vector3();
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const hemi = new THREE.HemisphereLight(0x8fbce6, 0x5a5547, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d4, 2.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 520;
  const d = 155;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(55, 0, 30);

  // Subtle fill light to prevent overly crushed shadows inside the rig bays
  const fill = new THREE.DirectionalLight(0x9ec2e6, 0.18);
  fill.position.set(140, 60, -120);
  scene.add(fill);

  // Warm rooftop LED wall sconces / string-light ambiance for golden hour & dusk
  const rooftopLights = [];
  const sconcePositions = [
    [82, 7.6, -46.5],
    [98, 7.6, -46.5],
    [109.8, 7.8, -28],
    [109.8, 7.8, -10],
    [109.8, 7.8, 10],
    [76, 8.2, 25.2],
    [40, 8.2, 26.8],
    [13.5, 8.0, 56],
    [12.5, 8.0, 98],
    [11.5, 8.0, 134]
  ];
  const sconceGroup = new THREE.Group();
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x262c2a,
    metalness: 0.7,
    roughness: 0.35
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: 0xffb960,
    emissiveIntensity: 0.2
  });

  sconcePositions.forEach(([x, y, z], idx) => {
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.85, 12),
      housingMat
    );
    housing.position.set(x, y, z);
    sconceGroup.add(housing);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.14, 12),
      bulbMat
    );
    lens.position.set(x, y - 0.44, z);
    sconceGroup.add(lens);

    // Place actual point lights at key zones for realistic warm evening pools
    if (idx % 2 === 0) {
      const pt = new THREE.PointLight(0xffbe73, 0, 68, 1.5);
      pt.position.set(x, y - 0.7, z);
      pt.visible = false;
      sconceGroup.add(pt);
      rooftopLights.push(pt);
    }
  });
  scene.add(sconceGroup);

  let skyEnvRT = null;
  let hdriEnvTexture = null;
  let activePresetKey = 'midday';

  function bakeSkyEnvironment(intensity) {
    if (skyEnvRT) skyEnvRT.dispose();
    const skyOnly = new THREE.Scene();
    const skyClone = sky.clone();
    skyOnly.add(skyClone);
    skyEnvRT = pmrem.fromScene(skyOnly, 0.04);
    scene.environment = skyEnvRT.texture;
    scene.environmentIntensity = intensity;
  }

  function applyEnvironmentForPreset(preset) {
    if (preset.useDaylightHDRI && hdriEnvTexture) {
      scene.environment = hdriEnvTexture;
      scene.environmentIntensity = preset.envIntensity;
    } else {
      bakeSkyEnvironment(preset.envIntensity);
    }
  }

  // Load real downloaded 1K California daylight HDRI asynchronously (graceful fallback to Sky PMREM)
  loadDaylightHDRI(renderer, './assets/hdri/slo_sky_1k.hdr')
    .then((envTex) => {
      hdriEnvTexture = envTex;
      const current = TIME_PRESETS[activePresetKey] || TIME_PRESETS.midday;
      if (current.useDaylightHDRI) {
        scene.environment = hdriEnvTexture;
        scene.environmentIntensity = current.envIntensity;
      }
    })
    .catch(() => {
      // Sky PMREM fallback is already active
    });

  function applyTimeOfDay(presetKey) {
    const p = TIME_PRESETS[presetKey] || TIME_PRESETS.midday;
    activePresetKey = TIME_PRESETS[presetKey] ? presetKey : 'midday';

    const uniforms = sky.material.uniforms;
    uniforms['turbidity'].value = p.turbidity;
    uniforms['rayleigh'].value = p.rayleigh;
    uniforms['mieCoefficient'].value = p.mieCoefficient;
    uniforms['mieDirectionalG'].value = p.mieDirectionalG;

    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    sunVec.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(sunVec);

    sun.position.set(
      55 + sunVec.x * 230,
      Math.max(18, sunVec.y * 230),
      30 + sunVec.z * 230
    );
    sun.color.setHex(p.sunColor);
    sun.intensity = p.sunIntensity;

    hemi.color.setHex(p.hemiSky);
    hemi.groundColor.setHex(p.hemiGround);
    hemi.intensity = p.hemiIntensity;

    fill.color.setHex(p.fillColor);
    fill.intensity = p.fillIntensity;

    scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    renderer.toneMappingExposure = p.exposure;

    // Update rooftop dusk sconces (disable inactive daytime point lights to save shader cost)
    const lightsOn = p.nightLights > 0;
    bulbMat.emissiveIntensity = lightsOn ? 1.8 * p.nightLights : 0.1;
    rooftopLights.forEach((pt) => {
      pt.visible = lightsOn;
      pt.intensity = p.nightLights * 55;
    });

    applyEnvironmentForPreset(p);
  }

  applyTimeOfDay('midday');

  return {
    sky,
    sun,
    hemi,
    sconceGroup,
    applyTimeOfDay
  };
}
