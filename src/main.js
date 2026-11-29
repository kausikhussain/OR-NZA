import './style.css';
import './platform.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { api } from './platform-api.js';

// Prevent GSAP lagSmoothing from stalling camera/lighting transitions on slower GPUs
gsap.ticker.lagSmoothing(0);
import { escapeHTML as escapeHtml, money as formatMoney } from './platform-helpers.js';
import { initCafePlatform } from './platform.js';
import { createMaterialLibrary } from './scene/textures.js';
import { createLightingRig } from './scene/lighting.js';
import { buildCafeArchitecture } from './scene/architecture.js';
import { buildFurnitureLayer } from './scene/furniture.js';
import { CafeAudio } from './scene/audio.js';

const PHOTO_VIEWS = [
  { id: 'entrance', label: 'Entrance Pavilion', pos: [0.0, 1.66, 4.65], target: [0.0, 1.32, -3.8] },
  { id: 'dining', label: 'Central Dining Room', pos: [-1.35, 1.62, 1.85], target: [-0.4, 1.15, -5.2] },
  { id: 'window', label: 'Window-Side Tables', pos: [0.15, 1.54, -2.1], target: [-2.6, 1.0, -5.8] },
  { id: 'jali', label: 'Carved Jali & Courtyard', pos: [-2.8, 1.56, 2.45], target: [0.4, 1.25, -5.5] },
  { id: 'bar', label: 'Espresso & Tasting Bar', pos: [-2.2, 1.62, 1.4], target: [-6.1, 1.45, -1.2] },
  { id: 'lounge', label: 'Curved Banquette Lounge', pos: [2.6, 1.6, 2.2], target: [6.8, 1.5, -0.3] },
  { id: 'foyer', label: 'Concierge & Entry Foyer', pos: [0.2, 1.62, 0.2], target: [2.6, 1.25, 4.8] },
  { id: 'terrace', label: 'Reflecting Pool Terrace', pos: [-1.1, 1.65, -7.2], target: [-4.6, 0.9, -11.4] },
  { id: 'deck', label: 'Sunset Pergola Deck', pos: [1.6, 1.68, -7.8], target: [5.4, 1.05, -10.8] },
  { id: 'overlook', label: 'Sanctuary Architectural Overlook', pos: [0.4, 14.5, 4.8], target: [0, 0, -4.4] },
];

const OCCASIONS = [
  'Coffee & Conversation',
  'Quiet Study',
  'Business Meeting',
  'Celebration',
  'Date Evening',
];

function computeDefaultSlot(hours) {
  const now = new Date();
  now.setHours(now.getHours() + 1, 0, 0, 0);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const opensAt = hours?.opensAt || '08:00';
  const closesAt = hours?.closesAt || '22:00';
  let hhmm = `${String(now.getHours()).padStart(2, '0')}:00`;
  if (hhmm < opensAt || hhmm >= closesAt) {
    hhmm = opensAt;
  }
  return { date: `${year}-${month}-${day}`, time: hhmm, guests: 2 };
}

function buildTimeSlots(opensAt = '08:00', closesAt = '22:00') {
  const [oh, om] = opensAt.split(':').map(Number);
  const [ch, cm] = closesAt.split(':').map(Number);
  const startMin = (oh || 8) * 60 + (om || 0);
  const endMin = (ch || 22) * 60 + (cm || 0);
  const slots = [];
  for (let m = startMin; m < endMin; m += 30) {
    const h = String(Math.floor(m / 60)).padStart(2, '0');
    const min = String(m % 60).padStart(2, '0');
    slots.push(`${h}:${min}`);
  }
  return slots;
}

function downloadCalendar(reservation, brandName = 'ORÉNZA') {
  const cleanDate = (reservation.serviceDate || '').replaceAll('-', '');
  const cleanTime = (reservation.serviceTime || '18:00').replace(':', '');
  const start = `${cleanDate}T${cleanTime}00`;
  const [hh, mm] = (reservation.serviceTime || '18:00').split(':').map(Number);
  const endHour = String((hh + 2) % 24).padStart(2, '0');
  const end = `${cleanDate}T${endHour}${String(mm).padStart(2, '0')}00`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Digital Cafe Platform//Reservation//EN',
    'BEGIN:VEVENT',
    `UID:${reservation.reference || reservation.id}@cafe.local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${brandName} — ${reservation.tableLabel || 'Table Reservation'}`,
    `DESCRIPTION:Ref: ${reservation.reference || ''} | Guests: ${reservation.guests || 2}${reservation.seatLabel ? ` | ${reservation.seatLabel}` : ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reservation-${reservation.reference || 'cafe'}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function createWalkMarker() {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.23, 28),
    new THREE.MeshBasicMaterial({ color: '#f2c166', transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  ring.visible = false;
  return ring;
}

function initCafe3DExperience() {
  const canvas = document.getElementById('scene');
  const fallbackEl = document.getElementById('webgl-fallback');
  const touchJoystick = document.getElementById('touch-pad');

  const appState = {
    settings: null,
    slot: computeDefaultSlot({ opensAt: '08:00', closesAt: '22:00' }),
    tables: [],
    selectedTableId: null,
    selectedSeatId: null,
    hoveredTableId: null,
    floorPlanOpen: false,
    fpZoneFilter: 'All',
    seated: false,
    atmosphere: 'sunset',
    activeHold: null,
    selectedOccasion: OCCASIONS[0],
    walkTarget: null,
    platformActive: false,
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let materialsLib = null;
  let lighting = null;
  let arch = null;
  let furniture = null;
  let walkMarker = null;
  const audio = new CafeAudio();

  const isMobile = window.matchMedia('(max-width: 820px)').matches || navigator.maxTouchPoints > 1;
  let quality = isMobile ? 'low' : 'high';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = {
    pos: new THREE.Vector3(0.0, 1.66, 4.65),
    yaw: 0.0,
    pitch: -0.05,
    targetYaw: 0.0,
    targetPitch: -0.05,
    velF: 0,
    velS: 0,
    walkPhase: 0,
    radius: 0.42,
    speed: 3.4,
    joystick: { x: 0, y: 0 },
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const floorHit = new THREE.Vector3();
  const keys = new Set();

  let dragActive = false;
  let dragDistance = 0;
  let prevPointer = { x: 0, y: 0 };
  let activeCamTween = null;

  function applyCameraOrientation() {
    camera.position.copy(player.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }

  function collidesAt(x, z, list) {
    if (x < -8.35 || x > 8.35 || z < -13.6 || z > 5.25) return true;
    for (const c of list) {
      if (x + player.radius > c.minX && x - player.radius < c.maxX && z + player.radius > c.minZ && z - player.radius < c.maxZ) {
        return true;
      }
    }
    return false;
  }

  function glideCameraTo(targetPos, lookTarget, duration = 1.05, onComplete = null) {
    if (activeCamTween) activeCamTween.kill();
    const dummyCam = camera.clone();
    dummyCam.position.copy(targetPos);
    dummyCam.lookAt(lookTarget);
    const euler = new THREE.Euler().setFromQuaternion(dummyCam.quaternion, 'YXZ');

    // Shortest yaw interpolation
    let deltaYaw = euler.y - player.yaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

    activeCamTween = gsap.to(player.pos, {
      duration,
      x: targetPos.x,
      y: targetPos.y,
      z: targetPos.z,
      ease: 'power3.inOut',
    });
    gsap.to(player, {
      duration,
      yaw: player.yaw + deltaYaw,
      pitch: Math.max(-1.35, Math.min(1.1, euler.x)),
      ease: 'power3.inOut',
      onUpdate: applyCameraOrientation,
      onComplete: () => {
        player.targetYaw = player.yaw;
        player.targetPitch = player.pitch;
        activeCamTween = null;
        onComplete?.();
      },
    });
  }

  function formatMinSpend(minor) {
    if (!minor || minor <= 0) return 'No minimum spend';
    const cur = appState.settings?.currency || 'INR';
    return `${formatMoney(minor, cur)} min. spend`;
  }

  function showToast(message) {
    const toast = document.getElementById('hud-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.add('hidden'), 3200);
  }

  function renderTopBarBrand() {
    const wordmark = document.getElementById('brand-wordmark');
    const brandName = appState.settings?.businessName || 'ORÉNZA';
    if (wordmark) wordmark.textContent = brandName;

    const pill = document.getElementById('slot-pill-label');
    if (pill) {
      pill.textContent = `${appState.slot.date} · ${appState.slot.time} · ${appState.slot.guests} guests`;
    }
  }

  function syncTablesToScene() {
    if (!furniture) return;
    furniture.syncTables(appState.tables);
    furniture.applyTableVisualState(
      appState.tables,
      appState.selectedTableId,
      appState.floorPlanOpen,
      appState.hoveredTableId,
    );
  }

  function renderFloorPlanSidebar() {
    const panel = document.getElementById('floorplan-zones');
    if (!panel) return;
    const zones = new Map();
    for (const table of appState.tables) {
      if (!zones.has(table.zone)) zones.set(table.zone, []);
      zones.get(table.zone).push(table);
    }

    const totalAvail = appState.tables.filter((t) => t.status === 'available' || t.status === 'held_by_you').length;
    const countEl = document.getElementById('floorplan-free-count');
    if (countEl) countEl.textContent = `${totalAvail} / ${appState.tables.length} tables open`;

    // Zone filter pills synchronized with live zones
    const filterHost = document.getElementById('fp-zone-filter');
    const zoneNames = ['All', ...zones.keys()];
    if (filterHost) {
      filterHost.innerHTML = zoneNames.map((z) => `
        <button type="button" class="fp-filter-pill ${appState.fpZoneFilter === z ? 'is-active' : ''}" data-fp-zone="${escapeHtml(z)}">${escapeHtml(z)}</button>
      `).join('');
    }

    const activeZones = appState.fpZoneFilter === 'All'
      ? [...zones.entries()]
      : [...zones.entries()].filter(([z]) => z === appState.fpZoneFilter);

    panel.innerHTML = activeZones.map(([zoneName, list]) => {
      const openCount = list.filter((t) => t.status === 'available' || t.status === 'held_by_you').length;
      return `
        <div class="fp-zone-group">
          <div class="fp-zone-head">
            <span>${escapeHtml(zoneName)}</span>
            <span class="fp-zone-count">${openCount}/${list.length} free</span>
          </div>
          <div class="fp-table-list">
            ${list.map((t) => {
              const effectiveStatus = t.id === appState.selectedTableId ? 'selected' : t.status;
              return `
                <button type="button" class="fp-table-btn is-${effectiveStatus} ${t.id === appState.selectedTableId ? 'active' : ''}" data-select-table="${escapeHtml(t.id)}">
                  <span class="fp-dot"></span>
                  <span class="fp-table-main">
                    <strong>${escapeHtml(t.label)}</strong>
                    <small>${t.seats} seats${t.minimumSpendMinor ? ` · ${escapeHtml(formatMinSpend(t.minimumSpendMinor))}` : ''}</small>
                  </span>
                  <span class="fp-status-tag">${escapeHtml(effectiveStatus.replaceAll('_', ' '))}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    // Update synchronized 2D schematic map (used if WebGL disabled or user toggles 2D overview)
    const map2d = document.getElementById('floorplan-2d-pins');
    if (map2d) {
      map2d.innerHTML = appState.tables.map((t) => {
        const st = t.id === appState.selectedTableId ? 'selected' : t.status;
        return `
          <button type="button" class="fp2d-pin is-${st}" style="left:${t.mapX}%;top:${t.mapY}%" data-select-table="${escapeHtml(t.id)}" title="${escapeHtml(t.label)} (${t.seats} seats)">
            <span>${escapeHtml(t.label.replace(/ table /i, ' '))}</span>
          </button>
        `;
      }).join('');
    }
  }

  function updateSeatBar() {
    const bar = document.getElementById('seat-bar');
    if (!bar) return;
    const seats = furniture?.getSeatTargets() || [];
    const currentSeat = seats.find((s) => s.id === appState.selectedSeatId);
    const table = appState.tables.find((t) => t.id === (currentSeat?.tableId || appState.selectedTableId));

    if (!table || (!appState.seated && !appState.selectedTableId)) {
      bar.classList.add('hidden');
      document.body.classList.toggle('has-seat-bar', false);
      return;
    }

    bar.classList.remove('hidden');
    document.body.classList.add('has-seat-bar');
    document.getElementById('sb-zone').textContent = table.zone || 'Dining room';
    document.getElementById('sb-title').textContent = currentSeat
      ? `${table.label} · ${currentSeat.seatLabel}`
      : table.label;
    document.getElementById('sb-meta').textContent = `${table.seats} seats · ${appState.slot.date} at ${appState.slot.time} · ${formatMinSpend(table.minimumSpendMinor)}`;
    document.getElementById('sb-desc').textContent = table.description || 'Architectural seating selected from the café floor.';

    const badge = document.getElementById('sb-status');
    const reserveBtn = document.getElementById('sb-reserve-btn');
    const standBtn = document.getElementById('sb-stand-btn');
    standBtn.textContent = appState.seated ? 'Stand up' : 'Sit here';

    const bookable = table.status === 'available' || table.status === 'held_by_you';
    const labels = {
      available: 'Available',
      held_by_you: 'Held for you',
      held: 'Held by guest',
      reserved: 'Already reserved',
      too_small: `Max ${table.seats} guests`,
    };
    badge.className = `sb-badge is-${table.status}`;
    badge.textContent = labels[table.status] || table.status;

    reserveBtn.disabled = !bookable;
    reserveBtn.textContent = bookable
      ? 'Reserve this seat →'
      : table.status === 'too_small'
        ? `Fits up to ${table.seats} guests`
        : 'Unavailable for selected slot';
  }

  function sitAtSeat(seat) {
    if (!seat) return;
    if (appState.floorPlanOpen) setFloorPlanOpen(false);
    appState.walkTarget = null;
    appState.seated = true;
    appState.selectedTableId = seat.tableId;
    appState.selectedSeatId = seat.id;
    syncTablesToScene();
    renderFloorPlanSidebar();
    updateSeatBar();
    if (camera) {
      glideCameraTo(seat.eyePos, seat.lookAtPos, 0.95);
    }
  }

  function standUp(moveBack = true) {
    appState.seated = false;
    if (moveBack && camera) {
      const targetPos = new THREE.Vector3(
        Math.max(-7.8, Math.min(7.8, player.pos.x + Math.sin(player.yaw) * 0.7)),
        1.65,
        Math.max(-13.2, Math.min(4.8, player.pos.z + Math.cos(player.yaw) * 0.7)),
      );
      if (collidesAt(targetPos.x, targetPos.z, getAllColliders())) {
        targetPos.set(0.3, 1.65, 2.2);
      }
      gsap.to(player.pos, {
        duration: 0.75,
        x: targetPos.x,
        y: 1.65,
        z: targetPos.z,
        ease: 'power2.out',
        onUpdate: applyCameraOrientation,
      });
    }
    updateSeatBar();
  }

  function stepSeat(direction) {
    const seats = furniture?.getSeatTargets() || [];
    if (!seats.length) return;
    const idx = seats.findIndex((s) => s.id === appState.selectedSeatId);
    const nextIdx = idx < 0 ? 0 : (idx + direction + seats.length) % seats.length;
    sitAtSeat(seats[nextIdx]);
  }

  function setFloorPlanOpen(open) {
    appState.floorPlanOpen = open;
    const panel = document.getElementById('floorplan-panel');
    const btn = document.getElementById('hud-floorplan-btn');
    panel?.classList.toggle('hidden', !open);
    btn?.classList.toggle('is-active', open);
    document.body.classList.toggle('floorplan-open', open);

    // Architectural roof cutaway during birds-eye floor plan inspection
    if (arch?.ceilingGroup) arch.ceilingGroup.visible = !open;

    if (open) {
      appState.seated = false;
      appState.walkTarget = null;
      if (camera) {
        glideCameraTo(new THREE.Vector3(0.4, 21.5, 6.2), new THREE.Vector3(0, 0, -3.6), 1.0);
      }
    } else if (camera && player.pos.y > 4) {
      glideCameraTo(new THREE.Vector3(0.0, 1.66, 4.65), new THREE.Vector3(0, 1.35, -3.5), 0.9);
    }
    syncTablesToScene();
    renderFloorPlanSidebar();
    updateSeatBar();
  }

  function getAllColliders() {
    return [...(arch?.colliders || []), ...(furniture?.getColliders() || [])];
  }

  async function refreshAvailability({ silent = false } = {}) {
    try {
      const res = await api.venueAvailability(appState.slot);
      appState.tables = res.data || [];
      appState.approvalRequired = Boolean(res.meta?.approvalRequired);
      syncTablesToScene();
      renderFloorPlanSidebar();
      updateSeatBar();
    } catch (err) {
      if (!silent) showToast(err.message || 'Could not refresh table availability.');
    }
  }

  async function releaseCurrentHold() {
    if (!appState.activeHold?.id) return;
    const holdId = appState.activeHold.id;
    appState.activeHold = null;
    try {
      await api.releaseHold(holdId);
      await refreshAvailability({ silent: true });
    } catch { /* ignore expired hold cleanup */ }
  }

  function openReservationTicketModal(tableId, seatLabel = null) {
    const table = appState.tables.find((t) => t.id === tableId);
    if (!table) return;

    const modal = document.getElementById('reservation-modal');
    if (!modal) return;

    document.getElementById('res-stub-zone').textContent = table.zone || 'Dining room';
    document.getElementById('res-stub-title').textContent = table.label;
    document.getElementById('res-stub-seat').textContent = seatLabel || 'Preferred seating';
    document.getElementById('res-stub-slot').textContent = `${appState.slot.date} · ${appState.slot.time} · ${appState.slot.guests} guests`;
    document.getElementById('res-stub-spend').textContent = formatMinSpend(table.minimumSpendMinor);
    document.getElementById('res-stub-policy').textContent = appState.approvalRequired
      ? 'Reservation requests are confirmed promptly by the café host desk.'
      : 'Instant confirmation is active for this service slot.';

    document.getElementById('res-table-id').value = table.id;
    document.getElementById('res-seat-label').value = seatLabel || '';
    document.getElementById('res-date-display').value = appState.slot.date;
    document.getElementById('res-time-display').value = appState.slot.time;
    document.getElementById('res-guests-display').value = `${appState.slot.guests} guests`;
    document.getElementById('res-error').textContent = '';

    // Attempt atomic 5-minute seat hold
    const holdBadge = document.getElementById('res-hold-status');
    holdBadge.textContent = 'Placing 5-minute seat hold…';
    api.holdSeat({
      tableId: table.id,
      seatLabel: seatLabel || '',
      date: appState.slot.date,
      time: appState.slot.time,
      guests: appState.slot.guests,
    }).then((res) => {
      appState.activeHold = res.data;
      holdBadge.textContent = '5-minute live hold secured while you complete details';
      refreshAvailability({ silent: true });
    }).catch((err) => {
      holdBadge.textContent = err.message || 'Table could not be held';
      document.getElementById('res-error').textContent = err.message || 'This seat was just taken.';
    });

    modal.classList.remove('hidden');
  }

  // Initialize Three.js WebGL Viewport
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    const gl = renderer.getContext();
    const baseRenderer = String(gl.getParameter(gl.RENDERER) || '');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = `${baseRenderer} ${dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : ''}`;
    if (/swiftshader|llvmpipe|software|angle.*swiftshader/i.test(rendererStr)) {
      quality = 'low';
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.0 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 240);
    applyCameraOrientation();

    materialsLib = createMaterialLibrary(quality);
    lighting = createLightingRig({ renderer, scene, camera, materials: materialsLib.materials, quality });
    arch = buildCafeArchitecture(materialsLib.materials);
    scene.add(arch.group);

    furniture = buildFurnitureLayer(materialsLib.materials, appState.tables);
    scene.add(furniture.group);

    walkMarker = createWalkMarker();
    scene.add(walkMarker);

    fallbackEl?.classList.add('hidden');
  } catch (err) {
    console.warn('WebGL unavailable, enabling accessible 2D Floor Plan fallback.', err);
    canvas?.classList.add('hidden');
    fallbackEl?.classList.remove('hidden');
  }

  // Pointer & Canvas Interaction (Drag to look, Click Floor to walk, Click Chair/Table to sit)
  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || appState.platformActive) return;
      dragActive = true;
      dragDistance = 0;
      prevPointer = { x: e.clientX, y: e.clientY };
      if (activeCamTween) {
        activeCamTween.kill();
        activeCamTween = null;
        player.targetYaw = player.yaw;
        player.targetPitch = player.pitch;
      }
      // Close top popovers when clicking scene
      document.querySelectorAll('.hud-popover').forEach((p) => p.classList.add('hidden'));
    });

    window.addEventListener('pointermove', (e) => {
      if (appState.platformActive) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (dragActive) {
        const dx = e.clientX - prevPointer.x;
        const dy = e.clientY - prevPointer.y;
        dragDistance += Math.hypot(dx, dy);
        prevPointer = { x: e.clientX, y: e.clientY };

        if (appState.floorPlanOpen && dragDistance > 4) {
          player.pos.x = Math.max(-7, Math.min(7, player.pos.x - dx * 0.018));
          player.pos.z = Math.max(-7, Math.min(11, player.pos.z - dy * 0.018));
          applyCameraOrientation();
        } else if (dragDistance > 3) {
          player.targetYaw -= dx * 0.0038;
          player.targetPitch = Math.max(-1.15, Math.min(1.05, player.targetPitch - dy * 0.0034));
        }
        return;
      }

      // Hover hit-test for interactive seats & tables
      if (camera && furniture) {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(furniture.getRaycastTargets(), false);
        const hit = hits[0]?.object?.userData;
        const hoveredId = hit?.tableId || null;
        canvas.style.cursor = hoveredId ? 'pointer' : 'grab';

        const tooltip = document.getElementById('hover-seat-tooltip');
        if (hoveredId && hit) {
          const table = appState.tables.find((t) => t.id === hoveredId);
          if (tooltip && table) {
            tooltip.textContent = hit.kind === 'seat'
              ? `${table.label} · ${hit.seatLabel} — Click to sit`
              : `${table.label} · ${table.seats} seats — Click to inspect`;
            tooltip.style.left = `${e.clientX}px`;
            tooltip.style.top = `${e.clientY - 14}px`;
            tooltip.classList.remove('hidden');
          }
        } else {
          tooltip?.classList.add('hidden');
        }

        if (hoveredId !== appState.hoveredTableId) {
          appState.hoveredTableId = hoveredId;
          syncTablesToScene();
        }
      }
    });

    canvas.addEventListener('wheel', (e) => {
      if (!appState.floorPlanOpen || appState.platformActive) return;
      e.preventDefault();
      player.pos.y = Math.max(12.5, Math.min(26.5, player.pos.y + e.deltaY * 0.012));
      applyCameraOrientation();
    }, { passive: false });

    window.addEventListener('pointerup', (e) => {
      if (!dragActive) return;
      dragActive = false;
      if (dragDistance > 6 || !camera || appState.platformActive) return;

      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (furniture) {
        const hits = raycaster.intersectObjects(furniture.getRaycastTargets(), false);
        if (hits.length) {
          const meta = hits[0].object.userData;
          if (meta.kind === 'seat') {
            const fullSeat = furniture.getSeatTargets().find((s) => s.id === meta.id);
            sitAtSeat(fullSeat || meta);
            return;
          }
          if (meta.kind === 'table' && meta.tableId) {
            appState.selectedTableId = meta.tableId;
            appState.selectedSeatId = null;
            syncTablesToScene();
            renderFloorPlanSidebar();
            updateSeatBar();
            if (appState.floorPlanOpen) {
              const table = appState.tables.find((t) => t.id === meta.tableId);
              if (table) {
                glideCameraTo(
                  new THREE.Vector3(Number(table.sceneX || 0) * 0.65, 16.2, Number(table.sceneZ || 0) + 6.5),
                  new THREE.Vector3(Number(table.sceneX || 0), 0.3, Number(table.sceneZ || 0)),
                  0.8,
                );
              }
            } else {
              const firstSeat = furniture.getSeatTargets().find((s) => s.tableId === meta.tableId);
              if (firstSeat) sitAtSeat(firstSeat);
            }
            return;
          }
        }
      }

      // Otherwise walk to clicked floor coordinate
      if (!appState.floorPlanOpen && raycaster.ray.intersectPlane(floorPlane, floorHit)) {
        if (floorHit.x >= -8.3 && floorHit.x <= 8.3 && floorHit.z >= -13.6 && floorHit.z <= 5.2) {
          if (appState.seated) standUp(false);
          appState.walkTarget = new THREE.Vector3(floorHit.x, 1.65, floorHit.z);
          if (walkMarker) {
            walkMarker.position.set(floorHit.x, 0.02, floorHit.z);
            walkMarker.visible = true;
            walkMarker.material.opacity = 0.85;
            walkMarker.scale.setScalar(0.5);
            gsap.to(walkMarker.scale, { duration: 0.55, x: 1.4, y: 1.4, z: 1.4, ease: 'power2.out' });
          }
        }
      }
    });
  }

  // Keyboard Navigation
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || appState.platformActive) return;
    if (e.key === 'Escape') {
      document.querySelectorAll('.hud-popover').forEach((p) => p.classList.add('hidden'));
      const modal = document.getElementById('reservation-modal');
      if (modal && !modal.classList.contains('hidden')) {
        modal.classList.add('hidden');
        releaseCurrentHold();
        return;
      }
      if (appState.floorPlanOpen) setFloorPlanOpen(false);
      else if (appState.seated) standUp();
      return;
    }
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  // Mobile Virtual Touch Pad
  if (touchJoystick) {
    let joyOrigin = null;
    const knob = touchJoystick.querySelector('.touch-knob');
    touchJoystick.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      joyOrigin = { x: e.clientX, y: e.clientY };
      touchJoystick.setPointerCapture(e.pointerId);
    });
    touchJoystick.addEventListener('pointermove', (e) => {
      if (!joyOrigin) return;
      const dx = Math.max(-28, Math.min(28, e.clientX - joyOrigin.x));
      const dy = Math.max(-28, Math.min(28, e.clientY - joyOrigin.y));
      player.joystick.x = dx / 28;
      player.joystick.y = dy / 28;
      if (knob) knob.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    const resetJoy = () => {
      joyOrigin = null;
      player.joystick.x = 0;
      player.joystick.y = 0;
      if (knob) knob.style.transform = 'translate(0, 0)';
    };
    touchJoystick.addEventListener('pointerup', resetJoy);
    touchJoystick.addEventListener('pointercancel', resetJoy);
  }

  // HUD Controls & Wiring
  document.querySelectorAll('[data-atmosphere]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.atmosphere;
      appState.atmosphere = mode;
      document.querySelectorAll('[data-atmosphere]').forEach((b) => b.classList.toggle('is-active', b.dataset.atmosphere === mode));
      lighting?.setAtmosphere(mode);
      audio.setAtmosphere(mode);
    });
  });

  document.getElementById('hud-floorplan-btn')?.addEventListener('click', () => {
    document.querySelectorAll('.hud-popover').forEach((p) => p.classList.add('hidden'));
    setFloorPlanOpen(!appState.floorPlanOpen);
  });
  document.getElementById('fp-close-btn')?.addEventListener('click', () => setFloorPlanOpen(false));
  document.getElementById('fp-2d-toggle')?.addEventListener('click', () => {
    document.getElementById('floorplan-2d-box')?.classList.toggle('hidden');
  });
  document.getElementById('fp-zoom-in')?.addEventListener('click', () => {
    if (!appState.floorPlanOpen) return;
    gsap.to(player.pos, { duration: 0.35, y: Math.max(12.5, player.pos.y - 3.0), onUpdate: applyCameraOrientation });
  });
  document.getElementById('fp-zoom-out')?.addEventListener('click', () => {
    if (!appState.floorPlanOpen) return;
    gsap.to(player.pos, { duration: 0.35, y: Math.min(26.5, player.pos.y + 3.0), onUpdate: applyCameraOrientation });
  });
  document.getElementById('pv-reset-btn')?.addEventListener('click', () => {
    if (appState.floorPlanOpen) setFloorPlanOpen(false);
    appState.seated = false;
    appState.walkTarget = null;
    updateSeatBar();
    document.getElementById('photo-views-popover')?.classList.add('hidden');
    if (camera) glideCameraTo(new THREE.Vector3(0.0, 1.66, 4.65), new THREE.Vector3(0.0, 1.32, -3.8), 1.0);
  });

  // Photo Views Popover
  const pvContainer = document.getElementById('photo-views-list');
  if (pvContainer) {
    pvContainer.innerHTML = PHOTO_VIEWS.map((v) => `
      <button type="button" class="pv-item" data-view-id="${v.id}">${escapeHtml(v.label)}</button>
    `).join('');
    pvContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view-id]');
      if (!btn) return;
      const view = PHOTO_VIEWS.find((v) => v.id === btn.dataset.viewId);
      if (!view) return;
      if (appState.floorPlanOpen) setFloorPlanOpen(false);
      appState.seated = false;
      appState.walkTarget = null;
      updateSeatBar();
      document.getElementById('photo-views-popover')?.classList.add('hidden');
      if (camera) {
        glideCameraTo(new THREE.Vector3(...view.pos), new THREE.Vector3(...view.target), 1.05);
      }
    });
  }

  const togglePopover = (btnId, popId) => {
    document.getElementById(btnId)?.addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = document.getElementById(popId);
      const isHidden = pop?.classList.contains('hidden');
      document.querySelectorAll('.hud-popover').forEach((p) => p.classList.add('hidden'));
      if (isHidden) pop?.classList.remove('hidden');
    });
  };
  togglePopover('hud-views-btn', 'photo-views-popover');
  togglePopover('slot-pill-btn', 'slot-popover');

  // Capture Screenshot PNG
  document.getElementById('hud-capture-btn')?.addEventListener('click', () => {
    if (!renderer || !lighting) return;
    lighting.render();
    const url = renderer.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `cafe-${appState.atmosphere}-${Date.now()}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    showToast('Camera view captured as PNG.');
  });

  // Ambient Audio Toggle
  const handleAudioToggle = () => {
    const active = audio.toggle();
    document.getElementById('hud-audio-btn')?.classList.toggle('is-active', active);
    document.getElementById('drawer-audio-btn')?.classList.toggle('is-active', active);
    showToast(active ? 'Ambient café audio active' : 'Ambient café audio muted');
  };
  document.getElementById('hud-audio-btn')?.addEventListener('click', handleAudioToggle);
  document.getElementById('drawer-audio-btn')?.addEventListener('click', handleAudioToggle);

  // Slot Selector Controls (Date, Time, Guests)
  document.getElementById('slot-apply-btn')?.addEventListener('click', async () => {
    const d = document.getElementById('slot-date-input')?.value;
    const t = document.getElementById('slot-time-input')?.value;
    const g = Number(document.getElementById('slot-guests-input')?.value || 2);
    if (d) appState.slot.date = d;
    if (t) appState.slot.time = t;
    appState.slot.guests = g;
    renderTopBarBrand();
    document.getElementById('slot-popover')?.classList.add('hidden');
    await refreshAvailability();
  });

  // Floorplan Table Selection & Zone Filter
  document.getElementById('floorplan-panel')?.addEventListener('click', (e) => {
    const zoneBtn = e.target.closest('[data-fp-zone]');
    if (zoneBtn) {
      appState.fpZoneFilter = zoneBtn.dataset.fpZone;
      renderFloorPlanSidebar();
      const firstTable = appState.fpZoneFilter === 'All'
        ? null
        : appState.tables.find((t) => t.zone === appState.fpZoneFilter);
      if (firstTable && camera && appState.floorPlanOpen) {
        glideCameraTo(
          new THREE.Vector3(Number(firstTable.sceneX || 0) * 0.5, 17.5, Number(firstTable.sceneZ || 0) + 6.5),
          new THREE.Vector3(Number(firstTable.sceneX || 0), 0.2, Number(firstTable.sceneZ || 0)),
          0.75,
        );
      }
      return;
    }
    const btn = e.target.closest('[data-select-table]');
    if (!btn) return;
    const tableId = btn.dataset.selectTable;
    appState.selectedTableId = tableId;
    appState.selectedSeatId = null;
    syncTablesToScene();
    renderFloorPlanSidebar();
    updateSeatBar();
    const table = appState.tables.find((t) => t.id === tableId);
    if (table && camera && appState.floorPlanOpen) {
      glideCameraTo(
        new THREE.Vector3(Number(table.sceneX || 0) * 0.65, 16.0, Number(table.sceneZ || 0) + 6.5),
        new THREE.Vector3(Number(table.sceneX || 0), 0.3, Number(table.sceneZ || 0)),
        0.8,
      );
    }
  });

  // Seat Bar Controls
  document.getElementById('sb-prev-btn')?.addEventListener('click', () => stepSeat(-1));
  document.getElementById('sb-next-btn')?.addEventListener('click', () => stepSeat(1));
  document.getElementById('sb-stand-btn')?.addEventListener('click', () => {
    if (appState.seated) {
      standUp();
    } else if (appState.selectedTableId && furniture) {
      const seat = furniture.getSeatTargets().find((s) => s.tableId === appState.selectedTableId);
      if (seat) sitAtSeat(seat);
    }
  });
  document.getElementById('sb-reserve-btn')?.addEventListener('click', () => {
    const seats = furniture?.getSeatTargets() || [];
    const currentSeat = seats.find((s) => s.id === appState.selectedSeatId);
    const tableId = currentSeat?.tableId || appState.selectedTableId;
    if (tableId) openReservationTicketModal(tableId, currentSeat?.seatLabel || null);
  });

  // Occasion Pills in Dark Ticket Reservation Modal
  const occBox = document.getElementById('res-occasion-pills');
  if (occBox) {
    occBox.innerHTML = OCCASIONS.map((o, idx) => `
      <button type="button" class="occ-pill ${idx === 0 ? 'is-active' : ''}" data-occasion="${escapeHtml(o)}">${escapeHtml(o)}</button>
    `).join('');
    occBox.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-occasion]');
      if (!pill) return;
      appState.selectedOccasion = pill.dataset.occasion;
      occBox.querySelectorAll('.occ-pill').forEach((p) => p.classList.toggle('is-active', p === pill));
    });
  }

  document.getElementById('res-close-btn')?.addEventListener('click', () => {
    document.getElementById('reservation-modal')?.classList.add('hidden');
    releaseCurrentHold();
  });

  // Reservation Form Submit -> Creates Live Reservation + Confirmation Folio
  document.getElementById('reservation-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('res-error');
    const submitBtn = document.getElementById('res-submit-btn');
    errEl.textContent = '';
    submitBtn.disabled = true;

    const form = new FormData(e.currentTarget);
    const tableId = document.getElementById('res-table-id').value;
    const seatLabel = document.getElementById('res-seat-label').value || null;
    try {
      const res = await api.createReservation({
        tableId,
        seatLabel,
        occasion: appState.selectedOccasion,
        date: appState.slot.date,
        time: appState.slot.time,
        guests: appState.slot.guests,
        customerName: String(form.get('customerName') || '').trim(),
        customerPhone: String(form.get('customerPhone') || '').trim(),
        customerEmail: String(form.get('customerEmail') || '').trim(),
        specialRequest: String(form.get('specialRequest') || '').trim(),
      });
      appState.activeHold = null;
      document.getElementById('reservation-modal')?.classList.add('hidden');

      const record = res.data;
      const table = appState.tables.find((t) => t.id === tableId);
      const enriched = { ...record, tableLabel: table?.label || tableId, zone: table?.zone || '' };

      document.getElementById('conf-reference').textContent = enriched.reference;
      document.getElementById('conf-summary').textContent = `${enriched.tableLabel}${enriched.seatLabel ? ` · ${enriched.seatLabel}` : ''} — ${enriched.serviceDate} at ${enriched.serviceTime} for ${enriched.guests} guests`;
      document.getElementById('conf-status-msg').textContent = res.meta?.message || 'Reservation recorded.';
      document.getElementById('conf-ics-btn').onclick = () => downloadCalendar(enriched, appState.settings?.businessName || 'ORÉNZA');

      document.getElementById('confirmation-modal')?.classList.remove('hidden');
      await refreshAvailability({ silent: true });
    } catch (err) {
      errEl.textContent = err.message || 'Unable to save reservation.';
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById('conf-close-btn')?.addEventListener('click', () => {
    document.getElementById('confirmation-modal')?.classList.add('hidden');
  });

  // WebGL Fallback Quick Buttons
  document.getElementById('fallback-floorplan-btn')?.addEventListener('click', () => {
    setFloorPlanOpen(true);
    document.getElementById('floorplan-2d-box')?.classList.remove('hidden');
  });

  // Intro Skip / Reveal
  const dismissIntro = () => {
    document.getElementById('intro-curtain')?.classList.add('is-dismissed');
  };
  document.getElementById('intro-skip-btn')?.addEventListener('click', dismissIntro);
  setTimeout(dismissIntro, 2200);

  // Resize Handling
  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    lighting?.resize(window.innerWidth, window.innerHeight);
  });

  // Animation & Physics Loop
  let lastTs = performance.now();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveVec = new THREE.Vector3();

  function tick(nowTs) {
    requestAnimationFrame(tick);
    if (!renderer || !camera) return;
    if (document.hidden || appState.platformActive) {
      lastTs = nowTs;
      return;
    }

    const dt = Math.min(0.05, (nowTs - lastTs) / 1000);
    lastTs = nowTs;
    const elapsed = nowTs * 0.001;

    arch?.update(elapsed);

    if (!appState.seated && !appState.floorPlanOpen && !activeCamTween) {
      // Smooth damped pointer look inertia
      const lookEase = 1 - Math.exp(-18 * dt);
      if (Math.abs(player.targetYaw - player.yaw) > 0.0001 || Math.abs(player.targetPitch - player.pitch) > 0.0001) {
        player.yaw += (player.targetYaw - player.yaw) * lookEase;
        player.pitch += (player.targetPitch - player.pitch) * lookEase;
        applyCameraOrientation();
      }

      const speedMult = keys.has('shift') ? 1.55 : 1.0;
      let inputF = 0;
      let inputS = 0;
      if (keys.has('w') || keys.has('arrowup')) inputF += 1;
      if (keys.has('s') || keys.has('arrowdown')) inputF -= 1;
      if (keys.has('d') || keys.has('arrowright')) inputS += 1;
      if (keys.has('a') || keys.has('arrowleft')) inputS -= 1;
      inputF -= player.joystick.y;
      inputS += player.joystick.x;

      const accel = 1 - Math.exp(-12 * dt);
      player.velF += (inputF - player.velF) * accel;
      player.velS += (inputS - player.velS) * accel;

      if (Math.abs(player.velF) > 0.01 || Math.abs(player.velS) > 0.01) {
        if (Math.abs(inputF) > 0.01 || Math.abs(inputS) > 0.01) appState.walkTarget = null;
        forward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
        moveVec.set(0, 0, 0).addScaledVector(forward, player.velF).addScaledVector(right, player.velS);
        if (moveVec.lengthSq() > 1) moveVec.normalize();
        moveVec.multiplyScalar(player.speed * speedMult * dt);

        const colliders = getAllColliders();
        if (!collidesAt(player.pos.x + moveVec.x, player.pos.z, colliders)) {
          player.pos.x += moveVec.x;
        }
        if (!collidesAt(player.pos.x, player.pos.z + moveVec.z, colliders)) {
          player.pos.z += moveVec.z;
        }
        if (!prefersReducedMotion) {
          player.walkPhase += dt * 7.5;
          player.pos.y = 1.66 + Math.sin(player.walkPhase) * 0.014;
        }
        applyCameraOrientation();
      } else if (appState.walkTarget) {
        const toTarget = new THREE.Vector3(
          appState.walkTarget.x - player.pos.x,
          0,
          appState.walkTarget.z - player.pos.z,
        );
        const dist = toTarget.length();
        if (dist < 0.14) {
          appState.walkTarget = null;
          player.pos.y = 1.66;
          if (walkMarker) walkMarker.visible = false;
          applyCameraOrientation();
        } else {
          toTarget.normalize().multiplyScalar(Math.min(dist, 3.6 * dt));
          const colliders = getAllColliders();
          let moved = false;
          if (!collidesAt(player.pos.x + toTarget.x, player.pos.z, colliders)) {
            player.pos.x += toTarget.x;
            moved = true;
          }
          if (!collidesAt(player.pos.x, player.pos.z + toTarget.z, colliders)) {
            player.pos.z += toTarget.z;
            moved = true;
          }
          if (!moved) appState.walkTarget = null;
          if (!prefersReducedMotion && moved) {
            player.walkPhase += dt * 7.5;
            player.pos.y = 1.66 + Math.sin(player.walkPhase) * 0.014;
          }
          if (walkMarker && walkMarker.material.opacity > 0.01) {
            walkMarker.material.opacity *= 0.96;
          }
          applyCameraOrientation();
        }
      } else if (Math.abs(player.pos.y - 1.66) > 0.002) {
        player.pos.y += (1.66 - player.pos.y) * Math.min(1, dt * 8);
        applyCameraOrientation();
      }
    }

    lighting?.updateShadowRig(player.pos);
    lighting?.render();
  }
  requestAnimationFrame(tick);

  // Boot live API settings + venue availability + real-time SSE
  (async () => {
    try {
      const settingsRes = await api.settings();
      appState.settings = settingsRes.data;
      const hours = appState.settings?.reservationHours || { opensAt: '08:00', closesAt: '22:00' };
      appState.slot = computeDefaultSlot(hours);
      renderTopBarBrand();

      const dateInput = document.getElementById('slot-date-input');
      const timeSelect = document.getElementById('slot-time-input');
      const guestsSelect = document.getElementById('slot-guests-input');
      if (dateInput) dateInput.value = appState.slot.date;
      if (timeSelect) {
        timeSelect.innerHTML = buildTimeSlots(hours.opensAt, hours.closesAt)
          .map((t) => `<option value="${t}" ${t === appState.slot.time ? 'selected' : ''}>${t}</option>`)
          .join('');
      }
      if (guestsSelect) guestsSelect.value = String(appState.slot.guests);

      await refreshAvailability({ silent: true });
    } catch (err) {
      console.warn('Venue bootstrap warning:', err.message);
    }

    api.subscribeVenueEvents((eventName) => {
      if (eventName === 'venue.updated') {
        refreshAvailability({ silent: true });
      }
    });
  })();

  const controller = {
    state: appState,
    setAtmosphere: (mode) => lighting?.setAtmosphere(mode),
    setFloorPlanOpen,
    openReservationForTable: (id, seat = null) => openReservationTicketModal(id, seat),
    refreshAvailability,
    standUp,
    skip: dismissIntro,
    setPlatformActive: (active) => {
      appState.platformActive = active;
    },
    downloadCalendar,
  };

  window.app = controller;
  return controller;
}

const experience = initCafe3DExperience();
initCafePlatform({ threeApp: experience });
