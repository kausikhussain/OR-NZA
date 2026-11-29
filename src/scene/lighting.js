import * as THREE from 'three';
import gsap from 'gsap';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const ATMOSPHERE_PRESETS = {
  day: {
    sunElevation: 42,
    sunAzimuth: 142,
    sunColor: '#fffaf2',
    sunIntensity: 3.1,
    hemiSky: '#a8d5f7',
    hemiGround: '#c4b197',
    hemiIntensity: 1.12,
    fillColor: '#ffffff',
    fillIntensity: 0.45,
    barLightIntensity: 0.35,
    loungeLightIntensity: 0.3,
    terraceLightIntensity: 0.15,
    poolGlowIntensity: 0.05,
    fogColor: '#d9e7f2',
    fogDensity: 0.003,
    exposure: 1.0,
    envIntensity: 0.82,
    turbidity: 1.8,
    rayleigh: 0.85,
    mieCoefficient: 0.0025,
    mieDirectionalG: 0.72,
    coveEmissive: 0.08,
    nicheEmissive: 0.18,
    bulbEmissive: 0.1,
    shadeEmissive: 0.05,
    poolGlowEmissive: 0.06,
    glassReflection: 0.2,
  },
  sunset: {
    sunElevation: 4.5,
    sunAzimuth: 172,
    sunColor: '#ff8e47',
    sunIntensity: 2.75,
    hemiSky: '#ffb078',
    hemiGround: '#4a2f22',
    hemiIntensity: 0.64,
    fillColor: '#ffb570',
    fillIntensity: 0.82,
    barLightIntensity: 1.95,
    loungeLightIntensity: 1.65,
    terraceLightIntensity: 1.25,
    poolGlowIntensity: 0.65,
    fogColor: '#8d533d',
    fogDensity: 0.0058,
    exposure: 1.04,
    envIntensity: 0.54,
    turbidity: 9.8,
    rayleigh: 3.4,
    mieCoefficient: 0.0052,
    mieDirectionalG: 0.74,
    coveEmissive: 1.4,
    nicheEmissive: 1.85,
    bulbEmissive: 2.25,
    shadeEmissive: 1.05,
    poolGlowEmissive: 0.85,
    glassReflection: 0.14,
  },
  night: {
    sunElevation: -4.5,
    sunAzimuth: 175,
    sunColor: '#4868a6',
    sunIntensity: 0.28,
    hemiSky: '#111a2e',
    hemiGround: '#1a110d',
    hemiIntensity: 0.24,
    fillColor: '#ffa858',
    fillIntensity: 0.55,
    barLightIntensity: 2.85,
    loungeLightIntensity: 2.2,
    terraceLightIntensity: 1.75,
    poolGlowIntensity: 1.85,
    fogColor: '#0b0e17',
    fogDensity: 0.0115,
    exposure: 1.1,
    envIntensity: 0.24,
    turbidity: 1.2,
    rayleigh: 0.2,
    mieCoefficient: 0.002,
    mieDirectionalG: 0.68,
    coveEmissive: 2.15,
    nicheEmissive: 2.45,
    bulbEmissive: 3.4,
    shadeEmissive: 1.65,
    poolGlowEmissive: 1.9,
    glassReflection: 0.28,
  },
};

export function createLightingRig({ renderer, scene, camera, materials, quality = 'high' }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = ATMOSPHERE_PRESETS.sunset.envIntensity;

  const fog = new THREE.FogExp2(ATMOSPHERE_PRESETS.sunset.fogColor, ATMOSPHERE_PRESETS.sunset.fogDensity);
  scene.fog = fog;

  const sky = new Sky();
  sky.scale.setScalar(260);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight('#ffb078', '#4a2f22', ATMOSPHERE_PRESETS.sunset.hemiIntensity);
  scene.add(hemi);

  const shadowSize = quality === 'low' ? 1024 : 2048;
  const sun = new THREE.DirectionalLight('#ff8e47', ATMOSPHERE_PRESETS.sunset.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 65;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);

  // Focused pools of light creating genuine chiaroscuro in Evening & Night modes
  const centerFill = new THREE.PointLight('#ffb570', ATMOSPHERE_PRESETS.sunset.fillIntensity, 18, 1.5);
  centerFill.position.set(0, 3.3, -1.6);
  scene.add(centerFill);

  const barLight = new THREE.PointLight('#ffaa58', ATMOSPHERE_PRESETS.sunset.barLightIntensity, 14, 1.6);
  barLight.position.set(-5.6, 2.75, -0.8);
  scene.add(barLight);

  const loungeLight = new THREE.PointLight('#ffb972', ATMOSPHERE_PRESETS.sunset.loungeLightIntensity, 13, 1.6);
  loungeLight.position.set(6.0, 2.8, 0.2);
  scene.add(loungeLight);

  const terraceLight = new THREE.PointLight('#ffaa58', ATMOSPHERE_PRESETS.sunset.terraceLightIntensity, 15, 1.5);
  terraceLight.position.set(5.2, 3.0, -10.5);
  scene.add(terraceLight);

  // Submerged teal/emerald pool cove bounce light
  const poolGlowLight = new THREE.PointLight('#44cbb8', ATMOSPHERE_PRESETS.sunset.poolGlowIntensity, 12, 1.6);
  poolGlowLight.position.set(-3.2, 0.75, -10.6);
  scene.add(poolGlowLight);

  let composer = null;
  let bloomPass = null;
  if (quality !== 'low') {
    try {
      const size = new THREE.Vector2();
      renderer.getSize(size);
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.13, 0.36, 1.08);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch {
      composer = null;
    }
  }

  const state = {
    sunElevation: ATMOSPHERE_PRESETS.sunset.sunElevation,
    sunAzimuth: ATMOSPHERE_PRESETS.sunset.sunAzimuth,
    turbidity: ATMOSPHERE_PRESETS.sunset.turbidity,
    rayleigh: ATMOSPHERE_PRESETS.sunset.rayleigh,
    mieCoefficient: ATMOSPHERE_PRESETS.sunset.mieCoefficient,
    mieDirectionalG: ATMOSPHERE_PRESETS.sunset.mieDirectionalG,
    exposure: ATMOSPHERE_PRESETS.sunset.exposure,
    envIntensity: ATMOSPHERE_PRESETS.sunset.envIntensity,
  };

  const sunDir = new THREE.Vector3();

  function syncDerivedUniforms() {
    const phi = THREE.MathUtils.degToRad(90 - state.sunElevation);
    const theta = THREE.MathUtils.degToRad(state.sunAzimuth);
    sunDir.setFromSphericalCoords(1, phi, theta);

    const skyUniforms = sky.material.uniforms;
    skyUniforms.turbidity.value = state.turbidity;
    skyUniforms.rayleigh.value = state.rayleigh;
    skyUniforms.mieCoefficient.value = state.mieCoefficient;
    skyUniforms.mieDirectionalG.value = state.mieDirectionalG;
    skyUniforms.sunPosition.value.copy(sunDir);

    renderer.toneMappingExposure = state.exposure;
    scene.environmentIntensity = state.envIntensity;
  }

  syncDerivedUniforms();

  let activeTween = null;
  let currentMode = 'sunset';

  function setAtmosphere(mode, immediate = false) {
    const preset = ATMOSPHERE_PRESETS[mode] || ATMOSPHERE_PRESETS.sunset;
    currentMode = mode in ATMOSPHERE_PRESETS ? mode : 'sunset';
    if (activeTween) activeTween.kill();

    const targetSunColor = new THREE.Color(preset.sunColor);
    const targetHemiSky = new THREE.Color(preset.hemiSky);
    const targetHemiGround = new THREE.Color(preset.hemiGround);
    const targetFillColor = new THREE.Color(preset.fillColor);
    const targetFogColor = new THREE.Color(preset.fogColor);

    if (immediate) {
      Object.assign(state, {
        sunElevation: preset.sunElevation,
        sunAzimuth: preset.sunAzimuth,
        turbidity: preset.turbidity,
        rayleigh: preset.rayleigh,
        mieCoefficient: preset.mieCoefficient,
        mieDirectionalG: preset.mieDirectionalG,
        exposure: preset.exposure,
        envIntensity: preset.envIntensity,
      });
      sun.color.copy(targetSunColor);
      sun.intensity = preset.sunIntensity;
      hemi.color.copy(targetHemiSky);
      hemi.groundColor.copy(targetHemiGround);
      hemi.intensity = preset.hemiIntensity;
      centerFill.color.copy(targetFillColor);
      centerFill.intensity = preset.fillIntensity;
      barLight.intensity = preset.barLightIntensity;
      loungeLight.intensity = preset.loungeLightIntensity;
      terraceLight.intensity = preset.terraceLightIntensity;
      poolGlowLight.intensity = preset.poolGlowIntensity;
      fog.color.copy(targetFogColor);
      fog.density = preset.fogDensity;
      if (materials) {
        materials.coveGlow.emissiveIntensity = preset.coveEmissive;
        materials.nicheGlow.emissiveIntensity = preset.nicheEmissive;
        materials.bulbFilament.emissiveIntensity = preset.bulbEmissive;
        materials.frostedShade.emissiveIntensity = preset.shadeEmissive;
        if (materials.poolCoveGlow) materials.poolCoveGlow.emissiveIntensity = preset.poolGlowEmissive;
        materials.clearGlass.opacity = preset.glassReflection;
      }
      if (bloomPass) bloomPass.strength = mode === 'night' ? 0.22 : mode === 'sunset' ? 0.13 : 0.06;
      syncDerivedUniforms();
      return;
    }

    const tl = gsap.timeline({ onUpdate: syncDerivedUniforms });
    tl.to(state, {
      duration: 1.1,
      ease: 'power2.inOut',
      sunElevation: preset.sunElevation,
      sunAzimuth: preset.sunAzimuth,
      turbidity: preset.turbidity,
      rayleigh: preset.rayleigh,
      mieCoefficient: preset.mieCoefficient,
      mieDirectionalG: preset.mieDirectionalG,
      exposure: preset.exposure,
      envIntensity: preset.envIntensity,
    }, 0);
    tl.to(sun, { duration: 1.1, ease: 'power2.inOut', intensity: preset.sunIntensity }, 0);
    tl.to(sun.color, { duration: 1.1, ease: 'power2.inOut', r: targetSunColor.r, g: targetSunColor.g, b: targetSunColor.b }, 0);
    tl.to(hemi, { duration: 1.1, ease: 'power2.inOut', intensity: preset.hemiIntensity }, 0);
    tl.to(hemi.color, { duration: 1.1, ease: 'power2.inOut', r: targetHemiSky.r, g: targetHemiSky.g, b: targetHemiSky.b }, 0);
    tl.to(hemi.groundColor, { duration: 1.1, ease: 'power2.inOut', r: targetHemiGround.r, g: targetHemiGround.g, b: targetHemiGround.b }, 0);
    tl.to(centerFill, { duration: 1.1, ease: 'power2.inOut', intensity: preset.fillIntensity }, 0);
    tl.to(centerFill.color, { duration: 1.1, ease: 'power2.inOut', r: targetFillColor.r, g: targetFillColor.g, b: targetFillColor.b }, 0);
    tl.to(barLight, { duration: 1.1, ease: 'power2.inOut', intensity: preset.barLightIntensity }, 0);
    tl.to(loungeLight, { duration: 1.1, ease: 'power2.inOut', intensity: preset.loungeLightIntensity }, 0);
    tl.to(terraceLight, { duration: 1.1, ease: 'power2.inOut', intensity: preset.terraceLightIntensity }, 0);
    tl.to(poolGlowLight, { duration: 1.1, ease: 'power2.inOut', intensity: preset.poolGlowIntensity }, 0);
    tl.to(fog, { duration: 1.1, ease: 'power2.inOut', density: preset.fogDensity }, 0);
    tl.to(fog.color, { duration: 1.1, ease: 'power2.inOut', r: targetFogColor.r, g: targetFogColor.g, b: targetFogColor.b }, 0);

    if (materials) {
      tl.to(materials.coveGlow, { duration: 1.1, emissiveIntensity: preset.coveEmissive }, 0);
      tl.to(materials.nicheGlow, { duration: 1.1, emissiveIntensity: preset.nicheEmissive }, 0);
      tl.to(materials.bulbFilament, { duration: 1.1, emissiveIntensity: preset.bulbEmissive }, 0);
      tl.to(materials.frostedShade, { duration: 1.1, emissiveIntensity: preset.shadeEmissive }, 0);
      if (materials.poolCoveGlow) tl.to(materials.poolCoveGlow, { duration: 1.1, emissiveIntensity: preset.poolGlowEmissive }, 0);
      tl.to(materials.clearGlass, { duration: 1.1, opacity: preset.glassReflection }, 0);
    }
    if (bloomPass) {
      tl.to(bloomPass, { duration: 1.1, strength: mode === 'night' ? 0.22 : mode === 'sunset' ? 0.13 : 0.06 }, 0);
    }
    activeTween = tl;
  }

  function updateShadowRig(focusPos) {
    const cx = Math.round(focusPos.x * 0.5) * 2;
    const cz = Math.round(focusPos.z * 0.5) * 2;
    sun.target.position.set(cx, 0, cz);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 28);
    sun.target.updateMatrixWorld();
  }

  function resize(width, height) {
    if (composer) composer.setSize(width, height);
  }

  function render() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function dispose() {
    if (activeTween) activeTween.kill();
    composer?.dispose?.();
    pmrem.dispose();
    envTex.dispose();
  }

  setAtmosphere('sunset', true);

  return {
    setAtmosphere,
    getMode: () => currentMode,
    updateShadowRig,
    resize,
    render,
    dispose,
  };
}
