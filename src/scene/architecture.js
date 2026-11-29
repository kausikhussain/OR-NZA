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

function addContactShadow(parent, radiusX, radiusZ, material, y = 0.004) {
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2), material);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = y;
  parent.add(disc);
  return disc;
}

function buildJaliScreen(materials) {
  const screen = new THREE.Group();
  const w = 1.68;
  const h = 3.05;
  const depth = 0.09;

  addBox(screen, [0.09, h, depth], [-w / 2, h / 2, 0], materials.walnut);
  addBox(screen, [0.09, h, depth], [w / 2, h / 2, 0], materials.walnut);
  addBox(screen, [w + 0.09, 0.1, depth], [0, h, 0], materials.walnut);
  addBox(screen, [w + 0.09, 0.14, depth + 0.03], [0, 0.07, 0], materials.darkWalnut);

  // Brass inlay base trim
  addBox(screen, [w + 0.02, 0.015, depth + 0.035], [0, 0.148, 0], materials.brushedBrass, { castShadow: false });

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

// High-craft botanical planter with InstancedMesh olive leaf sprigs or arched pinnate palm leaflets
function buildPlanterTree(materials, type = 'olive', scale = 1) {
  const group = new THREE.Group();
  addContactShadow(group, 0.45, 0.45, materials.contactShadow);

  const potProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.22, 0),
    new THREE.Vector2(0.32, 0.44),
    new THREE.Vector2(0.34, 0.49),
    new THREE.Vector2(0.29, 0.49),
    new THREE.Vector2(0.26, 0.43),
    new THREE.Vector2(0.01, 0.43),
  ];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 22), materials.terracottaPot);
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 16), materials.darkWalnut);
  soil.position.y = 0.44;
  group.add(soil);

  const swayNodes = [];
  if (type === 'palm') {
    const leafletGeo = new THREE.PlaneGeometry(0.045, 0.28);
    leafletGeo.rotateX(0.35);
    for (let stem = 0; stem < 3; stem += 1) {
      const a = stem * ((Math.PI * 2) / 3) + 0.35;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.052, 1.35 + stem * 0.24, 10), materials.walnut);
      trunk.position.set(Math.cos(a) * 0.07, 1.05, Math.sin(a) * 0.07);
      trunk.rotation.z = (stem - 1) * 0.08;
      trunk.castShadow = true;
      group.add(trunk);

      const crown = new THREE.Group();
      crown.position.set(trunk.position.x, 1.66 + stem * 0.18, trunk.position.z);

      const leafTransforms = [];
      const dummy = new THREE.Object3D();
      for (let f = 0; f < 7; f += 1) {
        const frondAngle = (f / 7) * Math.PI * 2 + stem * 0.3;
        const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.012, 0.92, 6), materials.foliageDeep);
        spine.rotation.order = 'YXZ';
        spine.rotation.y = frondAngle;
        spine.rotation.x = 1.02;
        spine.position.set(Math.sin(frondAngle) * 0.36, 0.02, Math.cos(frondAngle) * 0.36);
        crown.add(spine);

        // Dual pinnate leaflet blades along each frond spine
        for (let step = 1; step <= 6; step += 1) {
          const dist = 0.14 + step * 0.12;
          const droop = -0.02 - (step * step) * 0.006;
          [-1, 1].forEach((side) => {
            dummy.position.set(
              Math.sin(frondAngle) * dist + Math.cos(frondAngle) * side * 0.055,
              0.08 + droop,
              Math.cos(frondAngle) * dist - Math.sin(frondAngle) * side * 0.055,
            );
            dummy.rotation.order = 'YXZ';
            dummy.rotation.y = frondAngle + side * 0.72;
            dummy.rotation.x = 0.95 + step * 0.08;
            dummy.scale.set(1, 0.75 + (1 - Math.abs(step - 3.5) / 4) * 0.55, 1);
            dummy.updateMatrix();
            leafTransforms.push(dummy.matrix.clone());
          });
        }
      }
      const leaflets = new THREE.InstancedMesh(leafletGeo, materials.foliageDeep, leafTransforms.length);
      leafTransforms.forEach((m, idx) => leaflets.setMatrixAt(idx, m));
      leaflets.castShadow = true;
      crown.add(leaflets);

      swayNodes.push(crown);
      group.add(crown);
    }
  } else {
    // Sculpted gnarled olive trunk + bifurcated upper limbs + 160 instanced leaf blades
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.072, 1.15, 10), materials.darkWalnut);
    trunk.position.y = 0.98;
    trunk.rotation.z = 0.04;
    trunk.castShadow = true;
    group.add(trunk);

    const limbs = [
      [0.14, 1.52, 0.06, 0.4, -0.35],
      [-0.16, 1.5, -0.08, -0.38, 0.32],
      [0.04, 1.58, -0.14, 0.12, -0.45],
    ];
    limbs.forEach(([lx, ly, lz, rz, rx]) => {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.52, 8), materials.darkWalnut);
      limb.position.set(lx, ly, lz);
      limb.rotation.set(rx, 0, rz);
      limb.castShadow = true;
      group.add(limb);
    });

    const canopy = new THREE.Group();
    canopy.position.y = 1.78;
    const leafGeo = new THREE.PlaneGeometry(0.08, 0.19);
    const leafCount = 240;
    const inst = new THREE.InstancedMesh(leafGeo, materials.foliageOlive, leafCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < leafCount; i += 1) {
      const phi = (i * 2.39996) % (Math.PI * 2);
      const u = ((i * 73) % 100) / 100;
      const rad = 0.18 + Math.sqrt(u) * 0.48;
      const elevation = (Math.sin(i * 1.7) * 0.3);
      dummy.position.set(Math.cos(phi) * rad, elevation, Math.sin(phi) * rad);
      dummy.rotation.set(
        (Math.sin(i * 3.1) - 0.3) * 1.1,
        phi + i * 0.4,
        Math.cos(i * 2.3) * 0.85,
      );
      dummy.scale.setScalar(0.9 + ((i * 17) % 10) * 0.045);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.castShadow = true;
    canopy.add(inst);
    swayNodes.push(canopy);
    group.add(canopy);
  }

  group.scale.setScalar(scale);
  return { group, swayNodes };
}

function buildEspressoBar(materials) {
  const bar = new THREE.Group();
  bar.position.set(-5.7, 0, -0.8);
  addContactShadow(bar, 1.35, 3.6, materials.contactShadow);

  // Curved fluted apron body (central box + bullnose ends + dark walnut toe kick + brass trim)
  addBox(bar, [0.92, 1.0, 5.4], [0, 0.5, 0], materials.flutedWalnut);
  addBox(bar, [0.84, 0.1, 5.34], [0.02, 0.05, 0], materials.darkWalnut);

  const endNorth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.0, 28), materials.flutedWalnut);
  endNorth.position.set(0, 0.5, -2.7);
  endNorth.castShadow = true;
  endNorth.receiveShadow = true;
  bar.add(endNorth);

  const endSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.0, 28), materials.flutedWalnut);
  endSouth.position.set(0, 0.5, 2.7);
  endSouth.castShadow = true;
  endSouth.receiveShadow = true;
  bar.add(endSouth);

  // Chamfered honed marble countertop overhanging towards guests (+X)
  addBox(bar, [1.22, 0.08, 5.52], [0.09, 1.04, 0], materials.marbleTop);
  const topNorth = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.61, 0.08, 28), materials.marbleTop);
  topNorth.position.set(0.09, 1.04, -2.76);
  topNorth.castShadow = true;
  topNorth.receiveShadow = true;
  bar.add(topNorth);

  const topSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.61, 0.61, 0.08, 28), materials.marbleTop);
  topSouth.position.set(0.09, 1.04, 2.76);
  topSouth.castShadow = true;
  topSouth.receiveShadow = true;
  bar.add(topSouth);

  // Under-lip warm brass strip & brass guest footrest rail along +X front
  addBox(bar, [0.04, 0.02, 5.4], [0.68, 0.99, 0], materials.brushedBrass, { castShadow: false });
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 5.7, 14), materials.brushedBrass);
  rail.rotation.x = Math.PI / 2;
  rail.position.set(0.7, 0.18, 0);
  bar.add(rail);
  for (let z = -2.4; z <= 2.4; z += 1.2) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), materials.brushedBrass);
    stand.rotation.z = Math.PI / 2;
    stand.position.set(0.58, 0.18, z);
    bar.add(stand);
  }

  // Commercial 2-Group Espresso Machine + Knock Box + Precision Scale
  const machine = new THREE.Group();
  machine.position.set(-0.08, 1.08, -0.75);
  addBox(machine, [0.46, 0.42, 0.88], [0, 0.21, 0], materials.espressoSteel);
  addBox(machine, [0.44, 0.05, 0.84], [0.02, 0.43, 0], materials.brushedBrass);
  addBox(machine, [0.22, 0.05, 0.84], [0.24, 0.03, 0], materials.bronzeMullion);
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
  for (let r = 0; r < 6; r += 1) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.075, 10), materials.ceramicIvory);
    stack.position.set(-0.04 + (r % 2) * 0.11, 0.48, -0.28 + Math.floor(r / 2) * 0.14);
    machine.add(stack);
  }
  bar.add(machine);

  // Precision Espresso Grinder
  const grinder = new THREE.Group();
  grinder.position.set(-0.05, 1.08, 0.18);
  addBox(grinder, [0.2, 0.34, 0.2], [0, 0.17, 0], materials.bronzeMullion);
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, 0.24, 16), materials.amberGlass);
  hopper.position.y = 0.45;
  grinder.add(hopper);
  bar.add(grinder);

  // Oak V60 Pour-over bridge
  const brewStand = new THREE.Group();
  brewStand.position.set(0.05, 1.08, 1.15);
  addBox(brewStand, [0.16, 0.03, 0.56], [0, 0.24, 0], materials.walnut);
  addBox(brewStand, [0.16, 0.24, 0.03], [0, 0.12, -0.26], materials.walnut);
  addBox(brewStand, [0.16, 0.24, 0.03], [0, 0.12, 0.26], materials.walnut);
  [-0.12, 0.12].forEach((zOff) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 14, 1, true), materials.ceramicIvory);
    cone.rotation.x = Math.PI;
    cone.position.set(0, 0.29, zOff);
    brewStand.add(cone);
    const server = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), materials.clearGlass);
    server.scale.set(1, 0.85, 1);
    server.position.set(0, 0.08, zOff);
    brewStand.add(server);
  });
  bar.add(brewStand);

  // Pastry Cloche & Brass Bar Lamp
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.028, 20), materials.walnut);
  tray.position.set(0.12, 1.095, -2.05);
  bar.add(tray);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2), materials.clearGlass);
  dome.position.set(0.12, 1.11, -2.05);
  bar.add(dome);

  // Back Bar Prep Counter + Tile Backsplash + Brass Faucet
  addBox(bar, [0.72, 0.92, 6.8], [-2.15, 0.46, 0], materials.darkWalnut);
  addBox(bar, [0.76, 0.05, 6.84], [-2.15, 0.945, 0], materials.marbleTop);
  addBox(bar, [0.06, 0.72, 6.8], [-2.52, 1.32, 0], materials.barBacksplash, { castShadow: false });
  const faucet = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 8, 16, Math.PI), materials.brushedBrass);
  faucet.position.set(-2.35, 1.12, 0.65);
  bar.add(faucet);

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
  for (let z = -2.1; z <= 2.1; z += 0.35) {
    const goblet = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 12, 1, true), materials.clearGlass);
    goblet.position.set(0.14, -0.1, z);
    rack.add(goblet);
  }
  bar.add(rack);

  return bar;
}

function buildArchedBarWall(materials) {
  const wall = new THREE.Group();
  wall.position.set(-8.65, 0, 0);
  addBox(wall, [0.22, 4.7, 13.0], [-0.28, 2.35, -0.6], materials.plaster, { castShadow: false });

  const nicheCenters = [-4.2, -1.9, 0.4, 2.7];
  [-5.75, -3.05, -0.75, 1.55, 4.15].forEach((pz, idx) => {
    const w = idx === 0 || idx === 4 ? 1.0 : 0.46;
    addBox(wall, [0.36, 4.7, w], [0.02, 2.35, pz], materials.plaster);
  });
  addBox(wall, [0.36, 1.25, 12.6], [0.02, 4.05, -0.6], materials.plaster);

  // Sculpted Apothecary Bottle & Pour-Over Decanter Lathe Profiles
  const bottleProfile = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.058, 0),
    new THREE.Vector2(0.06, 0.16),
    new THREE.Vector2(0.025, 0.21),
    new THREE.Vector2(0.024, 0.27),
    new THREE.Vector2(0.03, 0.28),
    new THREE.Vector2(0.001, 0.28),
  ];
  const decanterGeo = new THREE.LatheGeometry(bottleProfile, 14);
  const jarProfile = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.065, 0),
    new THREE.Vector2(0.068, 0.15),
    new THREE.Vector2(0.058, 0.19),
    new THREE.Vector2(0.001, 0.19),
  ];
  const jarGeo = new THREE.LatheGeometry(jarProfile, 14);

  nicheCenters.forEach((nz) => {
    const archHalo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.032, 8, 24, Math.PI), materials.nicheGlow);
    archHalo.rotation.y = Math.PI / 2;
    archHalo.position.set(-0.08, 2.65, nz);
    wall.add(archHalo);

    const archFrame = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.075, 8, 24, Math.PI), materials.walnut);
    archFrame.rotation.y = Math.PI / 2;
    archFrame.position.set(0.08, 2.65, nz);
    wall.add(archFrame);

    [1.35, 1.88, 2.42].forEach((sy, sIdx) => {
      addBox(wall, [0.24, 0.035, 1.48], [-0.06, sy, nz], materials.walnut);
      for (let b = -2; b <= 2; b += 1) {
        const useAmber = (b + sIdx) % 2 === 0;
        const vessel = new THREE.Mesh(
          useAmber ? decanterGeo : jarGeo,
          useAmber ? materials.amberGlass : materials.ceramicIvory,
        );
        vessel.position.set(-0.04, sy + 0.018, nz + b * 0.27);
        vessel.castShadow = true;
        wall.add(vessel);
      }
    });
  });

  return wall;
}

function buildBanquetteGalleryWall(materials) {
  const wall = new THREE.Group();
  wall.position.set(8.6, 0, 0);

  addBox(wall, [0.28, 4.7, 13.0], [0.1, 2.35, -0.6], materials.plaster);
  addBox(wall, [0.34, 1.38, 12.9], [0.06, 0.69, -0.6], materials.flutedWalnut);
  addBox(wall, [0.38, 0.055, 12.9], [0.05, 1.4, -0.6], materials.walnut);

  const booth = new THREE.Group();
  booth.position.set(-0.82, 0, 0.4);
  addContactShadow(booth, 0.65, 2.3, materials.contactShadow);
  addBox(booth, [0.82, 0.4, 4.4], [0.18, 0.2, 0], materials.darkWalnut);
  addBox(booth, [0.83, 0.025, 4.42], [0.17, 0.41, 0], materials.brushedBrass, { castShadow: false });
  addBox(booth, [0.76, 0.14, 4.3], [0.14, 0.49, 0], materials.oliveVelvet);
  addBox(booth, [0.22, 0.62, 4.3], [0.44, 0.81, 0], materials.oliveVelvet);

  // Soft tailored cylindrical velvet bolsters resting neatly against backrest
  [-1.5, -0.45, 0.55, 1.6].forEach((pz, idx) => {
    const bolster = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.095, 0.28, 6, 12),
      idx % 2 === 0 ? materials.terracottaVelvet : materials.linenOat,
    );
    bolster.rotation.x = Math.PI / 2;
    bolster.position.set(0.24, 0.65, pz);
    bolster.castShadow = true;
    booth.add(bolster);
  });
  wall.add(booth);

  const artMats = [materials.galleryArt0, materials.galleryArt1, materials.galleryArt2];
  [-2.35, 0.4, 3.15].forEach((az, idx) => {
    const frame = new THREE.Group();
    frame.position.set(-0.08, 2.45, az);
    addBox(frame, [0.05, 1.34, 1.1], [0, 0, 0], materials.walnut);
    const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.22), artMats[idx]);
    canvasMesh.rotation.y = -Math.PI / 2;
    canvasMesh.position.x = -0.028;
    frame.add(canvasMesh);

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

  // Acoustic micro-slatted oak trays backing the ceiling coffers
  addBox(ceiling, [17.8, 0.16, 13.4], [0, 0.18, -0.6], materials.acousticCeiling, { castShadow: false });

  [-8.5, -2.9, 2.8, 8.5].forEach((bx) => {
    addBox(ceiling, [0.28, 0.34, 12.8], [bx, -0.02, -0.6], materials.walnut, { castShadow: false });
  });
  [-6.8, -2.7, 1.5, 5.7].forEach((bz) => {
    addBox(ceiling, [17.2, 0.34, 0.28], [0, -0.02, bz], materials.walnut, { castShadow: false });
  });

  // Recessed brass architectural trim downlights inside key bays
  const ringGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.03, 14);
  [[-5.6, -4.6], [0, -4.6], [5.6, -4.6], [-5.6, -0.6], [0, -0.6], [5.6, -0.6], [0, 3.6]].forEach(([dx, dz]) => {
    const trim = new THREE.Mesh(ringGeo, materials.brushedBrass);
    trim.position.set(dx, 0.09, dz);
    ceiling.add(trim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), materials.coveGlow);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(dx, 0.073, dz);
    ceiling.add(lens);
  });

  addBox(ceiling, [16.8, 0.03, 0.04], [0, -0.1, -6.58], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [16.8, 0.03, 0.04], [0, -0.1, 5.48], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [0.04, 0.03, 12.0], [-8.32, -0.1, -0.6], materials.coveGlow, { castShadow: false });
  addBox(ceiling, [0.04, 0.03, 12.0], [8.32, -0.1, -0.6], materials.coveGlow, { castShadow: false });

  return ceiling;
}

function buildGlazedFacade(materials) {
  const facade = new THREE.Group();
  facade.position.set(0, 0, -6.8);

  addBox(facade, [17.4, 0.24, 0.22], [0, 4.56, 0], materials.bronzeMullion);
  addBox(facade, [6.4, 0.24, 0.22], [-5.4, 0.12, 0], materials.bronzeMullion);
  addBox(facade, [6.4, 0.24, 0.22], [5.4, 0.12, 0], materials.bronzeMullion);

  [-8.55, -6.4, -4.3, -2.2, 2.2, 4.3, 6.4, 8.55].forEach((mx) => {
    addBox(facade, [0.08, 4.5, 0.14], [mx, 2.25, 0], materials.bronzeMullion);
  });
  addBox(facade, [17.2, 0.07, 0.12], [0, 3.25, 0], materials.bronzeMullion);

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

  // Fluted walnut dado flanking entry doorway so 180-degree views look luxurious
  addBox(south, [6.4, 1.38, 0.08], [-5.3, 0.69, -0.15], materials.flutedWalnut);
  addBox(south, [6.4, 1.38, 0.08], [5.3, 0.69, -0.15], materials.flutedWalnut);

  // Warm bronze architectural wall sconces flanking doorway
  [-3.2, 3.2].forEach((sx) => {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.03), materials.brushedBrass);
    plate.position.set(sx, 2.15, -0.15);
    south.add(plate);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.38, 12), materials.frostedShade);
    tube.position.set(sx, 2.25, -0.2);
    south.add(tube);
  });

  // Glazed double entry doors with horizontal bronze rails
  [-1.85, 0, 1.85].forEach((mx) => {
    addBox(south, [0.1, 3.35, 0.2], [mx, 1.68, 0], materials.walnut);
  });
  addBox(south, [3.8, 0.1, 0.2], [0, 3.35, 0], materials.walnut);
  addBox(south, [3.7, 0.04, 0.14], [0, 2.35, 0], materials.bronzeMullion);
  const entryGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 3.2), materials.clearGlass);
  entryGlass.position.set(0, 1.68, 0);
  south.add(entryGlass);

  [-0.18, 0.18].forEach((hx) => {
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 10), materials.brushedBrass);
    pull.position.set(hx, 1.15, -0.14);
    south.add(pull);
  });

  // Sculptural Host / Concierge Marble Podium inside right entry foyer
  const podium = new THREE.Group();
  podium.position.set(3.4, 0, -1.15);
  addBox(podium, [0.95, 1.02, 0.56], [0, 0.51, 0], materials.flutedWalnut);
  addBox(podium, [1.02, 0.06, 0.62], [0, 1.05, 0], materials.marbleTop);
  const ledger = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.24), materials.darkWalnut);
  ledger.position.set(-0.14, 1.095, 0);
  podium.add(ledger);
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 10), materials.brushedBrass);
  stand.position.set(0.28, 1.18, 0);
  podium.add(stand);
  const pShade = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.1, 14), materials.frostedShade);
  pShade.position.set(0.28, 1.32, 0);
  podium.add(pShade);
  south.add(podium);

  // Exterior Architectural Limestone Arrival Forecourt & Flanked Steps outside main glass doors
  addBox(south, [12.0, 0.18, 6.2], [0, -0.09, 3.2], materials.deckFloor, { castShadow: false });
  addBox(south, [5.6, 0.14, 1.8], [0, -0.02, 1.05], materials.stoneFloor, { castShadow: false });
  [-2.6, 2.6].forEach((px) => {
    addBox(south, [0.85, 0.42, 0.85], [px, 0.21, 1.55], materials.flutedWalnut, { castShadow: false });
    addBox(south, [0.92, 0.06, 0.92], [px, 0.44, 1.55], materials.plaster, { castShadow: false });
  });
  addBox(south, [11.8, 0.34, 0.34], [0, 0.12, 6.15], materials.plaster, { castShadow: false });

  return south;
}

function buildTerraceAndPool(materials) {
  const outdoor = new THREE.Group();

  addBox(outdoor, [20.5, 0.24, 8.4], [0, -0.14, -10.9], materials.deckFloor, { castShadow: false });

  // Sunken reflecting pool basin + architectural infinity stone weir coping
  const poolBasin = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.42, 6.2), materials.poolBasin);
  poolBasin.position.set(-2.9, -0.22, -10.75);
  poolBasin.receiveShadow = true;
  outdoor.add(poolBasin);

  addBox(outdoor, [9.5, 0.03, 0.03], [-2.9, -0.05, -7.68], materials.poolCoveGlow, { castShadow: false });
  addBox(outdoor, [9.5, 0.03, 0.03], [-2.9, -0.05, -13.82], materials.poolCoveGlow, { castShadow: false });

  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 6.1, 24, 16), materials.waterSurface);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(-2.9, -0.02, -10.75);
  waterMesh.receiveShadow = true;
  outdoor.add(waterMesh);

  addBox(outdoor, [3.7, 0.28, 3.6], [-4.8, -0.08, -10.8], materials.stoneFloor);
  addBox(outdoor, [1.5, 0.26, 1.7], [-3.2, -0.08, -8.35], materials.stoneFloor);

  // East Sunset Pergola Deck
  addBox(outdoor, [6.4, 0.14, 6.8], [5.4, -0.05, -10.6], materials.walnut, { castShadow: false });

  const cols = [[2.5, -7.3], [8.3, -7.3], [2.5, -13.7], [8.3, -13.7]];
  cols.forEach(([cx, cz]) => addBox(outdoor, [0.16, 3.35, 0.16], [cx, 1.65, cz], materials.darkWalnut));
  addBox(outdoor, [6.2, 0.18, 0.18], [5.4, 3.32, -7.3], materials.darkWalnut);
  addBox(outdoor, [6.2, 0.18, 0.18], [5.4, 3.32, -13.7], materials.darkWalnut);
  for (let bz = -13.3; bz <= -7.6; bz += 0.56) {
    addBox(outdoor, [6.1, 0.12, 0.06], [5.4, 3.44, bz], materials.walnut);
  }

  // Edison String Festoon Lights
  const stringStarts = [
    [new THREE.Vector3(-6.4, 3.25, -7.2), new THREE.Vector3(-4.8, 3.05, -12.6)],
    [new THREE.Vector3(-4.8, 3.05, -12.6), new THREE.Vector3(-1.2, 3.25, -7.2)],
    [new THREE.Vector3(2.6, 3.25, -7.4), new THREE.Vector3(8.2, 3.25, -13.5)],
    [new THREE.Vector3(8.2, 3.25, -7.4), new THREE.Vector3(2.6, 3.25, -13.5)],
  ];
  const bulbGeo = new THREE.SphereGeometry(0.036, 8, 8);
  stringStarts.forEach(([p0, p1]) => {
    const mid = p0.clone().lerp(p1, 0.5);
    mid.y -= 0.42;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    outdoor.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.006, 4, false), materials.bronzeMullion));
    for (let t = 0.12; t <= 0.88; t += 0.19) {
      const bulb = new THREE.Mesh(bulbGeo, materials.bulbFilament);
      bulb.position.copy(curve.getPoint(t)).add(new THREE.Vector3(0, -0.045, 0));
      outdoor.add(bulb);
    }
  });

  // Architectural Matte Gallery Plinth for Floor Plan Overlook
  const sitePlinth = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 60),
    new THREE.MeshStandardMaterial({ color: '#1b1512', roughness: 0.94, metalness: 0.02 }),
  );
  sitePlinth.rotation.x = -Math.PI / 2;
  sitePlinth.position.set(0, -0.32, 16.0);
  sitePlinth.receiveShadow = true;
  outdoor.add(sitePlinth);

  // Coastal Coping + Horizon Bay & Soft Distant Ridge Silhouette (breaks flat hard horizon seam!)
  const horizonDeck = new THREE.Mesh(new THREE.BoxGeometry(26, 0.28, 3.0), materials.deckFloor);
  horizonDeck.position.set(0, -0.18, -15.0);
  horizonDeck.receiveShadow = true;
  outdoor.add(horizonDeck);

  // Low stone infinity parapet edge along outer deck
  addBox(outdoor, [24.0, 0.36, 0.28], [0, 0.1, -16.4], materials.plaster);

  const distantWater = new THREE.Mesh(new THREE.PlaneGeometry(240, 140), materials.waterSurface);
  distantWater.rotation.x = -Math.PI / 2;
  distantWater.position.set(0, -0.24, -84);
  outdoor.add(distantWater);

  // Distant layered coastal headland ridges softening horizon line
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#39464d', roughness: 0.95, metalness: 0 });
  const ridge1 = new THREE.Mesh(new THREE.ConeGeometry(42, 7.5, 5), ridgeMat);
  ridge1.scale.set(2.4, 1, 0.45);
  ridge1.position.set(-48, 2.8, -118);
  outdoor.add(ridge1);

  const ridge2 = new THREE.Mesh(new THREE.ConeGeometry(34, 5.5, 5), ridgeMat);
  ridge2.scale.set(2.8, 1, 0.45);
  ridge2.position.set(42, 2.0, -124);
  outdoor.add(ridge2);

  return { outdoor, waterMesh };
}

export function buildCafeArchitecture(materials) {
  const group = new THREE.Group();
  const swayNodes = [];

  const floor = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.16, 13.0), materials.stoneFloor);
  floor.position.set(0, -0.08, -0.6);
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle Brushed Brass Floor Inlay Frame around Central Dining Carpet Zone
  const inlayH = new THREE.BoxGeometry(5.8, 0.008, 0.032);
  const inlayV = new THREE.BoxGeometry(0.032, 0.008, 6.2);
  [[-0.3, -5.6], [-0.3, 0.6]].forEach(([x, z]) => {
    const strip = new THREE.Mesh(inlayH, materials.brushedBrass);
    strip.position.set(x, 0.003, z);
    group.add(strip);
  });
  [[-3.2, -2.5], [2.6, -2.5]].forEach(([x, z]) => {
    const strip = new THREE.Mesh(inlayV, materials.brushedBrass);
    strip.position.set(x, 0.003, z);
    group.add(strip);
  });

  const cofferedCeiling = buildCofferedCeiling(materials);
  group.add(cofferedCeiling);
  group.add(buildArchedBarWall(materials));
  group.add(buildBanquetteGalleryWall(materials));
  group.add(buildEspressoBar(materials));
  group.add(buildGlazedFacade(materials));
  group.add(buildSouthEntranceWall(materials));

  const { outdoor, waterMesh } = buildTerraceAndPool(materials);
  group.add(outdoor);

  const jaliWest = buildJaliScreen(materials);
  jaliWest.position.set(-2.25, 0, -0.35);
  jaliWest.rotation.y = Math.PI / 2;
  group.add(jaliWest);

  const jaliEast = buildJaliScreen(materials);
  jaliEast.position.set(3.25, 0, -0.95);
  jaliEast.rotation.y = Math.PI / 2;
  group.add(jaliEast);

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

  const colliders = [
    { minX: -9.2, maxX: -8.1, minZ: -7.2, maxZ: 6.2 },
    { minX: 8.1, maxX: 9.2, minZ: -7.2, maxZ: 6.2 },
    { minX: -9.2, maxX: 9.2, minZ: 5.25, maxZ: 6.2 },
    { minX: -9.0, maxX: -2.08, minZ: -7.08, maxZ: -6.52 },
    { minX: 2.08, maxX: 9.0, minZ: -7.08, maxZ: -6.52 },
    { minX: -6.35, maxX: -4.92, minZ: -4.1, maxZ: 2.45 },
    { minX: -8.3, maxX: -7.35, minZ: -4.3, maxZ: 2.7 },
    { minX: 7.25, maxX: 8.35, minZ: -1.9, maxZ: 2.7 },
    { minX: -2.42, maxX: -2.08, minZ: -1.25, maxZ: 0.55 },
    { minX: 3.08, maxX: 3.42, minZ: -1.85, maxZ: -0.05 },
    { minX: 2.8, maxX: 4.0, minZ: 3.9, maxZ: 5.1 }, // Host podium
    { minX: -9.6, maxX: -8.4, minZ: -14.5, maxZ: -6.8 },
    { minX: 8.4, maxX: 9.6, minZ: -14.5, maxZ: -6.8 },
    { minX: -9.6, maxX: 9.6, minZ: -14.4, maxZ: -13.65 },
    { minX: -7.9, maxX: -6.7, minZ: -13.7, maxZ: -7.6 },
    { minX: -3.05, maxX: 2.1, minZ: -13.7, maxZ: -7.6 },
  ];

  function update(elapsed) {
    if (materials.waterSurface?.bumpMap) {
      materials.waterSurface.bumpMap.offset.x = elapsed * 0.018;
      materials.waterSurface.bumpMap.offset.y = elapsed * 0.011;
    }
    swayNodes.forEach((node, idx) => {
      node.rotation.z = Math.sin(elapsed * 0.85 + idx * 1.3) * 0.024;
      node.rotation.x = Math.cos(elapsed * 0.72 + idx * 0.9) * 0.018;
    });
  }

  return { group, ceilingGroup: cofferedCeiling, colliders, waterMesh, update };
}
