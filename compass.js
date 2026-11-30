/**
 * AetherLock // Anime Geo-Lock Compass Telemetry Engine (v3.0)
 * Real Device GPS & Compass Orientation with Destination Switcher
 * Feature: 10m Error Margin & 15-Second Hold Fill Sphere Transformation
 * Supported Destinations:
 *  - College Ground: 22.576607, 88.427406
 *  - Apartment 1:    22.593239, 88.431552
 *  - Apartment 2:    22.5927222, 88.4312336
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
  }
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

  // Vertical Z-Axis & Dynamic Floor Tracking State (Sensor Fusion: IMU + GPS + Baro)
  floorState: {
    floorHeightMeters: 3.0,     // 3.0 meters per floor standard
    baselineAltitude: null,    // ground level reference altitude (m)
    rawAltitude: null,         // current GPS altitude above sea level (m)
    altitudeAccuracy: null,    // GPS vertical accuracy (m)
    relativeAltitude: 0.0,     // fused relative elevation to baseline (m)
    currentFloor: 0,           // 0 = Ground, 1 = 1F, 2 = 2F, -1 = B1
    prevFloor: 0,
    verticalVelocity: 0.0,     // m/s
    verticalTrend: 'STABLE',   // 'ASCENDING', 'DESCENDING', 'STABLE'
    baroPressure: null,        // atmospheric pressure in hPa
    baselineBaro: null,
    // Inertial / Motion Sensor state
    gravityLP: { x: 0, y: 0, z: 9.81 },
    inertialZ: 0.0,            // integrated vertical distance from device motion
    lastMotionTimestamp: null,
    stepCount: 0,
    lastStepTime: 0,
    smoothedGpsAltitude: null,
    fusionMode: '⚡ DYNAMIC FUSION'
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
    'target-coords-text', 'hud-status-badge', 'lock-state-text', 'compass-wrapper',
    'needle-assembly', 'hero-card', 'lock-tag', 'val-distance-big', 'val-distance-unit',
    'margin-delta-text', 'margin-bar-fill', 'val-bearing', 'val-bearing-cardinal',
    'val-heading', 'val-margin-remaining', 'val-margin-status', 'val-current-coords',
    'val-gps-acc', 'val-delta-n', 'val-delta-e', 'val-vector-status', 'btn-sound-toggle',
    'sound-icon', 'btn-enable-sensors', 'btn-refresh-gps', 'btn-test-hold',
    'dest-college', 'dest-apt1', 'dest-apt2', 'btn-edit-target', 'modal-target',
    'btn-modal-close', 'btn-target-cancel', 'btn-target-save', 'input-target-lat',
    'input-target-lng', 'input-margin', 'input-margin-val',
    // Sphere transformation elements
    'sphere-overlay', 'sphere-svg', 'sphere-mana-circle', 'sphere-liquid-rect',
    'sphere-wave-crest', 'sphere-outer-arc', 'sphere-val-pct', 'sphere-val-time',
    'sphere-val-status', 'hold-sphere-card', 'hold-icon', 'hold-badge', 'hold-bar-fill',
    'hold-hint', 'hold-status-pct', 'banner-lock-heading', 'banner-lock-sub',
    // Z-Axis Floor elements
    'floor-card', 'floor-trend-icon', 'floor-trend-badge', 'val-floor-number',
    'val-floor-name', 'v-gauge-marker', 'val-rel-altitude', 'val-raw-altitude',
    'val-alt-acc', 'val-vert-speed', 'baro-readout', 'val-baro-pressure',
    'floor-fusion-badge', 'btn-floor-calibrate'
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
// Destination Switching Logic
// ============================================================================
function selectDestination(destKey) {
  const dest = DESTINATIONS[destKey];
  if (!dest) return;

  state.activeDestId = destKey;
  state.targetName = dest.name;
  state.targetLat = dest.lat;
  state.targetLng = dest.lng;

  // Reset sphere hold state when switching targets
  state.holdSeconds = 0.0;
  state.isSphereComplete = false;
  if (el.compassWrapper) el.compassWrapper.classList.remove('sphere-complete', 'charging-sphere');
  if (el.sphereManaCircle) el.sphereManaCircle.setAttribute('fill', 'url(#sphere-grad-active)');
  if (el.bannerLockHeading) el.bannerLockHeading.textContent = "TARGET GEO-LOCKED!";
  if (el.bannerLockSub) el.bannerLockSub.textContent = "WITHIN 10-METER MARGIN";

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
  if (el.lockStateText) el.lockStateText.textContent = `LOCKED [10m] // ${state.targetName}`;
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

  // Margin delta readout (distance remaining to enter the 10m error margin)
  if (state.isArrived) {
    const insideDepth = (margin - dist).toFixed(1);
    if (el.marginDeltaText) el.marginDeltaText.textContent = `LOCKED: ${insideDepth}m deep inside margin`;
    if (el.valMarginRemaining) el.valMarginRemaining.textContent = `-${insideDepth}`;
    if (el.valMarginStatus) el.valMarginStatus.textContent = "INSIDE 10m ZONE";
  } else {
    if (el.marginDeltaText) el.marginDeltaText.textContent = `${deltaFromMargin.toFixed(1)}m outside 10m margin`;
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

  // Relative altitude (e.g. +3.0 m, -6.0 m)
  if (el.valRelAltitude) {
    const sign = fs.relativeAltitude >= 0 ? '+' : '';
    el.valRelAltitude.textContent = `${sign}${fs.relativeAltitude.toFixed(1)} m`;
  }

  // Raw altitude & vertical accuracy
  if (el.valRawAltitude) {
    el.valRawAltitude.textContent = fs.rawAltitude !== null ? `${fs.rawAltitude.toFixed(1)} m` : '-- m';
  }
  if (el.valAltAcc) {
    el.valAltAcc.textContent = fs.altitudeAccuracy !== null ? `${fs.altitudeAccuracy.toFixed(1)}m` : '--';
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
  // Baseline is middle (50%). Range is ±15 meters (±5 floors)
  if (el.vGaugeMarker) {
    const clampedRel = Math.max(-15, Math.min(15, fs.relativeAltitude));
    // -15m -> 5%, 0m -> 50%, +15m -> 95%
    const pct = 50 + (clampedRel / 15) * 45;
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
      el.sphereValStatus.textContent = "HOLD IN 10m ZONE";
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
      if (el.holdHint) el.holdHint.textContent = "Walk within 10m circle to begin 15s sphere fill";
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

function onGpsSuccess(position) {
  state.hasGpsFix = true;
  state.currentLat = position.coords.latitude;
  state.currentLng = position.coords.longitude;
  state.gpsAccuracy = position.coords.accuracy || 3.0;

  if (position.coords.heading !== null && !isNaN(position.coords.heading) && position.coords.heading >= 0) {
    state.heading = position.coords.heading;
  }

  // Z-Axis Elevation & GPS Floor fusion
  if (position.coords.altitude !== null && !isNaN(position.coords.altitude)) {
    const rawAlt = position.coords.altitude;
    state.floorState.rawAltitude = rawAlt;
    state.floorState.altitudeAccuracy = (position.coords.altitudeAccuracy !== null && !isNaN(position.coords.altitudeAccuracy))
      ? position.coords.altitudeAccuracy
      : 3.0;

    // Smoothed GPS altitude (EMA)
    if (state.floorState.smoothedGpsAltitude === null) {
      state.floorState.smoothedGpsAltitude = rawAlt;
    } else {
      state.floorState.smoothedGpsAltitude = 0.75 * state.floorState.smoothedGpsAltitude + 0.25 * rawAlt;
    }

    // Establish baseline altitude on first fix as Ground Floor
    if (state.floorState.baselineAltitude === null) {
      state.floorState.baselineAltitude = state.floorState.smoothedGpsAltitude;
    }
  }

  if (!state.isArrived && el.lockStateText) {
    el.lockStateText.textContent = `GPS LOCKED (±${Math.round(state.gpsAccuracy)}m)`;
  }

  updateTelemetry();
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
 * Fuses vertical linear acceleration with step-detection and barometer/GPS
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

  // 3. Vertical acceleration along gravity (pointing UP = opposite gravity)
  let aUp = -(linX * gxNorm + linY * gyNorm + linZ * gzNorm);

  // Deadzone filter for sensor jitter
  if (Math.abs(aUp) < 0.09) aUp = 0;

  // 4. Vertical velocity integration with leaky damping (ZUPT / drift filter)
  fs.verticalVelocity = (fs.verticalVelocity + aUp * dt) * 0.96;

  // 5. Stair climbing and step detection
  // Walking stairs has a distinct vertical acceleration signature (peaks of 0.4m/s^2 to 1.8m/s^2 with period 0.32s - 1.3s)
  const timeSinceLastStep = (now - fs.lastStepTime) / 1000;
  if (timeSinceLastStep > 0.32 && timeSinceLastStep < 1.3) {
    if (aUp > 0.40 && fs.verticalVelocity > 0.12) {
      // Step Up detected! Standard stair step rise is ~0.19 meters
      fs.inertialZ += 0.19;
      fs.stepCount++;
      fs.lastStepTime = now;
    } else if (aUp < -0.40 && fs.verticalVelocity < -0.12) {
      // Step Down detected!
      fs.inertialZ -= 0.19;
      fs.stepCount++;
      fs.lastStepTime = now;
    }
  } else if (timeSinceLastStep >= 1.3 && (aUp > 0.40 || aUp < -0.40)) {
    // First step in a series
    if (aUp > 0.40) {
      fs.inertialZ += 0.19;
      fs.lastStepTime = now;
    } else if (aUp < -0.40) {
      fs.inertialZ -= 0.19;
      fs.lastStepTime = now;
    }
  }

  // 6. Direct velocity integration (for elevators or smooth physical movement)
  if (Math.abs(fs.verticalVelocity) > 0.12) {
    fs.inertialZ += fs.verticalVelocity * dt * 0.4;
  }

  // 7. Sensor Fusion: Combine Inertial Z with GPS / Barometer
  let fusedRelAlt = fs.inertialZ;

  if (fs.rawAltitude !== null && fs.baselineAltitude !== null) {
    const gpsRelAlt = (fs.smoothedGpsAltitude !== null ? fs.smoothedGpsAltitude : fs.rawAltitude) - fs.baselineAltitude;
    if (fs.altitudeAccuracy && fs.altitudeAccuracy <= 8) {
      // High-accuracy GPS: blend 50/50
      fusedRelAlt = 0.5 * fs.inertialZ + 0.5 * gpsRelAlt;
      fs.fusionMode = '⚡ GPS + IMU FUSION';
    } else {
      // GPS available with medium accuracy: blend 80% IMU / 20% GPS
      fusedRelAlt = 0.8 * fs.inertialZ + 0.2 * gpsRelAlt;
      fs.fusionMode = '⚡ IMU MOTION TRACKING';
    }
  } else if (fs.baroPressure !== null && fs.baselineBaro !== null) {
    const baroRelAlt = (fs.baselineBaro - fs.baroPressure) * 8.43;
    fusedRelAlt = 0.6 * baroRelAlt + 0.4 * fs.inertialZ;
    fs.fusionMode = '⚡ BARO + IMU FUSION';
  } else {
    fs.fusionMode = '⚡ DYNAMIC IMU TRACKING';
  }

  fs.relativeAltitude = fusedRelAlt;

  // 8. Dynamic Vertical Trend
  if (fs.verticalVelocity > 0.15 || aUp > 0.3) {
    fs.verticalTrend = 'ASCENDING';
  } else if (fs.verticalVelocity < -0.15 || aUp < -0.3) {
    fs.verticalTrend = 'DESCENDING';
  } else {
    fs.verticalTrend = 'STABLE';
  }

  // 9. Floor calculation with Hysteresis (prevents floor flickering near boundary)
  const curF = fs.currentFloor;
  const floorHeight = fs.floorHeightMeters; // 3.0m

  // To move UP to curF + 1: fusedRelAlt must exceed curF * 3.0 + 1.8m
  // To move DOWN to curF - 1: fusedRelAlt must drop below curF * 3.0 - 1.8m
  let targetF = curF;
  if (fusedRelAlt >= (curF * floorHeight + 1.8)) {
    targetF = Math.round(fusedRelAlt / floorHeight);
  } else if (fusedRelAlt <= (curF * floorHeight - 1.8)) {
    targetF = Math.round(fusedRelAlt / floorHeight);
  }

  if (targetF !== fs.currentFloor) {
    const isUp = targetF > fs.currentFloor;
    fs.prevFloor = fs.currentFloor;
    fs.currentFloor = targetF;

    // Trigger audio floor transition chime!
    audio.init();
    audio.playFloorShift(isUp);

    // Trigger visual anime floor shift pulse
    if (el.valFloorNumber) {
      el.valFloorNumber.classList.remove('floor-shifted');
      void el.valFloorNumber.offsetWidth; // Force reflow
      el.valFloorNumber.classList.add('floor-shifted');
    }
  }

  renderFloorTelemetry();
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
  // Destination pills
  document.querySelectorAll('.dest-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const destKey = pill.getAttribute('data-dest');
      selectDestination(destKey);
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
      state.errorMarginMeters = nMargin || 10;
      state.holdSeconds = 0.0;
      state.isSphereComplete = false;

      document.querySelectorAll('.dest-pill').forEach(p => p.classList.remove('active'));

      if (el.targetCoordsText) {
        el.targetCoordsText.textContent = `Custom (${state.targetLat.toFixed(6)}° N, ${state.targetLng.toFixed(6)}° E)`;
      }
      if (el.modalTarget) el.modalTarget.style.display = 'none';

      updateTelemetry();
    });
  }

  // Floor Baseline Re-zero Control
  if (el.btnFloorCalibrate) {
    el.btnFloorCalibrate.addEventListener('click', () => {
      audio.init();
      audio.playLockTone();
      const fs = state.floorState;
      if (fs.rawAltitude !== null) {
        fs.baselineAltitude = fs.smoothedGpsAltitude || fs.rawAltitude;
      }
      if (fs.baroPressure !== null) {
        fs.baselineBaro = fs.baroPressure;
      }
      fs.inertialZ = 0.0;
      fs.verticalVelocity = 0.0;
      fs.relativeAltitude = 0.0;
      fs.currentFloor = 0;
      fs.prevFloor = 0;
      fs.verticalTrend = 'STABLE';
      renderFloorTelemetry();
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
// Initialization Entry Point
// ============================================================================
function init() {
  cacheElements();
  mana = new ManaCanvas(document.getElementById('mana-canvas'));
  initEventListeners();
  initRealGeolocation();
  startGpsPolling();
  initBarometer();

  // Set initial default destination (Apartment 2)
  selectDestination('apt_2');

  // Initial Floor UI render
  renderFloorTelemetry();

  // Start 60fps render loop
  requestAnimationFrame(animationFrame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
