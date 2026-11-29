import * as THREE from 'three';

function addBox(parent, size, pos, material, { castShadow = true, receiveShadow = true, rotY = 0 } = {}) {
  const [w, h, d] = size;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  if (rotY) mesh.rotation.y = rotY;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function buildJaliScreen(materials) {
  const screen = new THREE.Group();
  const w = 1.68;
  const h = 3.05;
  const depth = 0.09;

  // Outer stiles & rails
  addBox(screen, [0.09, h, depth], [-w / 2, h / 2, 0], materials.walnut);
  addBox(screen, [0.09, h, depth], [w / 2, h / 2, 0], materials.walnut);
  addBox(screen, [w + 0.09, 0.1, depth], [0, h, 0], materials.walnut);
  addBox(screen, [w + 0.09, 0.14, depth + 0.03], [0, 0.07, 0], materials.darkWalnut);

  // Geometric intersecting lattice slats
  const slatGeo = new THREE.BoxGeometry(0.032, h - 0.14, 0.032);
  for (let i = -3; i <= 3; i += 1) {
    const slat = new THREE.Mesh(slatGeo, materials.walnut);
    slat.position.set(i * 0.21, h / 2, 0);
    slat.castShadow = true;
    slat.receiveShadow = true;
    screen.add(slat);
  }
  const crossGeo = new THREE.BoxGeometry(w - 0.06, 0.03, 0.032);
  for (let y = 0.35; y < h - 0.15; y += 0.36) {
    const cross = new THREE.Mesh(crossGeo, materials.walnut);
    cross.position.set(0, y, 0);
    cross.castShadow = true;
    screen.add(cross);
  }
  return screen;
}

function buildPlanterTree(materials, type = 'olive', scale = 1) {
  const group = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.48, 18), materials.terracottaPot);
  pot.position.y = 0.24;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.032, 8, 18), materials.terracottaPot);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.48;
  group.add(rim);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 14), materials.darkWalnut);
  soil.position.y = 0.45;
  group.add(soil);

  const swayNodes = [];
  if (type === 'palm') {
    for (let stem = 0; stem < 3; stem += 1) {
      const a = stem * ((Math.PI * 2) / 3) + 0.4;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.055, 1.35 + stem * 0.25, 8), materials.walnut);
      trunk.position.set(Math.cos(a) * 0.08, 1.05, Math.sin(a) * 0.08);
      trunk.rotation.z = (Math.random() - 0.5) * 0.15;
      trunk.castShadow = true;
      group.add(trunk);

      const crown = new THREE.Group();
      crown.position.set(trunk.position.x, 1.65 + stem * 0.18, trunk.position.z);
      for (let f = 0; f < 6; f += 1) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 5), materials.foliageDeep);
        frond.scale.set(0.55, 1, 0.22);
        const angle = (f / 6) * Math.PI * 2;
        frond.rotation.order = 'YXZ';
        frond.rotation.y = angle;
        frond.rotation.x = 1.05;
        frond.position.set(Math.sin(angle) * 0.35, -0.08, Math.cos(angle) * 0.35);
        frond.castShadow = true;
        crown.add(frond);
      }
      swayNodes.push(crown);
      group.add(crown);
    }
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 1.35, 10), materials.darkWalnut);
    trunk.position.y = 1.08;
    trunk.castShadow = true;
    group.add(trunk);

    const canopy = new THREE.Group();
    canopy.position.y = 1.82;
    const puffs = [
      [0, 0.16, 0, 0.42],
      [-0.3, -0.02, 0.15, 0.33],
      [0.3, 0.04, -0.16, 0.35],
      [0.14, 0.32, 0.2, 0.31],
      [-0.18, 0.26, -0.2, 0.29],
      [0.02, -0.1, -0.26, 0.28],
    ];
    puffs.forEach(([px, py, pz, r], idx) => {
      const puff = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 2),
        idx % 2 === 0 ? materials.foliageOlive : materials.foliageDeep,
      );
      puff.position.set(px, py, pz);
      puff.scale.set(1.25, 0.72, 1.25);
      puff.castShadow = true;
      canopy.add(puff);
    });
    swayNodes.push(canopy);
    group.add(canopy);
  }

  group.scale.setScalar(scale);
  return { group, swayNodes };
}

function buildEspressoBar(materials) {
  const bar = new THREE.Group();
  bar.position.set(-5.7, 0, -0.8);

  // Curved fluted apron body (central box + bullnose ends)
  addBox(bar, [0.92, 1.0, 5.4], [0, 0.5, 0], materials.flutedWalnut);
  const endNorth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.0, 24), materials.flutedWalnut);
  endNorth.position.set(0, 0.5, -2.7);
  endNorth.castShadow = true;
  endNorth.receiveShadow = true;
  bar.add(endNorth);

  const endSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.0, 24), materials.flutedWalnut);
  endSouth.position.set(0, 0.5, 2.7);
  endSouth.castShadow = true;
  endSouth.receiveShadow = true;
  bar.add(endSouth);

  // Chamfered cream marble countertop overhanging towards guests (+X)
  addBox(bar, [1.18, 0.075, 5.5], [0.08, 1.035, 0], materials.marbleTop);
  const topNorth = new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.075, 24), materials.marbleTop);
  topNorth.position.set(0.08, 1.035, -2.75);
  topNorth.castShadow = true;
  topNorth.receiveShadow = true;
  bar.add(topNorth);

  const topSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.075, 24), materials.marbleTop);
  topSouth.position.set(0.08, 1.035, 2.75);
  topSouth.castShadow = true;
  topSouth.receiveShadow = true;
  bar.add(topSouth);

  // Brushed brass guest footrest rail along +X front
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.7, 12), materials.brushedBrass);
  rail.rotation.x = Math.PI / 2;
  rail.position.set(0.68, 0.18, 0);
  bar.add(rail);
  for (let z = -2.4; z <= 2.4; z += 1.2) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), materials.brushedBrass);
    stand.rotation.z = Math.PI / 2;
    stand.position.set(0.56, 0.18, z);
    bar.add(stand);
  }

  // Commercial 2-Group Espresso Machine
  const machine = new THREE.Group();
  machine.position.set(-0.08, 1.075, -0.75);
  addBox(machine, [0.46, 0.42, 0.86], [0, 0.21, 0], materials.espressoSteel);
  addBox(machine, [0.42, 0.05, 0.82], [0.02, 0.43, 0], materials.brushedBrass);
  addBox(machine, [0.22, 0.05, 0.82], [0.24, 0.03, 0], materials.bronzeMullion);
  // Twin group heads & portafilters facing +X
  [-0.22, 0.22].forEach((zOff) => {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 14), materials.espressoSteel);
    head.position.set(0.25, 0.26, zOff);
    machine.add(head);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.18, 8), materials.walnut);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.36, 0.23, zOff);
    machine.add(handle);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.06, 12), materials.ceramicIvory);
    cup.position.set(0.25, 0.085, zOff);
    machine.add(cup);
  });
  // Demitasse warmers on top
  for (let r = 0; r < 4; r += 1) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.075, 10), materials.ceramicIvory);
    stack.position.set(-0.02 + (r % 2) * 0.1, 0.48, -0.26 + Math.floor(r / 2) * 0.14);
    machine.add(stack);
  }
  bar.add(machine);

  // Espresso burr grinder
  const grinder = new THREE.Group();
  grinder.position.set(-0.05, 1.075, 0.18);
  addBox(grinder, [0.2, 0.34, 0.2], [0, 0.17, 0], materials.bronzeMullion);
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, 0.24, 14), materials.amberGlass);
  hopper.position.y = 0.45;
  grinder.add(hopper);
  bar.add(grinder);

  // Oak V60 Pour-over bridge
  const brewStand = new THREE.Group();
  brewStand.position.set(0.05, 1.075, 1.15);
  addBox(brewStand, [0.16, 0.03, 0.56], [0, 0.24, 0], materials.walnut);
  addBox(brewStand, [0.16, 0.24, 0.03], [0, 0.12, -0.26], materials.walnut);
  addBox(brewStand, [0.16, 0.24, 0.03], [0, 0.12, 0.26], materials.walnut);
  [-0.12, 0.12].forEach((zOff) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 14, 1, true), materials.ceramicIvory);
    cone.rotation.x = Math.PI;
    cone.position.set(0, 0.29, zOff);
    brewStand.add(cone);
    const server = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), materials.clearGlass);
    server.scale.set(1, 0.85, 1);
    server.position.set(0, 0.08, zOff);
    brewStand.add(server);
  });
  bar.add(brewStand);

  // Pastry Glass Cloche Dome
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.028, 18), materials.walnut);
  tray.position.set(0.12, 1.09, -2.05);
  bar.add(tray);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2), materials.clearGlass);
  dome.position.set(0.12, 1.105, -2.05);
  bar.add(dome);

  // Back Bar Prep Counter along West wall
  addBox(bar, [0.72, 0.92, 6.8], [-2.15, 0.46, 0], materials.darkWalnut);
  addBox(bar, [0.76, 0.05, 6.84], [-2.15, 0.945, 0], materials.marbleTop);

  // Overhead Suspended Brass Canopy & Stemware Rack
  const rack = new THREE.Group();
  rack.position.set(0.08, 3.05, 0);
  addBox(rack, [0.78, 0.04, 5.2], [0, 0, 0], materials.brushedBrass, { castShadow: false });
  [-2.1, 0, 2.1].forEach((zOff) => {
    [-0.3, 0.3].forEach((xOff) => {
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.65, 8), materials.brushedBrass);
      hanger.position.set(xOff, 0.82, zOff);
      rack.add(hanger);
    });
  });
  // Hanging crystal glasses
  for (let z = -2.1; z <= 2.1; z += 0.35) {
    const goblet = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 10, 1, true), materials.clearGlass);
    goblet.position.set(0.14, -0.1, z);
    rack.add(goblet);
  }
  bar.add(rack);

  return bar;
}

function buildArchedBarWall(materials) {
  const wall = new THREE.Group();
  wall.position.set(-8.65, 0, 0);

  // Solid base wall behind arches
  addBox(wall, [0.22, 4.7, 13.0], [-0.28, 2.35, -0.6], materials.plaster, { castShadow: false });

  // Build 4 back-lit arched niches at z = -4.2, -1.9, 0.4, 2.7
  const nicheCenters = [-4.2, -1.9, 0.4, 2.7];
  // Vertical pilasters between arches
  [-5.75, -3.05, -0.75, 1.55, 4.15].forEach((pz, idx) => {
    const w = idx === 0 || idx === 4 ? 1.0 : 0.46;
    addBox(wall, [0.36, 4.7, w], [0.02, 2.35, pz], materials.plaster);
  });
  // Spandrel above arches
  addBox(wall, [0.36, 1.25, 12.6], [0.02, 4.05, -0.6], materials.plaster);

  nicheCenters.forEach((nz) => {
    // Glowing recessed arch halo strip
    const archHalo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.032, 8, 24, Math.PI), materials.nicheGlow);
    archHalo.rotation.y = Math.PI / 2;
    archHalo.position.set(-0.08, 2.65, nz);
    wall.add(archHalo);

    const archFrame = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.075, 8, 24, Math.PI), materials.walnut);
    archFrame.rotation.y = Math.PI / 2;
    archFrame.position.set(0.08, 2.65, nz);
    wall.add(archFrame);

    // 3 Oak display shelves per alcove with ceramic bottles/jars
    [1.35, 1.88, 2.42].forEach((sy, sIdx) => {
      addBox(wall, [0.24, 0.035, 1.48], [-0.06, sy, nz], materials.walnut);
      for (let b = -2; b <= 2; b += 1) {
        const useAmber = (b + sIdx) % 2 === 0;
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(useAmber ? 0.045 : 0.055, 0.055, useAmber ? 0.28 : 0.22, 10),
          useAmber ? materials.amberGlass : materials.ceramicIvory,
        );
        bottle.position.set(-0.04, sy + (useAmber ? 0.16 : 0.13), nz + b * 0.26);
        bottle.castShadow = true;
        wall.add(bottle);
      }
    });
  });

  return wall;
}

function buildBanquetteGalleryWall(materials) {
  const wall = new THREE.Group();
  wall.position.set(8.6, 0, 0);

  // Full upper plaster & fluted walnut lower wainscot dado
  addBox(wall, [0.28, 4.7, 13.0], [0.1, 2.35, -0.6], materials.plaster);
  addBox(wall, [0.34, 1.38, 12.9], [0.06, 0.69, -0.6], materials.flutedWalnut);
  addBox(wall, [0.38, 0.055, 12.9], [0.05, 1.4, -0.6], materials.walnut);

  // Built-in olive velvet curved banquette booth along East wall (lounge-1 zone)
  const booth = new THREE.Group();
  booth.position.set(-0.82, 0, 0.4);
  addBox(booth, [0.82, 0.42, 4.4], [0.18, 0.21, 0], materials.darkWalnut);
  addBox(booth, [0.76, 0.14, 4.3], [0.14, 0.48, 0], materials.oliveVelvet);
  addBox(booth, [0.22, 0.62, 4.3], [0.44, 0.8, 0], materials.oliveVelvet);
  // Cushioned bolster throw pillows
  [-1.5, -0.45, 0.55, 1.6].forEach((pz, idx) => {
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.34, 0.42),
      idx % 2 === 0 ? materials.terracottaVelvet : materials.linenOat,
    );
    pillow.position.set(0.28, 0.72, pz);
    pillow.rotation.z = 0.22;
    pillow.castShadow = true;
    booth.add(pillow);
  });
  wall.add(booth);

  // 3 Framed gallery artworks with brass picture lights
  const artMats = [materials.galleryArt0, materials.galleryArt1, materials.galleryArt2];
  [-2.35, 0.4, 3.15].forEach((az, idx) => {
    const frame = new THREE.Group();
    frame.position.set(-0.08, 2.45, az);
    addBox(frame, [0.05, 1.34, 1.1], [0, 0, 0], materials.walnut);
    const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.22), artMats[idx]);
    canvasMesh.rotation.y = -Math.PI / 2;
    canvasMesh.position.x = -0.028;
    frame.add(canvasMesh);

    // Brass picture light bar above frame
    const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8), materials.brushedBrass);
    lampArm.rotation.z = Math.PI / 2;
    lampArm.position.set(-0.1, 0.78, 0);
    frame.add(lampArm);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 10), materials.brushedBrass);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(-0.22, 0.78, 0);
    frame.add(hood);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.015, 0.42), materials.coveGlow);
    glow.position.set(-0.22, 0.755, 0);
    frame.add(glow);

    wall.add(frame);
  });

  return wall;
}

function buildCofferedCeiling(materials) {
  const ceiling = new THREE.Group();
  ceiling.position.y = 4.68;

  // Main upper acoustic limewash slab
  addBox(ceiling, [17.8, 0.16, 13.4], [0, 0.18, -0.6], materials.plaster, { castShadow: false });

  // Structural walnut beams X and Z forming 3x3 architectural coffers
  [-8.5, -2.9, 2.8, 8.5].forEach((bx) => {
    addBox(ceiling, [0.28, 0.34, 12.8], [bx, -0.02, -0.6], materials.walnut, { castShadow: false });
  });
  [-6.8, -2.7, 1.5, 5.7].forEach((bz) => {
    addBox(ceiling, [17.2, 0.34, 0.28], [0, -0.02, bz], materials.walnut, { castShadow: false });
  });

  // Subtle perimeter LED cove light strips along inner ceiling rebates
  addBox(ceiling, [16.8, 0.03, 0.04], [0, -0.1, -6.58], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [16.8, 0.03, 0.04], [0, -0.1, 5.48], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [0.04, 0.03, 12.0], [-8.32, -0.1, -0.6], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [0.04, 0.03, 12.0], [8.32, -0.1, -0.6], materials.coveGlow, { castShadow: false });

  return ceiling;
}

function buildGlazedFacade(materials) {
  const facade = new THREE.Group();
  facade.position.set(0, 0, -6.8);

  // Continuous header & side sills leaving central open archway x: -2.2..2.2
  addBox(facade, [17.4, 0.24, 0.22], [0, 4.56, 0], materials.bronzeMullion);
  addBox(facade, [6.4, 0.24, 0.22], [-5.4, 0.12, 0], materials.bronzeMullion);
  addBox(facade, [6.4, 0.24, 0.22], [5.4, 0.12, 0], materials.bronzeMullion);

  // Vertical bronze mullions
  [-8.55, -6.4, -4.3, -2.2, 2.2, 4.3, 6.4, 8.55].forEach((mx) => {
    addBox(facade, [0.08, 4.5, 0.14], [mx, 2.25, 0], materials.bronzeMullion);
  });
  // Horizontal transom at y = 3.25m
  addBox(facade, [17.2, 0.07, 0.12], [0, 3.25, 0], materials.bronzeMullion);

  // Subtle architectural glass sheets on closed wings (leaving central passage completely open)
  const leftGlass = new THREE.Mesh(new THREE.PlaneGeometry(6.35, 4.25), materials.clearGlass);
  leftGlass.position.set(-5.38, 2.35, 0);
  facade.add(leftGlass);

  const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(6.35, 4.25), materials.clearGlass);
  rightGlass.position.set(5.38, 2.35, 0);
  facade.add(rightGlass);

  const transomGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.36, 1.18), materials.clearGlass);
  transomGlass.position.set(0, 3.9, 0);
  facade.add(transomGlass);

  return facade;
}

function buildSouthEntranceWall(materials) {
  const south = new THREE.Group();
  south.position.set(0, 0, 5.75);

  addBox(south, [6.8, 4.7, 0.26], [-5.3, 2.35, 0], materials.plaster);
  addBox(south, [6.8, 4.7, 0.26], [5.3, 2.35, 0], materials.plaster);
  addBox(south, [3.8, 1.35, 0.26], [0, 4.02, 0], materials.plaster);

  // Glazed double entry doors
  [-1.85, 0, 1.85].forEach((mx) => {
    addBox(south, [0.1, 3.35, 0.2], [mx, 1.68, 0], materials.walnut);
  });
  addBox(south, [3.8, 0.1, 0.2], [0, 3.35, 0], materials.walnut);
  const entryGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 3.2), materials.clearGlass);
  entryGlass.position.set(0, 1.68, 0);
  south.add(entryGlass);

  // Brushed brass pull handles
  [-0.18, 0.18].forEach((hx) => {
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 10), materials.brushedBrass);
    pull.position.set(hx, 1.15, -0.14);
    south.add(pull);
  });

  return south;
}

function buildTerraceAndPool(materials) {
  const outdoor = new THREE.Group();

  // Warm outdoor travertine/stone patio slab wrapping courtyard
  addBox(outdoor, [20.5, 0.24, 8.4], [0, -0.14, -10.9], materials.deckFloor, { castShadow: false });

  // Sunken reflecting pool basin (west terrace: x = -7.8..2.0, z = -13.9..-7.6)
  const poolBasin = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.42, 6.2), materials.poolBasin);
  poolBasin.position.set(-2.9, -0.22, -10.75);
  poolBasin.receiveShadow = true;
  outdoor.add(poolBasin);

  // Glowing submerged water perimeter LED cove
  addBox(outdoor, [9.5, 0.03, 0.03], [-2.9, -0.05, -7.68], materials.coveGlow, { castShadow: false });
  addBox(outdoor, [9.5, 0.03, 0.03], [-2.9, -0.05, -13.82], materials.coveGlow, { castShadow: false });

  // Animated water plane
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 6.1, 24, 16), materials.waterSurface);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(-2.9, -0.02, -10.75);
  waterMesh.receiveShadow = true;
  outdoor.add(waterMesh);

  // Floating travertine terrace island + walkway bridge holding terrace-1 (x = -4.8, z = -10.8)
  addBox(outdoor, [3.7, 0.28, 3.6], [-4.8, -0.08, -10.8], materials.stoneFloor);
  addBox(outdoor, [1.5, 0.26, 1.7], [-3.2, -0.08, -8.35], materials.stoneFloor);

  // East Sunset Pergola Deck (x = 2.6..8.6, z = -13.6..-7.4)
  addBox(outdoor, [6.4, 0.14, 6.8], [5.4, -0.05, -10.6], materials.walnut, { castShadow: false });

  // Pergola Timber Columns & Overhead Louvers
  const cols = [[2.5, -7.3], [8.3, -7.3], [2.5, -13.7], [8.3, -13.7]];
  cols.forEach(([cx, cz]) => {
    addBox(outdoor, [0.16, 3.35, 0.16], [cx, 1.65, cz], materials.darkWalnut);
  });
  addBox(outdoor, [6.2, 0.18, 0.18], [5.4, 3.32, -7.3], materials.darkWalnut);
  addBox(outdoor, [6.2, 0.18, 0.18], [5.4, 3.32, -13.7], materials.darkWalnut);
  for (let bz = -13.3; bz <= -7.6; bz += 0.56) {
    addBox(outdoor, [6.1, 0.12, 0.06], [5.4, 3.44, bz], materials.walnut);
  }

  // Drooping Edison String Festoon Lights across Terrace & Pergola
  const stringStarts = [
    [new THREE.Vector3(-6.4, 3.25, -7.2), new THREE.Vector3(-4.8, 3.05, -12.6)],
    [new THREE.Vector3(-4.8, 3.05, -12.6), new THREE.Vector3(-1.2, 3.25, -7.2)],
    [new THREE.Vector3(2.6, 3.25, -7.4), new THREE.Vector3(8.2, 3.25, -13.5)],
    [new THREE.Vector3(8.2, 3.25, -7.4), new THREE.Vector3(2.6, 3.25, -13.5)],
  ];
  const bulbGeo = new THREE.SphereGeometry(0.036, 8, 8);
  const wireMat = materials.bronzeMullion;
  stringStarts.forEach(([p0, p1]) => {
    const mid = p0.clone().lerp(p1, 0.5);
    mid.y -= 0.42;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.006, 4, false), wireMat);
    outdoor.add(tube);
    for (let t = 0.12; t <= 0.88; t += 0.19) {
      const pt = curve.getPoint(t);
      const bulb = new THREE.Mesh(bulbGeo, materials.bulbFilament);
      bulb.position.copy(pt).add(new THREE.Vector3(0, -0.045, 0));
      outdoor.add(bulb);
    }
  });

  // Architectural matte site plinth around building footprint so Floor Plan cutaway frames cleanly
  const sitePlinth = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 60),
    new THREE.MeshStandardMaterial({ color: '#1b1512', roughness: 0.94, metalness: 0.02 }),
  );
  sitePlinth.rotation.x = -Math.PI / 2;
  sitePlinth.position.set(0, -0.32, 16.0);
  sitePlinth.receiveShadow = true;
  outdoor.add(sitePlinth);

  // Coastal stone boardwalk & wide sunlit ocean water plane extending cleanly to the horizon
  const horizonDeck = new THREE.Mesh(new THREE.BoxGeometry(26, 0.28, 3.0), materials.deckFloor);
  horizonDeck.position.set(0, -0.18, -15.0);
  horizonDeck.receiveShadow = true;
  outdoor.add(horizonDeck);

  const distantWater = new THREE.Mesh(new THREE.PlaneGeometry(240, 140), materials.waterSurface);
  distantWater.rotation.x = -Math.PI / 2;
  distantWater.position.set(0, -0.24, -82);
  outdoor.add(distantWater);

  return { outdoor, waterMesh };
}

export function buildCafeArchitecture(materials) {
  const group = new THREE.Group();
  const swayNodes = [];

  // Main Interior Stone Floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.16, 13.0), materials.stoneFloor);
  floor.position.set(0, -0.08, -0.6);
  floor.receiveShadow = true;
  group.add(floor);

  const cofferedCeiling = buildCofferedCeiling(materials);
  group.add(cofferedCeiling);
  group.add(buildArchedBarWall(materials));
  group.add(buildBanquetteGalleryWall(materials));
  group.add(buildEspressoBar(materials));
  group.add(buildGlazedFacade(materials));
  group.add(buildSouthEntranceWall(materials));

  const { outdoor, waterMesh } = buildTerraceAndPool(materials);
  group.add(outdoor);

  // Carved Jali Timber Privacy Screens flanking dining table 4
  const jaliWest = buildJaliScreen(materials);
  jaliWest.position.set(-2.25, 0, -0.35);
  jaliWest.rotation.y = Math.PI / 2;
  group.add(jaliWest);

  const jaliEast = buildJaliScreen(materials);
  jaliEast.position.set(3.25, 0, -0.95);
  jaliEast.rotation.y = Math.PI / 2;
  group.add(jaliEast);

  // Botanical Terracotta Planters inside & outside
  const plants = [
    [-7.6, 4.6, 'olive', 1.05],
    [7.4, 4.6, 'olive', 1.1],
    [-2.55, -6.15, 'palm', 0.95],
    [2.55, -6.15, 'palm', 0.95],
    [-7.6, -8.3, 'palm', 1.2],
    [-7.6, -13.2, 'palm', 1.25],
    [8.2, -7.8, 'olive', 1.15],
    [2.6, -13.7, 'palm', 1.15],
  ];
  plants.forEach(([px, pz, type, sc]) => {
    const { group: plantGroup, swayNodes: nodes } = buildPlanterTree(materials, type, sc);
    plantGroup.position.set(px, 0, pz);
    swayNodes.push(...nodes);
    group.add(plantGroup);
  });

  // Structural AABB Colliders for First-Person Walking
  const colliders = [
    // Perimeter walls
    { minX: -9.2, maxX: -8.1, minZ: -7.2, maxZ: 6.2 },
    { minX: 8.1, maxX: 9.2, minZ: -7.2, maxZ: 6.2 },
    { minX: -9.2, maxX: 9.2, minZ: 5.25, maxZ: 6.2 },
    // Front glazed wings (center x: -2.05..2.05 left open!)
    { minX: -9.0, maxX: -2.08, minZ: -7.08, maxZ: -6.52 },
    { minX: 2.08, maxX: 9.0, minZ: -7.08, maxZ: -6.52 },
    // Espresso bar counter & back counter
    { minX: -6.35, maxX: -4.92, minZ: -4.1, maxZ: 2.45 },
    { minX: -8.3, maxX: -7.35, minZ: -4.3, maxZ: 2.7 },
    // Banquette East booth
    { minX: 7.25, maxX: 8.35, minZ: -1.9, maxZ: 2.7 },
    // Jali timber screens
    { minX: -2.42, maxX: -2.08, minZ: -1.25, maxZ: 0.55 },
    { minX: 3.08, maxX: 3.42, minZ: -1.85, maxZ: -0.05 },
    // Outer terrace perimeter rails
    { minX: -9.6, maxX: -8.4, minZ: -14.5, maxZ: -6.8 },
    { minX: 8.4, maxX: 9.6, minZ: -14.5, maxZ: -6.8 },
    { minX: -9.6, maxX: 9.6, minZ: -14.4, maxZ: -13.65 },
    // Pool water hazards around the floating terrace pontoon (x: -4.8..-3.0 walkway kept open)
    { minX: -7.9, maxX: -6.7, minZ: -13.7, maxZ: -7.6 },
    { minX: -3.05, maxX: 2.1, minZ: -13.7, maxZ: -7.6 },
  ];

  function update(elapsed) {
    if (materials.waterSurface?.bumpMap) {
      materials.waterSurface.bumpMap.offset.x = elapsed * 0.018;
      materials.waterSurface.bumpMap.offset.y = elapsed * 0.011;
    }
    swayNodes.forEach((node, idx) => {
      node.rotation.z = Math.sin(elapsed * 0.85 + idx * 1.3) * 0.028;
      node.rotation.x = Math.cos(elapsed * 0.72 + idx * 0.9) * 0.02;
    });
  }

  return { group, ceilingGroup: cofferedCeiling, colliders, waterMesh, update };
}
