/**
 * AetherLock // Anime Geo-Lock Compass Telemetry Engine (v3.0)
 * Real Device GPS & Compass Orientation with Destination Switcher
 * Feature: 10m Error Margin & 15-Second Hold Fill Sphere Transformation
 * Supported Destinations:
 *  - College Ground: 22.576607, 88.427406
 *  - Apartment 1:    22.593239, 88.431552
 *  - Apartment 2:    22.5927222, 88.4312336
 *  - College 1:      22.575905, 88.427969
 *  - College 2:      22.575548, 88.428161
 *  - College 3:      22.576110, 88.427554
 *  - College 4:      22.575888, 88.428034
 */

// ============================================================================
// Destination Presets
// ============================================================================
const DESTINATIONS = {
  college_ground: {
    id: 'college_ground',
    name: 'College Ground',
    lat: 22.576607,
    lng: 88.427406
  },
  apt_1: {
    id: 'apt_1',
    name: 'Apartment 1',
    lat: 22.593239,
    lng: 88.431552
  },
  apt_2: {
    id: 'apt_2',
    name: 'Apartment 2',
    lat: 22.5927222,
    lng: 88.4312336
  },
  college_1: {
    id: 'college_1',
    name: 'College 1',
    lat: 22.575905,
    lng: 88.427969
  },
  college_2: {
    id: 'college_2',
    name: 'College 2',
    lat: 22.575548,
    lng: 88.428161
  },
  college_3: {
    id: 'college_3',
    name: 'College 3',
    lat: 22.576110,
    lng: 88.427554
  },
  college_4: {
    id: 'college_4',
    name: 'College 4',
    lat: 22.575888,
    lng: 88.428034
  }
};

// ============================================================================
// 1D Kalman Filter for Vertical Elevation & Sensor Fusion Enhancement
// ============================================================================
class ElevationKalmanFilter {
  constructor(initialZ = 3.0) {
    this.z = initialZ;  // estimated relative altitude (m)
    this.v = 0.0;       // estimated vertical velocity (m/s)

    // Covariance matrix
    this.p11 = 1.0;
    this.p12 = 0.0;
    this.p21 = 0.0;
    this.p22 = 1.0;

    // Process noise
    this.q_z = 0.03;
    this.q_v = 0.06;
  }

  reset(newZ = 3.0) {
    this.z = newZ;
    this.v = 0.0;
    this.p11 = 1.0;
    this.p12 = 0.0;
    this.p21 = 0.0;
    this.p22 = 1.0;
  }

  predict(a_up, dt) {
    const damping = 0.96;
    this.z += this.v * dt + 0.5 * a_up * dt * dt;
    this.v = (this.v + a_up * dt) * damping;

    const p11_temp = this.p11 + dt * (this.p21 + this.p12) + dt * dt * this.p22 + this.q_z;
    const p12_temp = (this.p12 + dt * this.p22) * damping;
    const p21_temp = (this.p21 + dt * this.p22) * damping;
    const p22_temp = (damping * damping * this.p22) + this.q_v;

    this.p11 = p11_temp;
    this.p12 = p12_temp;
    this.p21 = p21_temp;
    this.p22 = p22_temp;
  }

  update(measuredZ, accuracy = 4.0) {
    const R = Math.max(0.8, accuracy * accuracy * 0.12);
    const y = measuredZ - this.z;
    const S = this.p11 + R;
    const K_z = this.p11 / S;
    const K_v = this.p21 / S;

    this.z += K_z * y;
    this.v += K_v * y;

    const p11_new = Math.max(0.25, this.p11 * (1 - K_z));
    const p12_new = this.p12 * (1 - K_z);
    const p21_new = this.p21 - K_v * this.p11;
    const p22_new = Math.max(0.05, this.p22 - K_v * this.p12);

    this.p11 = p11_new;
    this.p12 = p12_new;
    this.p21 = p21_new;
    this.p22 = p22_new;
  }
}

// ============================================================================
// LocalStorage Keys
// ============================================================================
const STORAGE_KEYS = {
  SAVED_DESTINATIONS: 'aetherlock_saved_destinations_v1',
  ACTIVE_DEST: 'aetherlock_active_dest_v1'
};

// ============================================================================
// State Configuration
// ============================================================================
const state = {
  // Current active destination (defaults to Apartment 2)
  activeDestId: 'apt_2',
  targetName: 'Apartment 2',
  targetLat: 22.5927222,
  targetLng: 88.4312336,
  errorMarginMeters: 10.0, // 10.0 meters geo-lock threshold
  savedDestinations: [],   // User-added destinations persisted in localStorage

  // Real Hardware GPS State
  hasGpsFix: false,
  currentLat: null,
  currentLng: null,
  gpsAccuracy: null,

  // Real Device Orientation (0 = North, 90 = East)
  hasOrientation: false,
  heading: 0.0,

  // 15-Second Hold Fill Sphere State
  holdRequiredSeconds: 15.0, // 15 seconds required inside 10m
  holdSeconds: 0.0,
  isSphereComplete: false,
  isSimulatingHold: false,   // Can be toggled with TEST HOLD button
  lastFrameTimestamp: null,

  // Vertical Z-Axis & Dynamic Floor Tracking State (Calibrated: 3.6m/floor from real multi-floor survey)
  floorState: {
    startingFloor: 1,           // Stated as 1st Floor by default!
    floorHeightMeters: 3.6,     // 3.6m calibrated floor-to-floor height (0->18m over 5 floors)
    baselineAltitude: null,     // per-device stabilized ground level reference altitude (m)
    rawAltitude: null,          // current GPS altitude in device datum (m)
    altitudeAccuracy: null,     // GPS vertical accuracy (m)
    altitudeReportedAcc: false, // true when OS provides native altitudeAccuracy (iOS), false when derived (Android)
    relativeAltitude: 3.6,      // 3.6m relative to ground (on 1F)
    currentFloor: 1,            // 1 = 1F (1st Floor) by default!
    prevFloor: 1,
    verticalVelocity: 0.0,      // m/s
    verticalTrend: 'STABLE',    // 'ASCENDING', 'DESCENDING', 'STABLE'
    baroPressure: null,         // atmospheric pressure in hPa
    baselineBaro: null,
    // Enhancement Parameters
    motionGain: 1.2,            // sensitivity multiplier 0.5x - 2.5x
    filterMode: 'high',         // 'high' (Kalman), 'medium', 'raw'
    // Inertial / Motion Sensor state
    gravityLP: { x: 0, y: 0, z: 9.81 },
    inertialZ: 3.6,             // integrated vertical distance from device motion (starts at 3.6m)
    lastMotionTimestamp: null,
    stepCount: 0,
    lastStepTime: 0,
    smoothedGpsAltitude: null,
    gpsAltHistory: [],          // rolling 5-sample median window
    baselineSamples: [],        // first 4 fixes to stabilize cold iOS/Android initial offset
    baselineStabilized: false,
    manualAnchor: false,
    outlierStreak: 0,
    lastGpsAltTime: null,
    datumLabel: (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent || ''))
      ? 'MSL (iOS)'
      : ((typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '')) ? 'WGS84 (Android)' : 'AUTO REL ΔZ'),
    fusionMode: '⚡ KALMAN FUSION',
    kf: new ElevationKalmanFilter(3.6)
  },

  // Live Navigation Metrics
  distanceToTarget: 0,
  bearingToTarget: 0,
  targetScreenAngle: 0,
  deltaNorth: 0,
  deltaEast: 0,
  isArrived: false,
  previouslyArrived: false,

  // Sound & FX
  soundEnabled: true,
  lastTickTime: 0
};

// Physics state for smooth anime needle dynamics
const physics = {
  angle: 0,
  velocity: 0,
  tension: 0.14,
  damping: 0.80,
  spinSpeed: 0,
  idleWobble: 0
};

// ============================================================================
// Safe DOM Elements Cache
// ============================================================================
let el = {};

function cacheElements() {
  const ids = [
    'nav-route-compass', 'nav-route-calibrate', 'view-compass', 'view-calibrate',
    'target-coords-text', 'hud-status-badge', 'lock-state-text', 'compass-wrapper',
    'needle-assembly', 'hero-card', 'lock-tag', 'val-distance-big', 'val-distance-unit',
    'margin-delta-text', 'margin-bar-fill', 'val-bearing', 'val-bearing-cardinal',
    'val-heading', 'val-margin-remaining', 'val-margin-status', 'val-current-coords',
    'val-gps-acc', 'val-delta-n', 'val-delta-e', 'val-vector-status', 'btn-sound-toggle',
    'sound-icon', 'btn-enable-sensors', 'btn-refresh-gps', 'btn-test-hold',
    'dest-college', 'dest-apt1', 'dest-apt2', 'dest-college1', 'dest-college2',
    'dest-college3', 'dest-college4', 'dest-saved-grid', 'btn-add-dest', 'btn-edit-target',
    'modal-target', 'btn-modal-close', 'btn-target-cancel', 'btn-target-save',
    'input-target-lat', 'input-target-lng', 'input-margin', 'input-margin-val',
    'modal-add-dest', 'btn-add-modal-close', 'input-add-name', 'input-add-coords',
    'add-dest-error', 'btn-clear-saved', 'btn-add-dest-cancel', 'btn-add-dest-save',
    // Sphere transformation elements
    'sphere-overlay', 'sphere-svg', 'sphere-mana-circle', 'sphere-liquid-rect',
    'sphere-wave-crest', 'sphere-outer-arc', 'sphere-val-pct', 'sphere-val-time',
    'sphere-val-status', 'hold-sphere-card', 'hold-icon', 'hold-title-text', 'hold-badge',
    'hold-bar-fill', 'hold-hint', 'hold-status-pct', 'banner-lock-heading', 'banner-lock-sub',
    'val-margin-threshold', 'diag-margin-title',
    // Z-Axis Floor elements
    'floor-card', 'floor-trend-icon', 'floor-trend-badge', 'val-floor-number',
    'val-floor-name', 'floor-base-tag', 'v-gauge-marker', 'val-rel-altitude', 'val-raw-altitude',
    'val-alt-acc', 'val-alt-datum', 'val-vert-speed', 'baro-readout', 'val-baro-pressure',
    'floor-fusion-badge', 'btn-anchor-1f', 'btn-floor-calibrate',
    'btn-floor-tune-toggle', 'floor-tuner-drawer', 'btn-tuner-close',
    'param-floor-height', 'disp-param-height', 'param-motion-gain',
    'disp-param-gain', 'param-filter-mode', 'btn-drawer-anchor-1f', 'btn-drawer-anchor-g'
  ];

  ids.forEach(id => {
    // Convert hyphenated id to camelCase for el map
    const camel = id.replace(/-([a-z])/g, g => g[1].toUpperCase());
    el[camel] = document.getElementById(id);
  });
}

// ============================================================================
// Geodesy Mathematics
// ============================================================================

/**
 * Calculates great-circle distance between two coordinates in meters (Haversine)
 */
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;

  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calculates initial forward azimuth (bearing) from source to destination in degrees (0-360)
 */
function calculateBearing(lat1, lon1, lat2, lon2) {
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;

  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) -
            Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);

  const initialBearing = Math.atan2(y, x) * 180 / Math.PI;
  return (initialBearing + 360) % 360;
}

/**
 * Converts degree angle to cardinal direction
 */
function getCardinalDirection(angle) {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(angle / 22.5) % 16;
  return directions[index];
}

// ============================================================================
// Web Audio Synthesizer (Sci-Fi / Anime HUD SFX)
// ============================================================================
class AnimeAudioEngine {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.ctx = new AudioContext();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playLockTone() {
    if (!state.soundEnabled || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1760, now + 0.08);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.35);
    } catch (e) {}
  }

  playSphereFanfare() {
    if (!state.soundEnabled || !this.ctx) return;
    try {
      const notes = [
        { freq: 523.25, time: 0.0, dur: 0.14 }, // C5
        { freq: 659.25, time: 0.12, dur: 0.14 }, // E5
        { freq: 783.99, time: 0.24, dur: 0.16 }, // G5
        { freq: 1046.50, time: 0.38, dur: 0.20 }, // C6
        { freq: 1318.51, time: 0.52, dur: 0.55 }  // E6 Radiant chime
      ];

      notes.forEach(n => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, this.ctx.currentTime + n.time);

        gain.gain.setValueAtTime(0.22, this.ctx.currentTime + n.time);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + n.time + n.dur);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(this.ctx.currentTime + n.time);
        osc.stop(this.ctx.currentTime + n.time + n.dur);
      });
    } catch (e) {}
  }

  playBlip() {
    if (!state.soundEnabled || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1200, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.04);

      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.04);
    } catch (e) {}
  }

  playFloorShift(isUp) {
    if (!state.soundEnabled || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      if (isUp) {
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.exponentialRampToValueAtTime(880.00, now + 0.16); // A5
      } else {
        osc.frequency.setValueAtTime(880.00, now); // A5
        osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.16); // D5
      }
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch (e) {}
  }
}

const audio = new AnimeAudioEngine();

// ============================================================================
// Anime Mana / Starlight Particle Canvas
// ============================================================================
class ManaCanvas {
  constructor(canvas) {
    if (!canvas || !canvas.getContext) return;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());

    for (let i = 0; i < 45; i++) {
      this.particles.push({
        x: Math.random() * (this.canvas.width || 400),
        y: Math.random() * (this.canvas.height || 600),
        r: Math.random() * 1.8 + 0.5,
        alpha: Math.random() * 0.8 + 0.2,
        speed: Math.random() * 0.4 + 0.1,
        color: Math.random() > 0.4 ? '#00f2fe' : '#ff007f'
      });
    }
  }

  resize() {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  render() {
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (let p of this.particles) {
      p.y -= p.speed;
      if (p.y < 0) {
        p.y = this.canvas.height;
        p.x = Math.random() * this.canvas.width;
      }

      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      this.ctx.fillStyle = p.color;
      this.ctx.globalAlpha = p.alpha;
      this.ctx.fill();
    }
    this.ctx.globalAlpha = 1.0;
  }
}

let mana = null;

// ============================================================================
// LocalStorage Saved Destinations Manager
// ============================================================================
function loadSavedDestinations() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SAVED_DESTINATIONS);
    if (!raw) {
      state.savedDestinations = [];
      return;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      state.savedDestinations = parsed.filter(d =>
        d && typeof d.id === 'string' && typeof d.name === 'string' &&
        typeof d.lat === 'number' && !isNaN(d.lat) &&
        typeof d.lng === 'number' && !isNaN(d.lng)
      );
    } else {
      state.savedDestinations = [];
    }
  } catch (e) {
    console.warn('Could not load saved destinations from localStorage:', e);
    state.savedDestinations = [];
  }
}

function persistSavedDestinations() {
  try {
    localStorage.setItem(STORAGE_KEYS.SAVED_DESTINATIONS, JSON.stringify(state.savedDestinations));
  } catch (e) {
    console.warn('Could not save destinations to localStorage:', e);
  }
}

function renderSavedDestinations() {
  const grid = el.destSavedGrid;
  if (!grid) return;

  grid.innerHTML = '';

  if (el.btnClearSaved) {
    el.btnClearSaved.style.display = state.savedDestinations.length > 0 ? 'inline-flex' : 'none';
  }

  if (state.savedDestinations.length === 0) {
    grid.style.display = 'none';
    return;
  }

  grid.style.display = 'grid';

  state.savedDestinations.forEach(dest => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dest-pill dest-pill-compact dest-pill-saved';
    if (state.activeDestId === dest.id) {
      btn.classList.add('active');
    }
    btn.setAttribute('data-dest', dest.id);
    btn.title = `${dest.name} (${dest.lat.toFixed(6)}, ${dest.lng.toFixed(6)})`;

    const icon = document.createElement('span');
    icon.className = 'dest-icon';
    icon.textContent = '📌';

    const meta = document.createElement('span');
    meta.className = 'dest-meta';

    const strong = document.createElement('strong');
    strong.textContent = dest.name;

    const small = document.createElement('small');
    small.textContent = `${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}`;

    meta.appendChild(strong);
    meta.appendChild(small);

    const removeBtn = document.createElement('span');
    removeBtn.className = 'dest-remove-btn';
    removeBtn.setAttribute('data-remove-dest', dest.id);
    removeBtn.setAttribute('role', 'button');
    removeBtn.setAttribute('aria-label', `Remove ${dest.name}`);
    removeBtn.title = `Remove ${dest.name}`;
    removeBtn.textContent = '✕';

    btn.appendChild(icon);
    btn.appendChild(meta);
    btn.appendChild(removeBtn);
    grid.appendChild(btn);
  });
}

/**
 * Parses one or more coordinate lines in formats like:
 * - "22.575905,88.427969"
 * - "22.575905, 88.427969"
 * - "Lab: 22.575905, 88.427969"
 * - "22.575905, 88.427969, Lab"
 */
function parseCoordinateEntries(rawText, namePrefix) {
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return { entries: [], error: 'Please enter at least one lat,lng coordinate.' };
  }

  const baseCount = state.savedDestinations.length;
  const cleanPrefix = (namePrefix || '').trim();
  const entries = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let inlineName = null;
    let coordPart = line;

    // Support optional "Name: lat,lng"
    const colonIdx = line.indexOf(':');
    if (colonIdx !== -1) {
      inlineName = line.slice(0, colonIdx).trim();
      coordPart = line.slice(colonIdx + 1).trim();
    }

    // Split by comma (or whitespace if no comma)
    const parts = coordPart.includes(',')
      ? coordPart.split(',').map(p => p.trim()).filter(Boolean)
      : coordPart.split(/\s+/).map(p => p.trim()).filter(Boolean);

    if (parts.length < 2) {
      return { entries: [], error: `Line ${i + 1} is invalid ("${line}"). Expected format: lat,lng` };
    }

    const lat = parseFloat(parts[0]);
    const lng = parseFloat(parts[1]);

    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { entries: [], error: `Line ${i + 1} has out-of-range coordinates ("${line}").` };
    }

    if (!inlineName && parts.length >= 3) {
      inlineName = parts.slice(2).join(' ').trim();
    }

    let finalName;
    if (inlineName) {
      finalName = inlineName;
    } else if (cleanPrefix) {
      finalName = lines.length > 1 ? `${cleanPrefix} ${i + 1}` : cleanPrefix;
    } else {
      finalName = `Saved ${baseCount + i + 1}`;
    }

    entries.push({
      id: `saved_${Date.now()}_${i}_${Math.floor(Math.random() * 1000)}`,
      name: finalName,
      lat,
      lng
    });
  }

  return { entries, error: null };
}

function removeSavedDestination(destId) {
  const idx = state.savedDestinations.findIndex(d => d.id === destId);
  if (idx === -1) return;

  state.savedDestinations.splice(idx, 1);
  persistSavedDestinations();
  renderSavedDestinations();

  audio.init();
  audio.playBlip();

  if (state.activeDestId === destId) {
    if (state.savedDestinations.length > 0) {
      selectDestination(state.savedDestinations[0].id);
    } else {
      selectDestination('apt_2');
    }
  }
}

// ============================================================================
// Destination Switching Logic
// ============================================================================
function selectDestination(destKey) {
  const dest = DESTINATIONS[destKey] || state.savedDestinations.find(d => d.id === destKey);
  if (!dest) return;

  state.activeDestId = destKey;
  state.targetName = dest.name;
  state.targetLat = dest.lat;
  state.targetLng = dest.lng;

  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_DEST, destKey);
  } catch (e) {}

  // Reset sphere hold state when switching targets
  state.holdSeconds = 0.0;
  state.isSphereComplete = false;
  if (el.compassWrapper) el.compassWrapper.classList.remove('sphere-complete', 'charging-sphere');
  if (el.sphereManaCircle) el.sphereManaCircle.setAttribute('fill', 'url(#sphere-grad-active)');
  if (el.bannerLockHeading) el.bannerLockHeading.textContent = "TARGET GEO-LOCKED!";
  if (el.bannerLockSub) el.bannerLockSub.textContent = `WITHIN ${state.errorMarginMeters}-METER MARGIN`;

  // Update active pill UI
  document.querySelectorAll('.dest-pill').forEach(pill => {
    if (pill.getAttribute('data-dest') === destKey) {
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  });

  // Update header text
  if (el.targetCoordsText) {
    el.targetCoordsText.textContent = `${dest.name} (${dest.lat.toFixed(6)}° N, ${dest.lng.toFixed(6)}° E)`;
  }

  // Recalculate
  audio.init();
  audio.playBlip();
  updateTelemetry();
}

/**
 * Updates the active Geo-Lock error margin (2m - 20m) across all HUD elements and telemetry
 */
function setErrorMargin(meters, playSound = true) {
  const val = parseFloat(meters);
  if (isNaN(val) || val <= 0) return;

  state.errorMarginMeters = val;

  // Highlight matching margin quick pill
  document.querySelectorAll('.margin-pill').forEach(pill => {
    const m = parseFloat(pill.getAttribute('data-margin'));
    pill.classList.toggle('active', m === val);
  });

  // Sync modal slider
  if (el.inputMargin) el.inputMargin.value = val;
  if (el.inputMarginVal) el.inputMarginVal.textContent = `${val} m`;

  renderMarginLabels();

  if (playSound) {
    audio.init();
    audio.playBlip();
  }

  updateTelemetry();
}

/**
 * Keeps all margin-dependent UI labels synced with state.errorMarginMeters
 */
function renderMarginLabels() {
  const m = state.errorMarginMeters;
  if (el.holdTitleText) el.holdTitleText.textContent = `${m}m ANCHOR SPHERE // 15s HOLD`;
  if (el.valMarginThreshold) el.valMarginThreshold.textContent = `MARGIN: ±${m.toFixed(1)}m`;
  if (el.diagMarginTitle) el.diagMarginTitle.textContent = `DIST TO ${m}m LOCK`;
  if (el.bannerLockSub && !state.isSphereComplete) {
    el.bannerLockSub.textContent = `WITHIN ${m}-METER MARGIN`;
  }
  if (!state.hasGpsFix && el.holdHint && !state.isSphereComplete && !state.isSimulatingHold) {
    el.holdHint.textContent = `Walk within ${m}m circle to begin 15s sphere fill`;
  }
}

// ============================================================================
// Continuous Telemetry Calculation & UI Updates
// ============================================================================
function updateTelemetry() {
  // If GPS is not acquired yet, show searching state
  if (!state.hasGpsFix || state.currentLat === null) {
    if (el.valDistanceBig) el.valDistanceBig.textContent = "WAITING";
    if (el.valDistanceUnit) el.valDistanceUnit.textContent = "FOR GPS";
    if (el.marginDeltaText) el.marginDeltaText.textContent = "Acquiring real device satellite fix...";
    if (el.valMarginRemaining) el.valMarginRemaining.textContent = "--";
    if (el.valMarginStatus) el.valMarginStatus.textContent = "NO FIX";
    if (el.valBearing) el.valBearing.textContent = "--°";
    if (el.valBearingCardinal) el.valBearingCardinal.textContent = "--";
    if (el.valCurrentCoords) el.valCurrentCoords.innerHTML = "Acquiring satellites...<br>Please enable GPS";
    if (el.valDeltaN) el.valDeltaN.textContent = "--";
    if (el.valDeltaE) el.valDeltaE.textContent = "--";
    if (el.valVectorStatus) el.valVectorStatus.textContent = "ACQUIRING";
    return;
  }

  // 1. Distance Remaining to location (meters)
  state.distanceToTarget = calculateDistance(
    state.currentLat, state.currentLng,
    state.targetLat, state.targetLng
  );

  // 2. Forward Bearing to target (degrees 0-360)
  state.bearingToTarget = calculateBearing(
    state.currentLat, state.currentLng,
    state.targetLat, state.targetLng
  );

  // 3. Screen Angle relative to device facing
  state.targetScreenAngle = (state.bearingToTarget - state.heading + 360) % 360;

  // 4. Position Deltas (in meters)
  state.deltaNorth = (state.targetLat - state.currentLat) * 111320;
  state.deltaEast = (state.targetLng - state.currentLng) * 111320 * Math.cos(state.currentLat * Math.PI / 180);

  // 5. Geo-Lock Error Margin Check (<= 10.0m)
  state.isArrived = state.distanceToTarget <= state.errorMarginMeters;

  // 6. Handle Geo-Lock transitions
  if (state.isArrived && !state.previouslyArrived) {
    onGeoLockAcquired();
  } else if (!state.isArrived && state.previouslyArrived) {
    onGeoLockLost();
  }
  state.previouslyArrived = state.isArrived;

  // 7. Render live dashboard
  renderDashboard();
}

function onGeoLockAcquired() {
  audio.init();
  audio.playLockTone();

  if (el.compassWrapper) el.compassWrapper.classList.add('locked');
  if (el.heroCard) el.heroCard.classList.add('in-range');
  if (el.hudStatusBadge) el.hudStatusBadge.classList.add('locked');
  if (el.lockStateText) el.lockStateText.textContent = `LOCKED [${state.errorMarginMeters}m] // ${state.targetName}`;
  if (el.lockTag) el.lockTag.textContent = "GEO-LOCKED";
}

function onGeoLockLost() {
  if (el.compassWrapper) el.compassWrapper.classList.remove('locked');
  if (el.heroCard) el.heroCard.classList.remove('in-range');
  if (el.hudStatusBadge) el.hudStatusBadge.classList.remove('locked');
  if (el.lockStateText) el.lockStateText.textContent = `TRACKING // ${state.targetName}`;
  if (el.lockTag) el.lockTag.textContent = "TRACKING";
}

function renderDashboard() {
  const dist = state.distanceToTarget;
  const margin = state.errorMarginMeters;
  const deltaFromMargin = dist - margin;

  // Big Distance Remaining Readout
  if (el.valDistanceBig) {
    if (dist < 1000) {
      el.valDistanceBig.textContent = dist.toFixed(1);
      if (el.valDistanceUnit) el.valDistanceUnit.textContent = "METERS";
    } else {
      el.valDistanceBig.textContent = (dist / 1000).toFixed(2);
      if (el.valDistanceUnit) el.valDistanceUnit.textContent = "KILOMETERS";
    }
  }

  // Margin delta readout (distance remaining to enter the configured error margin)
  if (state.isArrived) {
    const insideDepth = (margin - dist).toFixed(1);
    if (el.lockStateText) el.lockStateText.textContent = `LOCKED [${margin}m] // ${state.targetName}`;
    if (el.marginDeltaText) el.marginDeltaText.textContent = `LOCKED: ${insideDepth}m deep inside margin`;
    if (el.valMarginRemaining) el.valMarginRemaining.textContent = `-${insideDepth}`;
    if (el.valMarginStatus) el.valMarginStatus.textContent = `INSIDE ${margin}m ZONE`;
  } else {
    if (el.marginDeltaText) el.marginDeltaText.textContent = `${deltaFromMargin.toFixed(1)}m outside ${margin}m margin`;
    if (el.valMarginRemaining) el.valMarginRemaining.textContent = `+${deltaFromMargin.toFixed(1)}`;
    if (el.valMarginStatus) el.valMarginStatus.textContent = "APPROACHING";
  }

  // Margin Progress Bar Fill
  const proximityRatio = Math.max(0, Math.min(1, 1 - (dist / (margin * 3.5))));
  if (el.marginBarFill) el.marginBarFill.style.width = `${(proximityRatio * 100).toFixed(1)}%`;

  // Bearing & Facing
  if (el.valBearing) el.valBearing.textContent = `${Math.round(state.bearingToTarget)}°`;
  if (el.valBearingCardinal) el.valBearingCardinal.textContent = getCardinalDirection(state.bearingToTarget);
  if (el.valHeading) el.valHeading.textContent = `${Math.round(state.heading).toString().padStart(3, '0')}° (${getCardinalDirection(state.heading)})`;

  // Coordinates
  if (el.valCurrentCoords && state.currentLat !== null) {
    el.valCurrentCoords.innerHTML = `${state.currentLat.toFixed(6)}° N<br>${state.currentLng.toFixed(6)}° E`;
  }

  // Delta offsets
  const signN = state.deltaNorth >= 0 ? '+' : '';
  const signE = state.deltaEast >= 0 ? '+' : '';
  if (el.valDeltaN) el.valDeltaN.textContent = `${signN}${state.deltaNorth.toFixed(1)} m`;
  if (el.valDeltaE) el.valDeltaE.textContent = `${signE}${state.deltaEast.toFixed(1)} m`;

  // GPS Accuracy
  if (el.valGpsAcc) el.valGpsAcc.textContent = `±${state.gpsAccuracy ? state.gpsAccuracy.toFixed(1) : 0}m`;
  if (el.valVectorStatus) el.valVectorStatus.textContent = "LIVE GPS";

  // Z-Axis Elevation & Floor Telemetry
  renderFloorTelemetry();
}

/**
 * Returns formatted short and long labels for a given floor number
 */
function getFloorLabel(floorNum) {
  if (floorNum === 0) return { short: 'G', full: 'GROUND FLOOR' };
  if (floorNum === 1) return { short: '1F', full: '1ST FLOOR' };
  if (floorNum === 2) return { short: '2F', full: '2ND FLOOR' };
  if (floorNum === 3) return { short: '3F', full: '3RD FLOOR' };
  if (floorNum > 3) return { short: `${floorNum}F`, full: `${floorNum}TH FLOOR` };
  if (floorNum === -1) return { short: 'B1', full: 'BASEMENT 1' };
  if (floorNum === -2) return { short: 'B2', full: 'BASEMENT 2' };
  return { short: `B${Math.abs(floorNum)}`, full: `BASEMENT ${Math.abs(floorNum)}` };
}

/**
 * Renders Z-Axis Elevation, Floor number, Vertical Gauge, and Trend
 */
function renderFloorTelemetry() {
  const fs = state.floorState;
  const floorInfo = getFloorLabel(fs.currentFloor);

  if (el.valFloorNumber) el.valFloorNumber.textContent = floorInfo.short;
  if (el.valFloorName) el.valFloorName.textContent = floorInfo.full;

  // Anchor baseline status tag
  if (el.floorBaseTag) {
    if (fs.startingFloor === 1) {
      el.floorBaseTag.textContent = "ANCHORED: 1ST FLOOR";
    } else if (fs.startingFloor === 0) {
      el.floorBaseTag.textContent = "ANCHORED: GROUND FLOOR";
    } else {
      el.floorBaseTag.textContent = `ANCHORED: ${fs.startingFloor}F`;
    }
  }

  // Quick button active states
  if (el.btnAnchor1f) {
    el.btnAnchor1f.classList.toggle('active', fs.startingFloor === 1);
  }
  if (el.btnFloorCalibrate) {
    el.btnFloorCalibrate.classList.toggle('active', fs.startingFloor === 0);
  }

  // Relative altitude (e.g. +3.0 m, -6.0 m)
  if (el.valRelAltitude) {
    const sign = fs.relativeAltitude >= 0 ? '+' : '';
    el.valRelAltitude.textContent = `${sign}${fs.relativeAltitude.toFixed(1)} m`;
  }

  // Raw altitude, datum & vertical accuracy
  if (el.valRawAltitude) {
    el.valRawAltitude.textContent = fs.rawAltitude !== null ? `${fs.rawAltitude.toFixed(1)} m` : '-- m';
  }
  if (el.valAltAcc) {
    if (fs.altitudeAccuracy !== null) {
      el.valAltAcc.textContent = `${fs.altitudeAccuracy.toFixed(1)}m${fs.altitudeReportedAcc ? '' : ' est'}`;
    } else {
      el.valAltAcc.textContent = '--';
    }
  }
  if (el.valAltDatum) {
    el.valAltDatum.textContent = fs.datumLabel;
  }

  // Vertical trend indicator (badge & icon)
  if (el.floorTrendBadge) {
    el.floorTrendBadge.className = 'floor-trend-badge';
    if (fs.verticalTrend === 'ASCENDING') {
      el.floorTrendBadge.classList.add('ascending');
      el.floorTrendBadge.textContent = '▲ ASCENDING';
      if (el.floorTrendIcon) el.floorTrendIcon.textContent = '🔼';
    } else if (fs.verticalTrend === 'DESCENDING') {
      el.floorTrendBadge.classList.add('descending');
      el.floorTrendBadge.textContent = '▼ DESCENDING';
      if (el.floorTrendIcon) el.floorTrendIcon.textContent = '🔽';
    } else {
      el.floorTrendBadge.textContent = 'LEVEL STABLE';
      if (el.floorTrendIcon) el.floorTrendIcon.textContent = '🏢';
    }
  }

  // Vertical gauge marker
  // Baseline is middle (50%). Range is ±20 meters (covers Basement through 5F+ at 3.6m/floor)
  if (el.vGaugeMarker) {
    const clampedRel = Math.max(-20, Math.min(20, fs.relativeAltitude));
    // -20m -> 5%, 0m -> 50%, +20m -> 95%
    const pct = 50 + (clampedRel / 20) * 45;
    el.vGaugeMarker.style.bottom = `${pct.toFixed(1)}%`;
  }

  // Vertical speed
  if (el.valVertSpeed) {
    const v = fs.verticalVelocity;
    const signV = v >= 0 ? '+' : '';
    el.valVertSpeed.textContent = `${signV}${v.toFixed(1)} m/s`;
  }

  // Fusion badge
  if (el.floorFusionBadge) {
    el.floorFusionBadge.textContent = fs.fusionMode;
  }

  // Barometer readout if supported and reporting
  if (fs.baroPressure !== null) {
    if (el.baroReadout) el.baroReadout.style.display = 'inline';
    if (el.valBaroPressure) el.valBaroPressure.textContent = `${fs.baroPressure.toFixed(1)} hPa`;
  }
}

// ============================================================================
// Animation Loop (60 FPS) + 15-Second Hold Fill Sphere Engine
// ============================================================================
function animationFrame(time) {
  // Delta time in seconds
  const dt = state.lastFrameTimestamp ? Math.min(0.1, (time - state.lastFrameTimestamp) / 1000) : 0.016;
  state.lastFrameTimestamp = time;

  // --------------------------------------------------------------------------
  // 15-SECOND HOLD FILL SPHERE MECHANICS
  // Active when: Real GPS <= 10m OR user clicked TEST HOLD
  // --------------------------------------------------------------------------
  const isInsideHoldZone = state.isArrived || state.isSimulatingHold;

  if (isInsideHoldZone) {
    if (!state.isSphereComplete) {
      state.holdSeconds = Math.min(state.holdRequiredSeconds, state.holdSeconds + dt);
      if (state.holdSeconds >= state.holdRequiredSeconds) {
        state.isSphereComplete = true;
        audio.init();
        audio.playSphereFanfare();

        // Solidify sphere to celestial gold!
        if (el.sphereManaCircle) el.sphereManaCircle.setAttribute('fill', 'url(#sphere-grad-solid)');
        if (el.compassWrapper) el.compassWrapper.classList.add('sphere-complete');
        if (el.bannerLockHeading) el.bannerLockHeading.textContent = "✨ 100% SPHERE ANCHORED!";
        if (el.bannerLockSub) el.bannerLockSub.textContent = "LOCATION SECURED (15s COMPLETED)";
      }
    }
  } else {
    // Outside 10m: smoothly decay if not complete
    if (!state.isSphereComplete) {
      state.holdSeconds = Math.max(0, state.holdSeconds - dt * 2.0);
    }
  }

  // Progress 0.0 to 1.0
  const p = Math.min(1.0, state.holdSeconds / state.holdRequiredSeconds);

  // Toggle classes on the compass container
  if (el.compassWrapper) {
    if (p > 0 || isInsideHoldZone) {
      el.compassWrapper.classList.add('charging-sphere');
    } else {
      el.compassWrapper.classList.remove('charging-sphere');
    }
  }

  // Liquid level rising from y = 300 down to y = 0
  if (el.sphereLiquidRect) {
    const liquidH = 300 * p;
    const liquidY = 300 - liquidH;
    el.sphereLiquidRect.setAttribute('y', liquidY.toFixed(1));
    el.sphereLiquidRect.setAttribute('height', liquidH.toFixed(1));
    if (el.sphereWaveCrest) {
      el.sphereWaveCrest.setAttribute('y1', liquidY.toFixed(1));
      el.sphereWaveCrest.setAttribute('y2', liquidY.toFixed(1));
    }
  }

  // Circular outer arc stroke-dashoffset (circumference = 854.5)
  if (el.sphereOuterArc) {
    el.sphereOuterArc.setAttribute('stroke-dashoffset', (854.5 * (1 - p)).toFixed(1));
  }

  // Center sphere text
  if (el.sphereValPct) el.sphereValPct.textContent = `${Math.round(p * 100)}%`;
  if (el.sphereValTime) {
    el.sphereValTime.textContent = state.isSphereComplete
      ? "15.0s / 15.0s"
      : `${state.holdSeconds.toFixed(1)}s / 15.0s`;
  }
  if (el.sphereValStatus) {
    if (state.isSphereComplete) {
      el.sphereValStatus.textContent = "✨ ANCHORED ✨";
    } else if (isInsideHoldZone) {
      el.sphereValStatus.textContent = "CHARGING SPHERE";
    } else {
      el.sphereValStatus.textContent = `HOLD IN ${state.errorMarginMeters}m ZONE`;
    }
  }

  // Telemetry hold card updates
  if (el.holdBadge) el.holdBadge.textContent = `${state.holdSeconds.toFixed(1)}s / 15.0s`;
  if (el.holdBarFill) el.holdBarFill.style.width = `${(p * 100).toFixed(1)}%`;
  if (el.holdStatusPct) el.holdStatusPct.textContent = `${Math.round(p * 100)}%`;

  if (el.holdSphereCard) {
    if (state.isSphereComplete) {
      el.holdSphereCard.classList.remove('charging');
      el.holdSphereCard.classList.add('complete');
      if (el.holdIcon) el.holdIcon.textContent = "✨";
      if (el.holdHint) el.holdHint.textContent = "100% FILLED! Aether Sphere fully anchored and locked!";
    } else if (isInsideHoldZone) {
      el.holdSphereCard.classList.add('charging');
      el.holdSphereCard.classList.remove('complete');
      if (el.holdIcon) el.holdIcon.textContent = "⚡";
      const rem = Math.max(0, 15.0 - state.holdSeconds).toFixed(1);
      if (el.holdHint) el.holdHint.textContent = `HOLD POSITION: ${rem}s remaining to solidify sphere`;
    } else {
      el.holdSphereCard.classList.remove('charging', 'complete');
      if (el.holdIcon) el.holdIcon.textContent = "⏳";
      if (el.holdHint) el.holdHint.textContent = `Walk within ${state.errorMarginMeters}m circle to begin 15s sphere fill`;
    }
  }

  // Needle fades into the glowing sphere as it fills up
  if (el.needleAssembly) {
    el.needleAssembly.setAttribute('opacity', Math.max(0, 1 - p * 1.3).toFixed(2));
  }

  // --------------------------------------------------------------------------
  // Needle Physics & Rotation
  // --------------------------------------------------------------------------
  let desiredAngle = state.targetScreenAngle;

  if (state.isSphereComplete) {
    physics.spinSpeed = (physics.spinSpeed + 0.02) % (Math.PI * 2);
    desiredAngle += Math.sin(physics.spinSpeed * 2) * 2;
  } else if (state.isArrived) {
    physics.spinSpeed = (physics.spinSpeed + 0.04) % (Math.PI * 2);
    desiredAngle += Math.sin(physics.spinSpeed * 4) * 3;
  } else if (state.hasGpsFix) {
    desiredAngle += Math.sin(time * 0.003) * 0.5;
  } else {
    desiredAngle = (time * 0.05) % 360;
  }

  let diff = (desiredAngle - physics.angle + 540) % 360 - 180;
  physics.velocity += diff * physics.tension;
  physics.velocity *= physics.damping;
  physics.angle += physics.velocity;

  // Center SVG Needle Transform
  if (el.needleAssembly) {
    el.needleAssembly.setAttribute('transform', `translate(200, 200) rotate(${physics.angle.toFixed(2)})`);
  }

  // Render anime particles
  if (mana) mana.render();

  requestAnimationFrame(animationFrame);
}

// ============================================================================
// Real Hardware Geolocation & Device Orientation
// ============================================================================
let watchId = null;

function initRealGeolocation() {
  if (!navigator.geolocation) {
    if (el.lockStateText) el.lockStateText.textContent = "GPS NOT SUPPORTED";
    alert("Geolocation is not supported by your browser/device.");
    return;
  }

  if (el.lockStateText) el.lockStateText.textContent = "SEEKING GPS FIX...";

  // 1. Immediate one-shot fix
  navigator.geolocation.getCurrentPosition(
    onGpsSuccess,
    onGpsError,
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );

  // 2. Continuous watch
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }

  watchId = navigator.geolocation.watchPosition(
    onGpsSuccess,
    onGpsError,
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
  );
}

/**
 * Computes statistical median of a numeric array without mutating input.
 */
function computeMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Shared dynamic floor classifier with proportional hysteresis.
 * Called from both GPS altitude updates (so iOS Safari works before IMU permission)
 * and high-rate DeviceMotion fusion updates.
 */
function updateFloorFromElevation(fusedRelAlt, aUp = 0) {
  const fs = state.floorState;
  fs.relativeAltitude = fusedRelAlt;

  // Dynamic vertical trend
  if (fs.verticalVelocity > 0.15 || aUp > 0.3) {
    fs.verticalTrend = 'ASCENDING';
  } else if (fs.verticalVelocity < -0.15 || aUp < -0.3) {
    fs.verticalTrend = 'DESCENDING';
  } else {
    fs.verticalTrend = 'STABLE';
  }

  // Floor calculation with proportional hysteresis (~56% of floor height, e.g. ±2.02m at 3.6m/floor)
  const curF = fs.currentFloor;
  const floorHeight = fs.floorHeightMeters || 3.6;
  const hysteresis = Math.max(1.5, floorHeight * 0.56);

  let targetF = curF;
  if (fusedRelAlt >= (curF * floorHeight + hysteresis) || fusedRelAlt <= (curF * floorHeight - hysteresis)) {
    targetF = Math.round(fusedRelAlt / floorHeight);
  }

  if (targetF !== fs.currentFloor) {
    const isUp = targetF > fs.currentFloor;
    fs.prevFloor = fs.currentFloor;
    fs.currentFloor = targetF;

    if (typeof audio !== 'undefined' && audio) {
      audio.init();
      audio.playFloorShift(isUp);
    }

    if (el.valFloorNumber) {
      el.valFloorNumber.classList.remove('floor-shifted');
      void el.valFloorNumber.offsetWidth; // Force reflow
      el.valFloorNumber.classList.add('floor-shifted');
    }
  }

  renderFloorTelemetry();
}

/**
 * Processes a raw GPS altitude fix across Android (WGS84, null altAcc) and iOS (MSL,
 * per-device 6m-15m cold offset), using median outlier gating + initial multi-fix stabilization.
 */
function processGpsAltitudeSample(rawAlt, reportedAltAcc, horizAcc, nowMs = Date.now()) {
  if (rawAlt === null || rawAlt === undefined || isNaN(rawAlt)) return;

  const fs = state.floorState;
  fs.rawAltitude = rawAlt;

  const hasNativeAltAcc = reportedAltAcc !== null && reportedAltAcc !== undefined && !isNaN(reportedAltAcc) && reportedAltAcc > 0;
  fs.altitudeReportedAcc = hasNativeAltAcc;
  // iOS reports vertical altitudeAccuracy natively; Android Chrome leaves it null, so scale conservatively from horizontal gpsAccuracy
  const effectiveAltAcc = hasNativeAltAcc
    ? Math.max(2.5, reportedAltAcc)
    : Math.max(3.5, (horizAcc || 8.0) * 0.45);
  fs.altitudeAccuracy = effectiveAltAcc;

  // Reject transient multipath glitches (e.g. single-sample -13.8m -> -24.5m jump) unless sustained for 3 consecutive fixes
  const spikeLimit = Math.max(5.5, (fs.floorHeightMeters || 3.6) * 1.5);
  if (fs.gpsAltHistory.length >= 3) {
    const prevMed = computeMedian(fs.gpsAltHistory);
    if (Math.abs(rawAlt - prevMed) > spikeLimit) {
      fs.outlierStreak++;
      if (fs.outlierStreak < 3) {
        renderFloorTelemetry();
        return;
      }
      // 3 consecutive fixes agree on a sustained jump (e.g. fast elevator): reset rolling window to new level
      fs.gpsAltHistory = [];
      fs.smoothedGpsAltitude = null;
    }
  }
  fs.outlierStreak = 0;

  // Update 5-sample median window
  fs.gpsAltHistory.push(rawAlt);
  if (fs.gpsAltHistory.length > 5) fs.gpsAltHistory.shift();
  const windowMedian = computeMedian(fs.gpsAltHistory);

  const prevSmoothed = fs.smoothedGpsAltitude;
  if (fs.smoothedGpsAltitude === null) {
    fs.smoothedGpsAltitude = windowMedian;
  } else {
    fs.smoothedGpsAltitude = 0.65 * fs.smoothedGpsAltitude + 0.35 * windowMedian;
  }

  // Stabilize initial per-device baseline over first 4 fixes (handles iOS cold 6m..15m bias & WGS84 vs MSL offsets)
  if (!fs.manualAnchor && !fs.baselineStabilized) {
    fs.baselineSamples.push(windowMedian);
    const baseMed = computeMedian(fs.baselineSamples);
    const targetRelZ = fs.floorHeightMeters * fs.startingFloor;
    fs.baselineAltitude = baseMed - targetRelZ;
    if (fs.kf) fs.kf.reset(targetRelZ);
    fs.inertialZ = targetRelZ;
    if (fs.baselineSamples.length >= 4) {
      fs.baselineStabilized = true;
    }
  } else if (fs.baselineAltitude === null) {
    fs.baselineAltitude = fs.smoothedGpsAltitude - (fs.floorHeightMeters * fs.startingFloor);
  }

  // GPS-only process noise & vertical velocity fallback when DeviceMotion is inactive (e.g. iOS before granting motion permission)
  const imuInactive = !fs.lastMotionTimestamp || (nowMs - fs.lastMotionTimestamp > 1500);
  if (imuInactive && fs.lastGpsAltTime !== null) {
    const dtSec = Math.max(0.5, (nowMs - fs.lastGpsAltTime) / 1000);
    if (fs.kf) {
      fs.kf.p11 = Math.min(4.0, fs.kf.p11 + Math.min(2.5, dtSec * 0.65));
    }
    if (prevSmoothed !== null && dtSec <= 10) {
      fs.verticalVelocity = Math.max(-3.0, Math.min(3.0, (fs.smoothedGpsAltitude - prevSmoothed) / dtSec));
    }
  }
  fs.lastGpsAltTime = nowMs;

  // Kalman measurement update & immediate floor evaluation (works on both iOS & Android even without IMU)
  const measuredRelZ = fs.smoothedGpsAltitude - fs.baselineAltitude;
  if (fs.kf && fs.filterMode !== 'raw') {
    fs.kf.update(measuredRelZ, effectiveAltAcc);
  }

  if (imuInactive || fs.filterMode === 'raw') {
    const fusedRel = (fs.kf && fs.filterMode !== 'raw') ? fs.kf.z : measuredRelZ;
    fs.fusionMode = fs.filterMode === 'raw' ? '🛰️ GPS ALTITUDE' : '🛰️ GPS + KALMAN ΔZ';
    updateFloorFromElevation(fusedRel, 0);
  }
}

function onGpsSuccess(position) {
  state.hasGpsFix = true;
  state.currentLat = position.coords.latitude;
  state.currentLng = position.coords.longitude;
  state.gpsAccuracy = position.coords.accuracy || 3.0;

  if (position.coords.heading !== null && !isNaN(position.coords.heading) && position.coords.heading >= 0) {
    state.heading = position.coords.heading;
  }

  // Z-Axis Elevation & cross-device datum-agnostic Kalman Floor fusion
  processGpsAltitudeSample(
    position.coords.altitude,
    position.coords.altitudeAccuracy,
    state.gpsAccuracy
  );

  if (!state.isArrived && el.lockStateText) {
    el.lockStateText.textContent = `GPS LOCKED (±${Math.round(state.gpsAccuracy)}m)`;
  }

  updateTelemetry();
}

/**
 * Anchors current physical altitude and sets a designated floor as baseline reference
 * @param {number} targetFloor - 1 for 1st Floor, 0 for Ground Floor, etc.
 */
function anchorToFloor(targetFloor = 1) {
  if (typeof audio !== 'undefined' && audio) {
    audio.init();
    audio.playLockTone();
  }

  const fs = state.floorState;
  fs.startingFloor = targetFloor;
  fs.currentFloor = targetFloor;
  fs.prevFloor = targetFloor;
  fs.manualAnchor = true;
  fs.baselineStabilized = true;
  fs.outlierStreak = 0;

  // Expected relative altitude for targetFloor (e.g. 1F = +3.6m, G = 0.0m)
  const targetRelZ = targetFloor * fs.floorHeightMeters;
  fs.relativeAltitude = targetRelZ;
  fs.inertialZ = targetRelZ;

  if (fs.kf) {
    fs.kf.reset(targetRelZ);
  }

  // Anchor GPS baseline altitude
  const currentAlt = fs.smoothedGpsAltitude !== null ? fs.smoothedGpsAltitude : fs.rawAltitude;
  if (currentAlt !== null) {
    fs.baselineAltitude = currentAlt - targetRelZ;
  }

  // Anchor Barometer baseline pressure
  if (fs.baroPressure !== null) {
    fs.baselineBaro = fs.baroPressure + (targetRelZ / 8.43);
  }

  fs.verticalTrend = 'STABLE';
  renderFloorTelemetry();
}

function onGpsError(error) {
  console.warn("GPS Position Error:", error.code, error.message);
  if (!state.hasGpsFix && el.lockStateText) {
    if (error.code === 1) {
      el.lockStateText.textContent = "GPS PERMISSION DENIED";
    } else {
      el.lockStateText.textContent = "GPS WEAK SIGNAL";
    }
  }
}

/**
 * Continuous high-frequency GPS poller ensuring Android Fused Location Provider stays active
 */
function startGpsPolling() {
  if (navigator.geolocation) {
    setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        onGpsSuccess,
        err => console.log("GPS poll notice:", err ? err.code : ''),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 6000 }
      );
    }, 2500);
  }
}

// Device orientation sensor (Compass heading)
function handleOrientation(event) {
  let compassHeading = null;

  if (event.webkitCompassHeading !== undefined) {
    compassHeading = event.webkitCompassHeading;
  } else if (event.absolute === true || event.alpha !== null) {
    compassHeading = 360 - event.alpha;
  }

  if (compassHeading !== null && !isNaN(compassHeading)) {
    state.hasOrientation = true;
    state.heading = (compassHeading + 360) % 360;
    updateTelemetry();
  }
}

/**
 * Real-time Device Motion handler for vertical inertial Z-axis tracking
 * Fuses vertical linear acceleration with step-detection and barometer/GPS via Kalman filter
 */
function handleDeviceMotion(event) {
  const fs = state.floorState;
  const now = performance.now();
  const dt = fs.lastMotionTimestamp ? Math.min(0.1, (now - fs.lastMotionTimestamp) / 1000) : 0.02;
  fs.lastMotionTimestamp = now;

  // 1. Estimate gravity vector using low-pass filter
  const accWithG = event.accelerationIncludingGravity;
  if (!accWithG || accWithG.x === null) return;

  const alpha = 0.92;
  fs.gravityLP.x = alpha * fs.gravityLP.x + (1 - alpha) * accWithG.x;
  fs.gravityLP.y = alpha * fs.gravityLP.y + (1 - alpha) * accWithG.y;
  fs.gravityLP.z = alpha * fs.gravityLP.z + (1 - alpha) * accWithG.z;

  const gMag = Math.sqrt(
    fs.gravityLP.x * fs.gravityLP.x +
    fs.gravityLP.y * fs.gravityLP.y +
    fs.gravityLP.z * fs.gravityLP.z
  );
  if (gMag < 0.1) return;

  // Normalized gravity unit vector (pointing downwards toward Earth center)
  const gxNorm = fs.gravityLP.x / gMag;
  const gyNorm = fs.gravityLP.y / gMag;
  const gzNorm = fs.gravityLP.z / gMag;

  // 2. Extract linear acceleration
  let linX, linY, linZ;
  if (event.acceleration && event.acceleration.x !== null && Math.abs(event.acceleration.x) > 0.001) {
    linX = event.acceleration.x;
    linY = event.acceleration.y;
    linZ = event.acceleration.z;
  } else {
    // High-pass filter subtraction
    linX = accWithG.x - fs.gravityLP.x;
    linY = accWithG.y - fs.gravityLP.y;
    linZ = accWithG.z - fs.gravityLP.z;
  }

  // 3. Vertical acceleration along gravity (pointing UP = opposite gravity) with motion gain
  let aUp = -(linX * gxNorm + linY * gyNorm + linZ * gzNorm) * fs.motionGain;

  // Deadzone filter for sensor jitter
  if (Math.abs(aUp) < 0.08) aUp = 0;

  // 4. Update Kalman filter or velocity integration
  if (fs.kf && fs.filterMode === 'high') {
    fs.kf.predict(aUp, dt);
    fs.verticalVelocity = fs.kf.v;
  } else {
    fs.verticalVelocity = (fs.verticalVelocity + aUp * dt) * 0.96;
  }

  // 5. Stair climbing and step detection with motion gain parameter
  const timeSinceLastStep = (now - fs.lastStepTime) / 1000;
  if (timeSinceLastStep > 0.30 && timeSinceLastStep < 1.3) {
    if (aUp > 0.38 && fs.verticalVelocity > 0.10) {
      // Step Up detected!
      const stepBoost = 0.19 * fs.motionGain;
      fs.inertialZ += stepBoost;
      if (fs.kf) fs.kf.z += stepBoost;
      fs.stepCount++;
      fs.lastStepTime = now;
    } else if (aUp < -0.38 && fs.verticalVelocity < -0.10) {
      // Step Down detected!
      const stepBoost = 0.19 * fs.motionGain;
      fs.inertialZ -= stepBoost;
      if (fs.kf) fs.kf.z -= stepBoost;
      fs.stepCount++;
      fs.lastStepTime = now;
    }
  } else if (timeSinceLastStep >= 1.3 && (aUp > 0.38 || aUp < -0.38)) {
    if (aUp > 0.38) {
      const stepBoost = 0.19 * fs.motionGain;
      fs.inertialZ += stepBoost;
      if (fs.kf) fs.kf.z += stepBoost;
      fs.lastStepTime = now;
    } else if (aUp < -0.38) {
      const stepBoost = 0.19 * fs.motionGain;
      fs.inertialZ -= stepBoost;
      if (fs.kf) fs.kf.z -= stepBoost;
      fs.lastStepTime = now;
    }
  }

  // 6. Direct velocity integration (for elevators or smooth physical movement)
  if (Math.abs(fs.verticalVelocity) > 0.10) {
    const directDisplacement = fs.verticalVelocity * dt * 0.4;
    fs.inertialZ += directDisplacement;
  }

  // 7. Sensor Fusion result
  let fusedRelAlt = fs.inertialZ;
  if (fs.kf && fs.filterMode === 'high') {
    fusedRelAlt = fs.kf.z;
    fs.fusionMode = '⚡ KALMAN FUSION';
  } else if (fs.rawAltitude !== null && fs.baselineAltitude !== null) {
    const gpsRelAlt = (fs.smoothedGpsAltitude !== null ? fs.smoothedGpsAltitude : fs.rawAltitude) - fs.baselineAltitude;
    fusedRelAlt = 0.7 * fs.inertialZ + 0.3 * gpsRelAlt;
    fs.fusionMode = '⚡ IMU MOTION TRACKING';
  } else {
    fs.fusionMode = '⚡ DYNAMIC IMU TRACKING';
  }

  fs.relativeAltitude = fusedRelAlt;

  // 8 & 9. Shared Dynamic Vertical Trend & Proportional Hysteresis Floor Shift
  updateFloorFromElevation(fusedRelAlt, aUp);
}

function requestSensorPermissions() {
  audio.init();
  audio.playBlip();

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission()
      .then(res => {
        if (res === 'granted') {
          window.addEventListener('deviceorientation', handleOrientation, true);
        }
      })
      .catch(console.error);
  } else {
    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
  }

  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission()
      .then(res => {
        if (res === 'granted') {
          window.addEventListener('devicemotion', handleDeviceMotion, true);
          alert("📱 Phone compass & dynamic vertical sensors linked!");
        }
      })
      .catch(console.error);
  } else {
    window.addEventListener('devicemotion', handleDeviceMotion, true);
    alert("📱 Dynamic sensors linked! Device movement will now track floors.");
  }
}

/**
 * Initializes hardware Barometer Generic Sensor API if available on device
 */
function initBarometer() {
  if (typeof Barometer !== 'undefined') {
    try {
      const sensor = new Barometer({ frequency: 2 });
      sensor.addEventListener('reading', () => {
        const pressure = sensor.pressure;
        if (pressure && !isNaN(pressure)) {
          state.floorState.baroPressure = pressure;
          if (state.floorState.baselineBaro === null) {
            state.floorState.baselineBaro = pressure;
          }
        }
      });
      sensor.addEventListener('error', (e) => {
        console.warn("Barometer reading error:", e.error);
      });
      sensor.start();
      if (el.baroReadout) el.baroReadout.style.display = 'inline';
    } catch (err) {
      console.warn("Barometer sensor not supported or restricted:", err);
    }
  }
}

// ============================================================================
// Event Listeners
// ============================================================================
function initEventListeners() {
  // Destination pills (event delegation supports static + dynamically added localStorage pills)
  const destBox = document.querySelector('.dest-switcher-box');
  if (destBox) {
    destBox.addEventListener('click', e => {
      const removeBtn = e.target.closest('.dest-remove-btn');
      if (removeBtn) {
        e.stopPropagation();
        const removeId = removeBtn.getAttribute('data-remove-dest');
        if (removeId) removeSavedDestination(removeId);
        return;
      }

      const pill = e.target.closest('.dest-pill');
      if (pill) {
        const destKey = pill.getAttribute('data-dest');
        if (destKey) selectDestination(destKey);
      }
    });
  }

  // Add Destinations Modal (+ ADD -> localStorage)
  if (el.btnAddDest) {
    el.btnAddDest.addEventListener('click', () => {
      audio.init();
      audio.playBlip();
      if (el.addDestError) {
        el.addDestError.style.display = 'none';
        el.addDestError.textContent = '';
      }
      if (el.btnClearSaved) {
        el.btnClearSaved.style.display = state.savedDestinations.length > 0 ? 'inline-flex' : 'none';
      }
      if (el.modalAddDest) el.modalAddDest.style.display = 'flex';
      if (el.inputAddCoords) el.inputAddCoords.focus();
    });
  }

  const closeAddModal = () => {
    if (el.modalAddDest) el.modalAddDest.style.display = 'none';
  };
  if (el.btnAddModalClose) el.btnAddModalClose.addEventListener('click', closeAddModal);
  if (el.btnAddDestCancel) el.btnAddDestCancel.addEventListener('click', closeAddModal);

  if (el.btnAddDestSave) {
    el.btnAddDestSave.addEventListener('click', () => {
      const rawText = el.inputAddCoords ? el.inputAddCoords.value : '';
      const namePrefix = el.inputAddName ? el.inputAddName.value : '';
      const { entries, error } = parseCoordinateEntries(rawText, namePrefix);

      if (error) {
        if (el.addDestError) {
          el.addDestError.textContent = error;
          el.addDestError.style.display = 'block';
        }
        return;
      }

      state.savedDestinations.push(...entries);
      persistSavedDestinations();
      renderSavedDestinations();

      if (el.inputAddName) el.inputAddName.value = '';
      if (el.inputAddCoords) el.inputAddCoords.value = '';
      closeAddModal();

      audio.init();
      audio.playLockTone();

      // Switch compass immediately to the first newly added destination
      selectDestination(entries[0].id);
    });
  }

  if (el.btnClearSaved) {
    el.btnClearSaved.addEventListener('click', () => {
      const wasSavedActive = state.savedDestinations.some(d => d.id === state.activeDestId);
      state.savedDestinations = [];
      persistSavedDestinations();
      renderSavedDestinations();
      closeAddModal();

      audio.init();
      audio.playBlip();

      if (wasSavedActive) {
        selectDestination('apt_2');
      }
    });
  }

  // Error margin quick-select pills (2m - 20m)
  document.querySelectorAll('.margin-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const marginVal = parseFloat(pill.getAttribute('data-margin'));
      setErrorMargin(marginVal);
    });
  });

  // Sound toggle
  if (el.btnSoundToggle) {
    el.btnSoundToggle.addEventListener('click', () => {
      audio.init();
      state.soundEnabled = !state.soundEnabled;
      if (el.soundIcon) el.soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';
      if (state.soundEnabled) audio.playBlip();
    });
  }

  // Sensor permission button
  if (el.btnEnableSensors) el.btnEnableSensors.addEventListener('click', requestSensorPermissions);

  // GPS Re-lock button
  if (el.btnRefreshGps) {
    el.btnRefreshGps.addEventListener('click', () => {
      audio.init();
      audio.playBlip();
      if (el.lockStateText) el.lockStateText.textContent = "REFRESHING GPS...";
      initRealGeolocation();
    });
  }

  // Test Hold Button (Simulate being in 10m zone to test the 15s hold fill sphere)
  if (el.btnTestHold) {
    el.btnTestHold.addEventListener('click', () => {
      audio.init();
      audio.playBlip();
      state.isSimulatingHold = !state.isSimulatingHold;
      if (state.isSimulatingHold) {
        el.btnTestHold.classList.add('active');
        if (!state.isSphereComplete) {
          state.holdSeconds = 0.0;
        }
      } else {
        el.btnTestHold.classList.remove('active');
        state.isSphereComplete = false;
        state.holdSeconds = 0.0;
        if (el.compassWrapper) el.compassWrapper.classList.remove('sphere-complete');
        if (el.sphereManaCircle) el.sphereManaCircle.setAttribute('fill', 'url(#sphere-grad-active)');
      }
    });
  }

  // Custom Target Edit Modal
  if (el.btnEditTarget) {
    el.btnEditTarget.addEventListener('click', () => {
      audio.init();
      audio.playBlip();
      if (el.inputTargetLat) el.inputTargetLat.value = state.targetLat;
      if (el.inputTargetLng) el.inputTargetLng.value = state.targetLng;
      if (el.inputMargin) el.inputMargin.value = state.errorMarginMeters;
      if (el.inputMarginVal) el.inputMarginVal.textContent = `${state.errorMarginMeters} m`;
      if (el.modalTarget) el.modalTarget.style.display = 'flex';
    });
  }

  if (el.btnModalClose) el.btnModalClose.addEventListener('click', () => { if (el.modalTarget) el.modalTarget.style.display = 'none'; });
  if (el.btnTargetCancel) el.btnTargetCancel.addEventListener('click', () => { if (el.modalTarget) el.modalTarget.style.display = 'none'; });

  if (el.inputMargin) {
    el.inputMargin.addEventListener('input', e => {
      if (el.inputMarginVal) el.inputMarginVal.textContent = `${e.target.value} m`;
    });
  }

  if (el.btnTargetSave) {
    el.btnTargetSave.addEventListener('click', () => {
      audio.init();
      audio.playLockTone();

      const nLat = parseFloat(el.inputTargetLat ? el.inputTargetLat.value : NaN);
      const nLng = parseFloat(el.inputTargetLng ? el.inputTargetLng.value : NaN);
      const nMargin = parseFloat(el.inputMargin ? el.inputMargin.value : NaN);

      if (isNaN(nLat) || isNaN(nLng)) return;

      state.activeDestId = 'custom';
      state.targetName = 'Custom Target';
      state.targetLat = nLat;
      state.targetLng = nLng;
      state.holdSeconds = 0.0;
      state.isSphereComplete = false;

      document.querySelectorAll('.dest-pill').forEach(p => p.classList.remove('active'));

      if (el.targetCoordsText) {
        el.targetCoordsText.textContent = `Custom (${state.targetLat.toFixed(6)}° N, ${state.targetLng.toFixed(6)}° E)`;
      }
      if (el.modalTarget) el.modalTarget.style.display = 'none';

      setErrorMargin(nMargin || 10, false);
    });
  }

  // Floor Anchoring Controls (1F vs Ground)
  if (el.btnAnchor1f) {
    el.btnAnchor1f.addEventListener('click', () => anchorToFloor(1));
  }
  if (el.btnFloorCalibrate) {
    el.btnFloorCalibrate.addEventListener('click', () => anchorToFloor(0));
  }

  // Elevation Tuner Drawer Controls
  if (el.btnFloorTuneToggle) {
    el.btnFloorTuneToggle.addEventListener('click', () => {
      audio.init();
      audio.playBlip();
      if (el.floorTunerDrawer) {
        const isHidden = el.floorTunerDrawer.style.display === 'none';
        el.floorTunerDrawer.style.display = isHidden ? 'block' : 'none';
      }
    });
  }

  if (el.btnTunerClose) {
    el.btnTunerClose.addEventListener('click', () => {
      if (el.floorTunerDrawer) el.floorTunerDrawer.style.display = 'none';
    });
  }

  // Parameter Sliders
  if (el.paramFloorHeight) {
    el.paramFloorHeight.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      state.floorState.floorHeightMeters = val;
      if (el.dispParamHeight) el.dispParamHeight.textContent = val.toFixed(1);
      // Re-anchor to keep current floor reference steady
      anchorToFloor(state.floorState.currentFloor);
    });
  }

  if (el.paramMotionGain) {
    el.paramMotionGain.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      state.floorState.motionGain = val;
      if (el.dispParamGain) el.dispParamGain.textContent = val.toFixed(1);
    });
  }

  if (el.paramFilterMode) {
    el.paramFilterMode.addEventListener('change', e => {
      state.floorState.filterMode = e.target.value;
      if (e.target.value === 'high') {
        state.floorState.fusionMode = '⚡ KALMAN FUSION';
      } else if (e.target.value === 'medium') {
        state.floorState.fusionMode = '⚡ SMOOTHED FUSION';
      } else {
        state.floorState.fusionMode = '⚡ RAW IMU SENSORS';
      }
      renderFloorTelemetry();
    });
  }

  if (el.btnDrawerAnchor1f) {
    el.btnDrawerAnchor1f.addEventListener('click', () => {
      anchorToFloor(1);
      if (el.floorTunerDrawer) el.floorTunerDrawer.style.display = 'none';
    });
  }

  if (el.btnDrawerAnchorG) {
    el.btnDrawerAnchorG.addEventListener('click', () => {
      anchorToFloor(0);
      if (el.floorTunerDrawer) el.floorTunerDrawer.style.display = 'none';
    });
  }

  // Register orientation & motion listeners automatically
  window.addEventListener('deviceorientationabsolute', handleOrientation, true);
  window.addEventListener('deviceorientation', handleOrientation, true);
  window.addEventListener('devicemotion', handleDeviceMotion, true);

  // Audio unlock
  window.addEventListener('click', () => audio.init(), { once: true });
  window.addEventListener('touchstart', () => audio.init(), { once: true });
}

// ============================================================================
// SPA Client-Side Hash Router (#/compass <-> #/calibrate)
// ============================================================================
function resolveRouteFromHash() {
  const h = (window.location.hash || '').toLowerCase();
  if (h === '#/calibrate' || h === '#calibrate' || h.startsWith('#/calibrate?')) {
    return 'calibrate';
  }
  return 'compass';
}

function applyRoute(routeName) {
  const isCal = routeName === 'calibrate';
  const container = document.querySelector('.hud-container');

  if (el.viewCompass) el.viewCompass.style.display = isCal ? 'none' : 'flex';
  if (el.viewCalibrate) el.viewCalibrate.style.display = isCal ? 'flex' : 'none';

  if (el.navRouteCompass) el.navRouteCompass.classList.toggle('active', !isCal);
  if (el.navRouteCalibrate) el.navRouteCalibrate.classList.toggle('active', isCal);

  if (container) container.classList.toggle('route-calibrate-active', isCal);

  document.title = isCal
    ? 'AetherLock // Floor Calibration Lab'
    : 'AetherLock // Anime Geo-Lock Compass';

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (isCal && window.AetherCalLab && typeof window.AetherCalLab.onEnter === 'function') {
    window.AetherCalLab.onEnter();
  } else if (!isCal) {
    renderDashboard();
    renderFloorTelemetry();
  }
}

function initRouter() {
  window.addEventListener('hashchange', () => {
    applyRoute(resolveRouteFromHash());
  });
  applyRoute(resolveRouteFromHash());
}

// ============================================================================
// Initialization Entry Point
// ============================================================================
function init() {
  cacheElements();
  mana = new ManaCanvas(document.getElementById('mana-canvas'));
  initEventListeners();
  initRealGeolocation();
  startGpsPolling();
  initBarometer();

  // Load saved destinations from localStorage & render pills
  loadSavedDestinations();
  renderSavedDestinations();

  // Restore last active destination if valid, otherwise default to Apartment 2
  let initialDest = 'apt_2';
  try {
    const storedDest = localStorage.getItem(STORAGE_KEYS.ACTIVE_DEST);
    if (storedDest && (DESTINATIONS[storedDest] || state.savedDestinations.some(d => d.id === storedDest))) {
      initialDest = storedDest;
    }
  } catch (e) {}

  selectDestination(initialDest);
  setErrorMargin(state.errorMarginMeters, false);

  // Initial Floor UI render & SPA Route Sync
  renderFloorTelemetry();
  initRouter();

  // Start 60fps render loop
  requestAnimationFrame(animationFrame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
