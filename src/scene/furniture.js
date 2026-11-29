import * as THREE from 'three';

const STATUS_COLORS = {
  available: '#4eb883',
  selected: '#f2c166',
  held_by_you: '#f2c166',
  held: '#e29446',
  reserved: '#d4584e',
  too_small: '#87837c',
};

// Shared extruded rounded-bevel cushion geometry for luxury tactile upholstery
function createCushionGeometry(w, d, h = 0.075, r = 0.045) {
  const shape = new THREE.Shape();
  const hw = w / 2 - r;
  const hd = d / 2 - r;
  shape.moveTo(-hw, -hd - r);
  shape.lineTo(hw, -hd - r);
  shape.quadraticCurveTo(hw + r, -hd - r, hw + r, -hd);
  shape.lineTo(hw + r, hd);
  shape.quadraticCurveTo(hw + r, hd + r, hw, hd + r);
  shape.lineTo(-hw, hd + r);
  shape.quadraticCurveTo(-hw - r, hd + r, -hw - r, hd);
  shape.lineTo(-hw - r, -hd);
  shape.quadraticCurveTo(-hw - r, -hd - r, -hw, -hd - r);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: h - 0.025,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.014,
  });
  geom.rotateX(-Math.PI / 2);
  geom.center();
  return geom;
}

const SHARED = {
  cushion: createCushionGeometry(0.46, 0.45, 0.072, 0.055),
  plate: new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.085, 0.003),
    new THREE.Vector2(0.118, 0.015),
    new THREE.Vector2(0.122, 0.018),
    new THREE.Vector2(0.115, 0.019),
    new THREE.Vector2(0.082, 0.007),
    new THREE.Vector2(0.001, 0.007),
  ], 20),
  glass: new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.001),
    new THREE.Vector2(0.025, 0.002),
    new THREE.Vector2(0.028, 0.045),
    new THREE.Vector2(0.032, 0.095),
    new THREE.Vector2(0.03, 0.095),
    new THREE.Vector2(0.024, 0.012),
    new THREE.Vector2(0.001, 0.012),
  ], 14),
  cup: new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.002),
    new THREE.Vector2(0.022, 0.004),
    new THREE.Vector2(0.034, 0.056),
    new THREE.Vector2(0.031, 0.056),
    new THREE.Vector2(0.02, 0.01),
    new THREE.Vector2(0.001, 0.01),
  ], 14),
  vase: new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.024, 0),
    new THREE.Vector2(0.034, 0.045),
    new THREE.Vector2(0.016, 0.11),
    new THREE.Vector2(0.02, 0.125),
    new THREE.Vector2(0.013, 0.125),
    new THREE.Vector2(0.001, 0.03),
  ], 14),
};

function createPinTexture(label, seatsText, statusColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const r = 24;
  ctx.fillStyle = 'rgba(22, 16, 13, 0.92)';
  ctx.strokeStyle = statusColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(r + 6, 8);
  ctx.lineTo(canvas.width - r - 6, 8);
  ctx.quadraticCurveTo(canvas.width - 6, 8, canvas.width - 6, 8 + r);
  ctx.lineTo(canvas.width - 6, canvas.height - 8 - r);
  ctx.quadraticCurveTo(canvas.width - 6, canvas.height - 8, canvas.width - r - 6, canvas.height - 8);
  ctx.lineTo(r + 6, canvas.height - 8);
  ctx.quadraticCurveTo(6, canvas.height - 8, 6, canvas.height - 8 - r);
  ctx.lineTo(6, 8 + r);
  ctx.quadraticCurveTo(6, 8, r + 6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.arc(38, 44, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f6efe4';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 22), 64, 44);

  ctx.fillStyle = '#c8baa6';
  ctx.font = '500 20px "IBM Plex Mono", monospace';
  ctx.fillText(seatsText, 64, 78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildDiningChair(materials, variant = 'cane') {
  const chair = new THREE.Group();
  const frameMat = materials.walnut;
  const seatMat = variant === 'terracotta' ? materials.terracottaVelvet : materials.oliveVelvet;

  // Tapered legs with subtle brass ferrules
  const legGeo = new THREE.CylinderGeometry(0.019, 0.013, 0.43, 10);
  const ferruleGeo = new THREE.CylinderGeometry(0.014, 0.013, 0.045, 10);
  [[-0.195, 0.215, -0.195], [0.195, 0.215, -0.195], [-0.195, 0.215, 0.195], [0.195, 0.215, 0.195]].forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(x, y, z);
    leg.castShadow = true;
    chair.add(leg);
    const ferrule = new THREE.Mesh(ferruleGeo, materials.brushedBrass);
    ferrule.position.set(x, 0.022, z);
    chair.add(ferrule);
  });

  // Tapered walnut seat frame & beveled cushion pad
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.43), frameMat);
  rail.position.set(0, 0.42, 0);
  rail.castShadow = true;
  chair.add(rail);

  const pad = new THREE.Mesh(SHARED.cushion, seatMat);
  pad.position.set(0, 0.468, 0.01);
  pad.castShadow = true;
  pad.receiveShadow = true;
  chair.add(pad);

  // Sculpted back stiles + curved rattan backrest wrap
  const stilesGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.43, 10);
  [-0.21, 0.21].forEach((sx) => {
    const stile = new THREE.Mesh(stilesGeo, frameMat);
    stile.position.set(sx, 0.68, -0.2);
    stile.rotation.x = -0.1;
    stile.castShadow = true;
    chair.add(stile);
  });

  const caneBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.26, 14, 1, true, Math.PI * 0.72, Math.PI * 0.56),
    materials.caneBack,
  );
  caneBack.position.set(0, 0.72, 0.03);
  caneBack.rotation.x = -0.06;
  caneBack.castShadow = true;
  chair.add(caneBack);

  const topCrest = new THREE.Mesh(
    new THREE.TorusGeometry(0.25, 0.022, 8, 16, Math.PI * 0.62),
    frameMat,
  );
  topCrest.rotation.order = 'YXZ';
  topCrest.rotation.x = Math.PI / 2 - 0.08;
  topCrest.rotation.z = -Math.PI * 0.81;
  topCrest.position.set(0, 0.86, 0.02);
  topCrest.castShadow = true;
  chair.add(topCrest);

  [-0.22, 0.22].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.028, 0.36), frameMat);
    arm.position.set(ax, 0.64, -0.02);
    arm.castShadow = true;
    chair.add(arm);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.19, 8), frameMat);
    post.position.set(ax, 0.545, 0.14);
    chair.add(post);
  });

  return chair;
}

function buildBarstool(materials) {
  const stool = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.013, 0.01, 0.72, 10);
  [[-0.14, 0.36, -0.14], [0.14, 0.36, -0.14], [-0.14, 0.36, 0.14], [0.14, 0.36, 0.14]].forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, materials.brushedBrass);
    leg.position.set(x, y, z);
    leg.castShadow = true;
    stool.add(leg);
  });

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.011, 8, 22), materials.brushedBrass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.24;
  stool.add(ring);

  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.195, 0.082, 22), materials.oliveVelvet);
  seat.position.y = 0.75;
  seat.castShadow = true;
  stool.add(seat);

  const brassCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.198, 0.198, 0.018, 22), materials.brushedBrass);
  brassCollar.position.y = 0.705;
  stool.add(brassCollar);

  const back = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.16, 16, 1, false, Math.PI * 0.7, Math.PI * 0.6),
    materials.oliveVelvet,
  );
  back.position.set(0, 0.88, 0.02);
  back.castShadow = true;
  stool.add(back);

  return stool;
}

function buildTableLamp(materials) {
  const lamp = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.026, 16), materials.brushedBrass);
  base.position.y = 0.013;
  lamp.add(base);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.19, 10), materials.brushedBrass);
  stem.position.y = 0.11;
  lamp.add(stem);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.098, 0.115, 20, 1, false), materials.frostedShade);
  shade.position.y = 0.235;
  lamp.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), materials.bulbFilament);
  bulb.position.y = 0.205;
  lamp.add(bulb);
  return lamp;
}

function buildBudVase(materials) {
  const v = new THREE.Group();
  const body = new THREE.Mesh(SHARED.vase, materials.ceramicIvory);
  body.castShadow = true;
  v.add(body);
  // Delicate olive sprig inside vase
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.16, 5), materials.darkWalnut);
  stem.position.set(0, 0.14, 0);
  stem.rotation.z = 0.12;
  v.add(stem);
  [[-0.018, 0.18, 0.4], [0.016, 0.2, -0.45], [-0.01, 0.22, 0.2]].forEach(([lx, ly, rz]) => {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), materials.foliageOlive);
    leaf.scale.set(0.4, 1.3, 0.2);
    leaf.position.set(lx, ly, 0);
    leaf.rotation.z = rz;
    v.add(leaf);
  });
  return v;
}

function buildPlaceSetting(materials, includePlate = true) {
  const g = new THREE.Group();
  if (includePlate) {
    const plate = new THREE.Mesh(SHARED.plate, materials.ceramicIvory);
    plate.castShadow = true;
    plate.receiveShadow = true;
    g.add(plate);

    // Rolled linen fold inside stoneware plate
    const napkin = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.135, 10), materials.linenOat);
    napkin.rotation.x = Math.PI / 2;
    napkin.scale.set(1.25, 1, 0.55);
    napkin.position.set(0, 0.018, 0.005);
    g.add(napkin);

    // Subtle brass flatware flanking plate
    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.004, 0.16), materials.brushedBrass);
    knife.position.set(-0.145, 0.004, 0);
    g.add(knife);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.004, 0.15), materials.brushedBrass);
    fork.position.set(0.145, 0.004, 0);
    g.add(fork);
  }
  // Saucer + ceramic espresso cup
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.008, 14), materials.ceramicIvory);
  saucer.position.set(0.125, 0.004, -0.075);
  g.add(saucer);
  const cup = new THREE.Mesh(SHARED.cup, materials.ceramicIvory);
  cup.position.set(0.125, 0.008, -0.075);
  cup.castShadow = true;
  g.add(cup);

  const tumbler = new THREE.Mesh(SHARED.glass, materials.tableGlass || materials.clearGlass);
  tumbler.position.set(0.155, 0.002, 0.065);
  g.add(tumbler);
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.023, 0.021, 0.042, 12),
    materials.amberGlass,
  );
  liquid.position.set(0.155, 0.032, 0.065);
  g.add(liquid);
  return g;
}

function buildWovenPendant(materials, pos, heightY = 2.68) {
  const p = new THREE.Group();
  p.position.set(pos[0], heightY, pos[2]);
  const cordLen = 4.68 - heightY;
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 14), materials.bronzeMullion);
  canopy.position.y = cordLen - 0.02;
  p.add(canopy);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, cordLen, 6), materials.bronzeMullion);
  cord.position.y = cordLen / 2;
  p.add(cord);

  const shadeGeo = new THREE.CylinderGeometry(0.12, 0.34, 0.34, 24, 1, true);
  const shade = new THREE.Mesh(shadeGeo, materials.caneShade);
  shade.position.y = 0.02;
  shade.castShadow = true;
  p.add(shade);

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 18), materials.brushedBrass);
  topCap.position.y = 0.19;
  p.add(topCap);

  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), materials.bulbFilament);
  bulb.position.y = -0.04;
  p.add(bulb);
  return p;
}

function createTableUnit(tableData, materials) {
  const x = Number(tableData.sceneX ?? 0);
  const z = Number(tableData.sceneZ ?? 0);
  const type = tableData.tableType || 'square4';

  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Soft baked floor contact shadow grounding pedestal & chairs
  const shadowSize = type === 'deck6' ? 2.5 : type === 'bar2' ? 1.5 : 2.15;
  const contactAO = new THREE.Mesh(new THREE.PlaneGeometry(shadowSize, shadowSize), materials.contactShadow);
  contactAO.rotation.x = -Math.PI / 2;
  contactAO.position.y = 0.004;
  group.add(contactAO);

  // Status Halo Ring
  const haloMat = new THREE.MeshBasicMaterial({
    color: STATUS_COLORS.available,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const radius = type === 'deck6' ? 1.25 : type === 'bar2' ? 0.92 : 1.02;
  const haloRing = new THREE.Mesh(new THREE.RingGeometry(radius - 0.055, radius, 40), haloMat);
  haloRing.rotation.x = -Math.PI / 2;
  haloRing.position.y = 0.012;
  group.add(haloRing);

  const fillDiscMat = new THREE.MeshBasicMaterial({
    color: STATUS_COLORS.available,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillDisc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.055, 36), fillDiscMat);
  fillDisc.rotation.x = -Math.PI / 2;
  fillDisc.position.y = 0.008;
  group.add(fillDisc);

  const pinMat = new THREE.SpriteMaterial({
    map: createPinTexture(tableData.label, `${tableData.seats} seats`, STATUS_COLORS.available),
    transparent: true,
    opacity: 0,
    depthTest: false,
  });
  const pinSprite = new THREE.Sprite(pinMat);
  pinSprite.position.set(0, 1.45, 0);
  pinSprite.scale.set(1.85, 0.58, 1);
  pinSprite.userData = { kind: 'table', tableId: tableData.id };
  group.add(pinSprite);

  const chairs = [];
  let collider = { minX: x - 0.65, maxX: x + 0.65, minZ: z - 0.65, maxZ: z + 0.65 };
  let topHitMesh = null;

  const pushSeat = (chairMesh, localPos, yawFacingTable, seatIndex, heightOverride = null) => {
    chairMesh.position.set(localPos[0], 0, localPos[2]);
    chairMesh.rotation.y = yawFacingTable;
    group.add(chairMesh);

    const worldPos = new THREE.Vector3(x + localPos[0], 0, z + localPos[2]);
    const eyeY = heightOverride ?? 1.18;
    const eyePos = new THREE.Vector3(
      worldPos.x - Math.sin(yawFacingTable) * 0.04,
      eyeY,
      worldPos.z - Math.cos(yawFacingTable) * 0.04,
    );
    const lookTarget = type === 'bar2'
      ? new THREE.Vector3(-8.2, 1.45, worldPos.z)
      : new THREE.Vector3(x, 0.92, z);

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.95, 10),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.set(localPos[0], 0.55, localPos[2]);
    const seatMeta = {
      kind: 'seat',
      id: `${tableData.id}-s${seatIndex}`,
      tableId: tableData.id,
      seatIndex,
      seatLabel: `Seat ${seatIndex}`,
      seatWorldPos: worldPos,
      eyePos,
      lookAtPos: lookTarget,
      chairGroup: chairMesh,
    };
    hitMesh.userData = seatMeta;
    group.add(hitMesh);
    chairs.push({ meta: seatMeta, hitMesh });
  };

  if (type === 'bar2') {
    [-0.55, 0.55].forEach((zOff, idx) => {
      pushSeat(buildBarstool(materials), [0, 0, zOff], -Math.PI / 2, idx + 1, 1.38);
      const barSetting = buildPlaceSetting(materials, false);
      barSetting.position.set(-1.12, 1.08, zOff);
      group.add(barSetting);
    });
    [1.8, 2.9].forEach((zExtra) => {
      const extraStool = buildBarstool(materials);
      extraStool.position.set(0, 0, zExtra);
      extraStool.rotation.y = -Math.PI / 2;
      group.add(extraStool);
    });
    collider = { minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.9, maxZ: z + 0.9 };
  } else if (type === 'round2') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.72, 20), materials.flutedWalnut);
    plinth.position.y = 0.36;
    plinth.castShadow = true;
    group.add(plinth);
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.03, 20), materials.brushedBrass);
    baseRing.position.y = 0.015;
    group.add(baseRing);

    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.54, 0.048, 28), materials.marbleTop);
    top.position.y = 0.74;
    top.castShadow = true;
    top.receiveShadow = true;
    top.userData = { kind: 'table', tableId: tableData.id };
    group.add(top);
    topHitMesh = top;

    const lamp = buildTableLamp(materials);
    lamp.position.set(-0.06, 0.765, 0.04);
    group.add(lamp);
    const bud = buildBudVase(materials);
    bud.position.set(0.11, 0.765, -0.06);
    group.add(bud);

    [[-0.78, 0, Math.PI / 2], [0.78, 0, -Math.PI / 2]].forEach(([cx, cz, yaw], idx) => {
      pushSeat(buildDiningChair(materials, 'cane'), [cx, 0, cz], yaw, idx + 1);
      const ps = buildPlaceSetting(materials, true);
      ps.position.set(cx * 0.42, 0.765, cz);
      ps.rotation.y = yaw;
      group.add(ps);
    });
    collider = { minX: x - 0.65, maxX: x + 0.65, minZ: z - 0.65, maxZ: z + 0.65 };
  } else if (type === 'lounge4') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.56, 22), materials.flutedWalnut);
    base.position.y = 0.28;
    base.castShadow = true;
    group.add(base);
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.42, 0.03, 22), materials.brushedBrass);
    baseRing.position.y = 0.015;
    group.add(baseRing);

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 1.56), materials.marbleTop);
    top.position.y = 0.58;
    top.castShadow = true;
    top.receiveShadow = true;
    top.userData = { kind: 'table', tableId: tableData.id };
    group.add(top);
    topHitMesh = top;

    const lamp = buildTableLamp(materials);
    lamp.position.set(-0.06, 0.605, 0.14);
    group.add(lamp);
    const bud = buildBudVase(materials);
    bud.position.set(0.12, 0.605, -0.18);
    group.add(bud);

    pushSeat(buildDiningChair(materials, 'terracotta'), [-0.88, 0, -0.38], Math.PI / 2, 1, 1.12);
    pushSeat(buildDiningChair(materials, 'terracotta'), [-0.88, 0, 0.38], Math.PI / 2, 2, 1.12);
    pushSeat(new THREE.Group(), [0.95, 0, -0.38], -Math.PI / 2, 3, 1.12);
    pushSeat(new THREE.Group(), [0.95, 0, 0.38], -Math.PI / 2, 4, 1.12);
    collider = { minX: x - 0.75, maxX: x + 0.75, minZ: z - 0.9, maxZ: z + 0.9 };
  } else if (type === 'deck6') {
    const legs = [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]];
    legs.forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.73, 10), materials.darkWalnut);
      leg.position.set(lx, 0.365, lz);
      leg.castShadow = true;
      group.add(leg);
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.055, 1.05), materials.walnut);
    top.position.y = 0.745;
    top.castShadow = true;
    top.receiveShadow = true;
    top.userData = { kind: 'table', tableId: tableData.id };
    group.add(top);
    topHitMesh = top;

    [-0.55, 0.55].forEach((lx) => {
      const l = buildTableLamp(materials);
      l.position.set(lx, 0.775, 0);
      group.add(l);
    });
    const centerBud = buildBudVase(materials);
    centerBud.position.set(0, 0.775, 0);
    group.add(centerBud);

    const placements = [
      [-0.65, -0.8, 0],
      [0, -0.8, 0],
      [0.65, -0.8, 0],
      [0.65, 0.8, Math.PI],
      [0, 0.8, Math.PI],
      [-0.65, 0.8, Math.PI],
    ];
    placements.forEach(([cx, cz, yaw], idx) => {
      pushSeat(buildDiningChair(materials, 'cane'), [cx, 0, cz], yaw, idx + 1);
      const ps = buildPlaceSetting(materials, true);
      ps.position.set(cx, 0.775, cz > 0 ? 0.28 : -0.28);
      ps.rotation.y = yaw;
      group.add(ps);
    });
    collider = { minX: x - 1.25, maxX: x + 1.25, minZ: z - 0.75, maxZ: z + 0.75 };
  } else {
    const isTerrace = type === 'terrace4';
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.72, 20), isTerrace ? materials.darkWalnut : materials.flutedWalnut);
    plinth.position.y = 0.36;
    plinth.castShadow = true;
    group.add(plinth);
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.33, 0.03, 20), materials.brushedBrass);
    baseRing.position.y = 0.015;
    group.add(baseRing);

    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.052, 1.18),
      isTerrace ? materials.walnut : materials.marbleTop,
    );
    top.position.y = 0.745;
    top.castShadow = true;
    top.receiveShadow = true;
    top.userData = { kind: 'table', tableId: tableData.id };
    group.add(top);
    topHitMesh = top;

    const lamp = buildTableLamp(materials);
    lamp.position.set(-0.07, 0.772, 0.05);
    group.add(lamp);
    const bud = buildBudVase(materials);
    bud.position.set(0.12, 0.772, -0.09);
    group.add(bud);

    const seatsPos = [
      [0, -0.84, 0],
      [0.84, 0, -Math.PI / 2],
      [0, 0.84, Math.PI],
      [-0.84, 0, Math.PI / 2],
    ];
    seatsPos.slice(0, Math.max(2, Number(tableData.seats || 4))).forEach(([cx, cz, yaw], idx) => {
      pushSeat(buildDiningChair(materials, isTerrace ? 'terracotta' : 'cane'), [cx, 0, cz], yaw, idx + 1);
      const ps = buildPlaceSetting(materials, true);
      ps.position.set(cx * 0.42, 0.772, cz * 0.42);
      ps.rotation.y = yaw;
      group.add(ps);
    });
    collider = { minX: x - 0.74, maxX: x + 0.74, minZ: z - 0.74, maxZ: z + 0.74 };
  }

  return {
    tableData,
    group,
    haloMat,
    fillDiscMat,
    pinSprite,
    pinMat,
    topHitMesh,
    chairs,
    collider,
  };
}

export function buildFurnitureLayer(materials, initialTables = []) {
  const group = new THREE.Group();

  const pendantPositions = [
    [-3.2, -4.4],
    [2.0, -4.4],
    [-0.6, -0.4],
    [-0.6, -4.2],
    [5.6, -3.2],
    [5.6, 0.5],
  ];
  pendantPositions.forEach(([px, pz]) => {
    group.add(buildWovenPendant(materials, [px, 0, pz], 2.75));
  });

  const tableUnits = new Map();
  let seatTargets = [];
  let raycastTargets = [];
  let colliders = [];

  function rebuildIndexes() {
    seatTargets = [];
    raycastTargets = [];
    colliders = [];
    const zoneOrder = { 'Dining room': 1, 'Bar': 2, 'Lounge': 3, 'Poolside terrace': 4, 'Sunset deck': 5 };
    const sortedUnits = [...tableUnits.values()].sort((a, b) => {
      const za = zoneOrder[a.tableData.zone] || 9;
      const zb = zoneOrder[b.tableData.zone] || 9;
      if (za !== zb) return za - zb;
      return String(a.tableData.label).localeCompare(String(b.tableData.label));
    });
    for (const unit of sortedUnits) {
      colliders.push(unit.collider);
      raycastTargets.push(unit.pinSprite);
      if (unit.topHitMesh) raycastTargets.push(unit.topHitMesh);
      for (const ch of unit.chairs) {
        seatTargets.push({ ...ch.meta, table: unit.tableData });
        raycastTargets.push(ch.hitMesh);
      }
    }
  }

  function syncTables(tables = []) {
    const incomingIds = new Set(tables.map((t) => t.id));
    for (const [id, existing] of tableUnits.entries()) {
      if (!incomingIds.has(id)) {
        group.remove(existing.group);
        existing.pinMat.map?.dispose?.();
        existing.pinMat.dispose();
        existing.haloMat.dispose();
        existing.fillDiscMat.dispose();
        tableUnits.delete(id);
      }
    }

    for (const table of tables) {
      const existing = tableUnits.get(table.id);
      const changedLayout = existing && (
        Number(existing.tableData.sceneX ?? 0) !== Number(table.sceneX ?? 0)
        || Number(existing.tableData.sceneZ ?? 0) !== Number(table.sceneZ ?? 0)
        || (existing.tableData.tableType || 'square4') !== (table.tableType || 'square4')
        || Number(existing.tableData.seats) !== Number(table.seats)
      );
      if (changedLayout) {
        group.remove(existing.group);
        existing.pinMat.map?.dispose?.();
        existing.pinMat.dispose();
        existing.haloMat.dispose();
        existing.fillDiscMat.dispose();
        tableUnits.delete(table.id);
      }
      if (!tableUnits.has(table.id)) {
        const unit = createTableUnit(table, materials);
        tableUnits.set(table.id, unit);
        group.add(unit.group);
      } else {
        tableUnits.get(table.id).tableData = table;
      }
    }
    rebuildIndexes();
  }

  function applyTableVisualState(tables = [], selectedTableId = null, floorPlanOpen = false, hoveredTableId = null) {
    for (const table of tables) {
      const unit = tableUnits.get(table.id);
      if (!unit) continue;
      const isSelected = table.id === selectedTableId;
      const isHovered = table.id === hoveredTableId;
      const effectiveStatus = isSelected ? 'selected' : (table.status || 'available');
      const hex = STATUS_COLORS[effectiveStatus] || STATUS_COLORS.available;

      unit.haloMat.color.set(hex);
      unit.fillDiscMat.color.set(hex);
      const showHalo = floorPlanOpen || isSelected || isHovered;
      unit.haloMat.opacity = floorPlanOpen ? (isSelected ? 0.95 : 0.72) : (showHalo ? 0.8 : 0);
      unit.fillDiscMat.opacity = floorPlanOpen ? (isSelected ? 0.26 : 0.12) : (isSelected ? 0.14 : isHovered ? 0.08 : 0);

      const pinSig = `${table.label}|${table.seats}|${hex}`;
      if (unit._pinSig !== pinSig) {
        unit._pinSig = pinSig;
        const oldMap = unit.pinMat.map;
        unit.pinMat.map = createPinTexture(table.label, `${table.seats} seats`, hex);
        unit.pinMat.needsUpdate = true;
        oldMap?.dispose?.();
      }
      unit.pinMat.opacity = floorPlanOpen ? 0.96 : 0;
      unit.pinSprite.visible = floorPlanOpen;
    }
  }

  syncTables(initialTables);

  return {
    group,
    syncTables,
    applyTableVisualState,
    getSeatTargets: () => seatTargets,
    getRaycastTargets: () => raycastTargets,
    getColliders: () => colliders,
    getTableUnit: (id) => tableUnits.get(id),
  };
}
