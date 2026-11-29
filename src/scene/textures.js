import * as THREE from 'three';

function makeCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx, size };
}

// Deterministic pseudo-random helper for repeatable organic textures across renders
function hash(x, y, seed = 17) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function configureTexture(canvas, { repeatX = 1, repeatY = 1, srgb = false, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createMaterialLibrary(quality = 'high') {
  const res = quality === 'low' ? 256 : 512;
  const aniso = quality === 'low' ? 2 : 8;
  const createdTextures = [];
  const track = (tex) => {
    createdTextures.push(tex);
    return tex;
  };

  // 1. Rich Walnut Timber (albedo + linear roughness)
  const buildWoodSet = ({ base, grain, dark, repeat = [1, 1], roughnessBase = 0.44 }) => {
    const { canvas: cAlbedo, ctx: a } = makeCanvas(res);
    const { canvas: cRough, ctx: r } = makeCanvas(res);
    a.fillStyle = base;
    a.fillRect(0, 0, res, res);
    r.fillStyle = `rgb(${Math.round(roughnessBase * 255)}, ${Math.round(roughnessBase * 255)}, ${Math.round(roughnessBase * 255)})`;
    r.fillRect(0, 0, res, res);

    for (let y = 0; y < res; y += 1) {
      const n = Math.sin(y * 0.085) * 0.5 + Math.sin(y * 0.24) * 0.3 + hash(y, 3) * 0.25;
      a.fillStyle = n > 0.35 ? grain : dark;
      a.globalAlpha = 0.09 + Math.abs(n) * 0.14;
      a.fillRect(0, y, res, 1);

      const roughByte = Math.round((roughnessBase + (n - 0.3) * 0.12) * 255);
      const clamped = Math.max(40, Math.min(220, roughByte));
      r.fillStyle = `rgb(${clamped},${clamped},${clamped})`;
      r.fillRect(0, y, res, 1);
    }

    // Fine cathedral grain waves
    a.globalAlpha = 0.12;
    for (let i = 0; i < 42; i += 1) {
      const y0 = hash(i, 11) * res;
      a.strokeStyle = i % 2 === 0 ? dark : grain;
      a.lineWidth = 1 + hash(i, 19) * 2.2;
      a.beginPath();
      for (let x = 0; x <= res; x += 16) {
        const y = y0 + Math.sin((x / res) * Math.PI * 2 + i) * (4 + hash(i, 23) * 8);
        if (x === 0) a.moveTo(x, y);
        else a.lineTo(x, y);
      }
      a.stroke();
    }
    a.globalAlpha = 1;

    return {
      map: track(configureTexture(cAlbedo, { repeatX: repeat[0], repeatY: repeat[1], srgb: true, anisotropy: aniso })),
      roughnessMap: track(configureTexture(cRough, { repeatX: repeat[0], repeatY: repeat[1], srgb: false, anisotropy: aniso })),
    };
  };

  // 2. Honed Flagstone / Travertine Tiles (floor + deck)
  const buildStoneFloorSet = ({ baseHex, jointHex, tilesPerAxis = 6, repeat = [6, 5], roughness = 0.52 }) => {
    const { canvas: cAlbedo, ctx: a } = makeCanvas(res);
    const { canvas: cRough, ctx: r } = makeCanvas(res);
    const { canvas: cBump, ctx: b } = makeCanvas(res);

    a.fillStyle = baseHex;
    a.fillRect(0, 0, res, res);
    r.fillStyle = `rgb(${Math.round(roughness * 255)},${Math.round(roughness * 255)},${Math.round(roughness * 255)})`;
    r.fillRect(0, 0, res, res);
    b.fillStyle = 'rgb(200,200,200)';
    b.fillRect(0, 0, res, res);

    const step = res / tilesPerAxis;
    for (let row = 0; row < tilesPerAxis; row += 1) {
      const offset = (row % 2) * (step * 0.5);
      for (let col = -1; col <= tilesPerAxis; col += 1) {
        const x = col * step + offset;
        const y = row * step;
        const tone = Math.round((hash(col + 10, row + 20) - 0.5) * 18);
        a.fillStyle = `rgba(${tone > 0 ? 255 : 40}, ${tone > 0 ? 245 : 30}, ${tone > 0 ? 228 : 22}, ${Math.abs(tone) / 140})`;
        a.fillRect(x + 2, y + 2, step - 4, step - 4);

        const rv = Math.round((roughness + (hash(row, col, 4) - 0.5) * 0.14) * 255);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
    }

    // Subtle limestone mineral speckles
    for (let i = 0; i < res * 2; i += 1) {
      const x = hash(i, 5) * res;
      const y = hash(i, 9) * res;
      const sz = 1 + hash(i, 13) * 2.5;
      a.fillStyle = i % 3 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(65,52,40,0.08)';
      a.fillRect(x, y, sz, sz);
    }

    // Grout joints
    a.strokeStyle = jointHex;
    a.lineWidth = Math.max(2, res / 170);
    r.strokeStyle = 'rgb(225,225,225)';
    r.lineWidth = Math.max(2, res / 170);
    b.strokeStyle = 'rgb(65,65,65)';
    b.lineWidth = Math.max(2, res / 170);

    for (let row = 0; row <= tilesPerAxis; row += 1) {
      const y = row * step;
      [a, r, b].forEach((ctx) => {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(res, y);
        ctx.stroke();
      });
      if (row < tilesPerAxis) {
        const offset = (row % 2) * (step * 0.5);
        for (let col = 0; col <= tilesPerAxis; col += 1) {
          const x = (col * step + offset) % res;
          [a, r, b].forEach((ctx) => {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + step);
            ctx.stroke();
          });
        }
      }
    }

    return {
      map: track(configureTexture(cAlbedo, { repeatX: repeat[0], repeatY: repeat[1], srgb: true, anisotropy: aniso })),
      roughnessMap: track(configureTexture(cRough, { repeatX: repeat[0], repeatY: repeat[1], srgb: false, anisotropy: aniso })),
      bumpMap: track(configureTexture(cBump, { repeatX: repeat[0], repeatY: repeat[1], srgb: false, anisotropy: aniso })),
    };
  };

  // 3. Fluted Vertical Wood Ribs (bar front & lounge dado)
  const buildFlutedWoodSet = (repeat = [8, 1]) => {
    const { canvas: cAlbedo, ctx: a } = makeCanvas(res);
    const { canvas: cBump, ctx: b } = makeCanvas(res);
    const flutes = 12;
    const step = res / flutes;
    for (let i = 0; i < flutes; i += 1) {
      const x = i * step;
      const gradA = a.createLinearGradient(x, 0, x + step, 0);
      gradA.addColorStop(0, '#2a190f');
      gradA.addColorStop(0.22, '#5e3c24');
      gradA.addColorStop(0.5, '#7c5132');
      gradA.addColorStop(0.78, '#55341f');
      gradA.addColorStop(1, '#2a190f');
      a.fillStyle = gradA;
      a.fillRect(x, 0, step + 0.5, res);

      const gradB = b.createLinearGradient(x, 0, x + step, 0);
      gradB.addColorStop(0, '#101010');
      gradB.addColorStop(0.5, '#f0f0f0');
      gradB.addColorStop(1, '#101010');
      b.fillStyle = gradB;
      b.fillRect(x, 0, step + 0.5, res);
    }
    return {
      map: track(configureTexture(cAlbedo, { repeatX: repeat[0], repeatY: repeat[1], srgb: true, anisotropy: aniso })),
      bumpMap: track(configureTexture(cBump, { repeatX: repeat[0], repeatY: repeat[1], srgb: false, anisotropy: aniso })),
    };
  };

  // 4. Limewashed Warm Plaster Walls
  const buildPlasterSet = (hex = '#d2c2ac') => {
    const { canvas: cAlbedo, ctx: a } = makeCanvas(res);
    const { canvas: cBump, ctx: b } = makeCanvas(res);
    a.fillStyle = hex;
    a.fillRect(0, 0, res, res);
    b.fillStyle = '#888888';
    b.fillRect(0, 0, res, res);

    for (let i = 0; i < 650; i += 1) {
      const x = hash(i, 2) * res;
      const y = hash(i, 7) * res;
      const rad = 10 + hash(i, 12) * 32;
      const light = i % 2 === 0;
      a.fillStyle = light ? 'rgba(255, 246, 232, 0.035)' : 'rgba(92, 68, 48, 0.035)';
      a.beginPath();
      a.arc(x, y, rad, 0, Math.PI * 2);
      a.fill();
      b.fillStyle = light ? 'rgba(200,200,200,0.06)' : 'rgba(70,70,70,0.06)';
      b.beginPath();
      b.arc(x, y, rad, 0, Math.PI * 2);
      b.fill();
    }
    return {
      map: track(configureTexture(cAlbedo, { repeatX: 3, repeatY: 2, srgb: true, anisotropy: aniso })),
      bumpMap: track(configureTexture(cBump, { repeatX: 3, repeatY: 2, srgb: false, anisotropy: aniso })),
    };
  };

  // 5. Honed Veined Marble (bar counter + tabletops)
  const buildMarbleSet = () => {
    const { canvas: cAlbedo, ctx: a } = makeCanvas(res);
    a.fillStyle = '#ede4d6';
    a.fillRect(0, 0, res, res);
    for (let i = 0; i < 22; i += 1) {
      a.strokeStyle = i % 3 === 0 ? 'rgba(130, 108, 86, 0.22)' : 'rgba(182, 162, 138, 0.16)';
      a.lineWidth = 0.8 + hash(i, 4) * 2.5;
      a.beginPath();
      let x = hash(i, 8) * res;
      let y = 0;
      a.moveTo(x, y);
      for (let s = 1; s <= 12; s += 1) {
        x += (hash(i, s * 3) - 0.45) * 44;
        y = (s / 12) * res;
        a.lineTo(x, y);
      }
      a.stroke();
    }
    return {
      map: track(configureTexture(cAlbedo, { repeatX: 2, repeatY: 2, srgb: true, anisotropy: aniso })),
    };
  };

  // 6. Woven Cane / Rattan Lattice with alpha transmittance for pendants & chair backs
  const buildCaneTexture = (opaqueBack = false) => {
    const { canvas, ctx } = makeCanvas(256);
    if (opaqueBack) {
      ctx.fillStyle = '#332215';
      ctx.fillRect(0, 0, 256, 256);
    } else {
      ctx.clearRect(0, 0, 256, 256);
    }
    const cell = 32;
    ctx.strokeStyle = '#c89b63';
    ctx.lineWidth = 5.5;
    for (let i = -256; i <= 512; i += cell) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i, 256);
      ctx.lineTo(i + 256, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d7ac72';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 256; i += cell) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    return track(tex);
  };

  // 7. Gallery Framed Artwork Canvas Textures
  const buildArtworkTexture = (variant = 0) => {
    const { canvas, ctx } = makeCanvas(512);
    ctx.fillStyle = '#efe5d6';
    ctx.fillRect(0, 0, 512, 512);

    // Passe-partout mat border
    ctx.strokeStyle = '#cfc1ab';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, 428, 428);

    ctx.save();
    ctx.beginPath();
    ctx.rect(58, 58, 396, 396);
    ctx.clip();

    if (variant === 0) {
      ctx.fillStyle = '#e2ccb4';
      ctx.fillRect(58, 58, 396, 396);
      ctx.fillStyle = '#9e5334';
      ctx.beginPath();
      ctx.arc(256, 260, 128, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#241a15';
      ctx.beginPath();
      ctx.arc(212, 232, 86, 0, Math.PI, true);
      ctx.fill();
      ctx.fillStyle = '#536243';
      ctx.fillRect(148, 310, 216, 110);
    } else if (variant === 1) {
      ctx.fillStyle = '#d9cdb9';
      ctx.fillRect(58, 58, 396, 396);
      ctx.strokeStyle = '#2d2018';
      ctx.lineWidth = 10;
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.arc(256, 440, 95 + i * 38, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      ctx.fillStyle = '#a86743';
      ctx.beginPath();
      ctx.arc(320, 175, 42, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e7dac6';
      ctx.fillRect(58, 58, 396, 396);
      ctx.fillStyle = '#47563f';
      for (let b = 0; b < 7; b += 1) {
        ctx.save();
        ctx.translate(256, 380);
        ctx.rotate(-0.65 + b * 0.22);
        ctx.beginPath();
        ctx.ellipse(0, -140, 24, 98, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = '#2b1e16';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(256, 445);
      ctx.quadraticCurveTo(248, 310, 256, 200);
      ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return track(tex);
  };

  // 8. Water bump/normal canvas
  const buildWaterBump = () => {
    const { canvas, ctx } = makeCanvas(256);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const w = Math.sin(x * 0.098 + Math.cos(y * 0.049) * 2.0) * 0.5
          + Math.cos(y * 0.074 + Math.sin(x * 0.049) * 1.6) * 0.5;
        const v = Math.round(128 + w * 46);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    return track(configureTexture(canvas, { repeatX: 6, repeatY: 4, srgb: false, anisotropy: 4 }));
  };

  const walnutSet = buildWoodSet({ base: '#4c2e1c', grain: '#6a432a', dark: '#2c190e', repeat: [2, 2], roughnessBase: 0.42 });
  const darkWalnutSet = buildWoodSet({ base: '#342014', grain: '#4b2f1d', dark: '#1c1009', repeat: [2, 2], roughnessBase: 0.48 });
  const stoneFloorSet = buildStoneFloorSet({ baseHex: '#bfb19d', jointHex: '#8d7f6c', tilesPerAxis: 5, repeat: [7, 5], roughness: 0.5 });
  const deckTileSet = buildStoneFloorSet({ baseHex: '#a58d74', jointHex: '#6f5c49', tilesPerAxis: 4, repeat: [6, 4], roughness: 0.65 });
  const flutedSet = buildFlutedWoodSet([7, 1]);
  const plasterSet = buildPlasterSet('#d5c4ac');
  const marbleSet = buildMarbleSet();
  const caneAlphaTex = buildCaneTexture(false);
  const caneSolidTex = buildCaneTexture(true);
  const waterBumpTex = buildWaterBump();

  const materials = {
    stoneFloor: new THREE.MeshStandardMaterial({
      map: stoneFloorSet.map,
      roughnessMap: stoneFloorSet.roughnessMap,
      bumpMap: stoneFloorSet.bumpMap,
      bumpScale: 0.015,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.7,
    }),
    deckFloor: new THREE.MeshStandardMaterial({
      map: deckTileSet.map,
      roughnessMap: deckTileSet.roughnessMap,
      bumpMap: deckTileSet.bumpMap,
      bumpScale: 0.02,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.5,
    }),
    walnut: new THREE.MeshStandardMaterial({
      map: walnutSet.map,
      roughnessMap: walnutSet.roughnessMap,
      roughness: 0.46,
      metalness: 0.04,
      envMapIntensity: 0.7,
    }),
    darkWalnut: new THREE.MeshStandardMaterial({
      map: darkWalnutSet.map,
      roughnessMap: darkWalnutSet.roughnessMap,
      roughness: 0.5,
      metalness: 0.05,
      envMapIntensity: 0.65,
    }),
    flutedWalnut: new THREE.MeshStandardMaterial({
      map: flutedSet.map,
      bumpMap: flutedSet.bumpMap,
      bumpScale: 0.055,
      roughness: 0.44,
      metalness: 0.05,
      envMapIntensity: 0.7,
    }),
    plaster: new THREE.MeshStandardMaterial({
      map: plasterSet.map,
      bumpMap: plasterSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
    marbleTop: new THREE.MeshStandardMaterial({
      map: marbleSet.map,
      roughness: 0.24,
      metalness: 0.04,
      envMapIntensity: 0.95,
    }),
    caneShade: new THREE.MeshStandardMaterial({
      map: caneAlphaTex,
      color: '#dfb27a',
      roughness: 0.8,
      metalness: 0.0,
      transparent: true,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      emissive: '#944a16',
      emissiveIntensity: 0.14,
    }),
    caneBack: new THREE.MeshStandardMaterial({
      map: caneSolidTex,
      color: '#cf9e65',
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    oliveVelvet: new THREE.MeshStandardMaterial({
      color: '#4e5b44',
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.35,
    }),
    terracottaVelvet: new THREE.MeshStandardMaterial({
      color: '#8c4c36',
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.35,
    }),
    linenOat: new THREE.MeshStandardMaterial({
      color: '#dfd5c3',
      roughness: 0.9,
      metalness: 0.0,
    }),
    brushedBrass: new THREE.MeshStandardMaterial({
      color: '#c9a368',
      roughness: 0.26,
      metalness: 0.88,
      envMapIntensity: 1.35,
    }),
    espressoSteel: new THREE.MeshStandardMaterial({
      color: '#b8b6b0',
      roughness: 0.2,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
    bronzeMullion: new THREE.MeshStandardMaterial({
      color: '#29221d',
      roughness: 0.42,
      metalness: 0.65,
      envMapIntensity: 0.9,
    }),
    ceramicIvory: new THREE.MeshStandardMaterial({
      color: '#ece4d7',
      roughness: 0.22,
      metalness: 0.05,
      envMapIntensity: 0.85,
    }),
    amberGlass: new THREE.MeshStandardMaterial({
      color: '#a86728',
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.35,
    }),
    clearGlass: new THREE.MeshStandardMaterial({
      color: '#e7f0ec',
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.14,
      envMapIntensity: 1.25,
      depthWrite: false,
    }),
    waterSurface: new THREE.MeshStandardMaterial({
      color: '#1b4a50',
      roughness: 0.1,
      metalness: 0.42,
      bumpMap: waterBumpTex,
      bumpScale: 0.018,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.45,
    }),
    poolBasin: new THREE.MeshStandardMaterial({
      color: '#16282a',
      roughness: 0.45,
      metalness: 0.1,
    }),
    terracottaPot: new THREE.MeshStandardMaterial({
      color: '#9e5c40',
      roughness: 0.78,
      metalness: 0.02,
    }),
    foliageDeep: new THREE.MeshStandardMaterial({
      color: '#3c5735',
      roughness: 0.68,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    foliageOlive: new THREE.MeshStandardMaterial({
      color: '#60744e',
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    coveGlow: new THREE.MeshStandardMaterial({
      color: '#ffdfae',
      emissive: '#ffb868',
      emissiveIntensity: 1.25,
      roughness: 0.3,
    }),
    nicheGlow: new THREE.MeshStandardMaterial({
      color: '#ffd69a',
      emissive: '#ffaa4e',
      emissiveIntensity: 1.65,
      roughness: 0.2,
    }),
    bulbFilament: new THREE.MeshStandardMaterial({
      color: '#fff1d1',
      emissive: '#ffc266',
      emissiveIntensity: 2.3,
      roughness: 0.15,
    }),
    frostedShade: new THREE.MeshStandardMaterial({
      color: '#f5e2c4',
      emissive: '#ffa64a',
      emissiveIntensity: 0.95,
      roughness: 0.36,
      transparent: true,
      opacity: 0.92,
    }),
    galleryArt0: new THREE.MeshStandardMaterial({ map: buildArtworkTexture(0), roughness: 0.7, metalness: 0 }),
    galleryArt1: new THREE.MeshStandardMaterial({ map: buildArtworkTexture(1), roughness: 0.7, metalness: 0 }),
    galleryArt2: new THREE.MeshStandardMaterial({ map: buildArtworkTexture(2), roughness: 0.7, metalness: 0 }),
  };

  function dispose() {
    Object.values(materials).forEach((m) => m.dispose?.());
    createdTextures.forEach((t) => t.dispose?.());
  }

  return { materials, waterBumpTex, dispose };
}
