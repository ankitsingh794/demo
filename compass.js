/**
 * AetherLock // Anime Geo-Lock Compass Telemetry Engine
 * 100% Real Device GPS & Compass Orientation with Destination Switcher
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
  errorMarginMeters: 15.0, // 15 meters geo-lock threshold

  // Real Hardware GPS State
  hasGpsFix: false,
  currentLat: null,
  currentLng: null,
  gpsAccuracy: null,

  // Real Device Orientation (0 = North, 90 = East)
  hasOrientation: false,
  heading: 0.0,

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
// DOM Elements Cache
// ============================================================================
const elements = {
  targetCoordsText: document.getElementById('target-coords-text'),
  hudStatusBadge: document.getElementById('hud-status-badge'),
  lockStateText: document.getElementById('lock-state-text'),
  compassWrapper: document.getElementById('compass-wrapper'),
  needleAssembly: document.getElementById('needle-assembly'),
  heroCard: document.getElementById('hero-card'),
  lockTag: document.getElementById('lock-tag'),
  valDistanceBig: document.getElementById('val-distance-big'),
  valDistanceUnit: document.getElementById('val-distance-unit'),
  marginDeltaText: document.getElementById('margin-delta-text'),
  marginBarFill: document.getElementById('margin-bar-fill'),
  valBearing: document.getElementById('val-bearing'),
  valBearingCardinal: document.getElementById('val-bearing-cardinal'),
  valHeading: document.getElementById('val-heading'),
  valMarginRemaining: document.getElementById('val-margin-remaining'),
  valMarginStatus: document.getElementById('val-margin-status'),
  valCurrentCoords: document.getElementById('val-current-coords'),
  valGpsAcc: document.getElementById('val-gps-acc'),
  valDeltaN: document.getElementById('val-delta-n'),
  valDeltaE: document.getElementById('val-delta-e'),
  valVectorStatus: document.getElementById('val-vector-status'),
  btnSoundToggle: document.getElementById('btn-sound-toggle'),
  soundIcon: document.getElementById('sound-icon'),
  btnEnableSensors: document.getElementById('btn-enable-sensors'),
  btnRefreshGps: document.getElementById('btn-refresh-gps'),
  // Destination pills
  destCollege: document.getElementById('dest-college'),
  destApt1: document.getElementById('dest-apt1'),
  destApt2: document.getElementById('dest-apt2'),
  // Custom Modal
  btnEditTarget: document.getElementById('btn-edit-target'),
  modalTarget: document.getElementById('modal-target'),
  btnModalClose: document.getElementById('btn-modal-close'),
  btnTargetCancel: document.getElementById('btn-target-cancel'),
  btnTargetSave: document.getElementById('btn-target-save'),
  inputTargetLat: document.getElementById('input-target-lat'),
  inputTargetLng: document.getElementById('input-target-lng'),
  inputMargin: document.getElementById('input-margin'),
  inputMarginVal: document.getElementById('input-margin-val')
};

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
}

const audio = new AnimeAudioEngine();

// ============================================================================
// Anime Mana / Starlight Particle Canvas
// ============================================================================
class ManaCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());

    for (let i = 0; i < 45; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        r: Math.random() * 1.8 + 0.5,
        alpha: Math.random() * 0.8 + 0.2,
        speed: Math.random() * 0.4 + 0.1,
        color: Math.random() > 0.4 ? '#00f2fe' : '#ff007f'
      });
    }
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  render() {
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

const mana = new ManaCanvas(document.getElementById('mana-canvas'));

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

  // Update active pill UI
  document.querySelectorAll('.dest-pill').forEach(pill => {
    if (pill.getAttribute('data-dest') === destKey) {
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  });

  // Update header text
  elements.targetCoordsText.textContent = `${dest.name} (${dest.lat.toFixed(6)}° N, ${dest.lng.toFixed(6)}° E)`;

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
    elements.valDistanceBig.textContent = "WAITING";
    elements.valDistanceUnit.textContent = "FOR GPS";
    elements.marginDeltaText.textContent = "Acquiring real device satellite fix...";
    elements.valMarginRemaining.textContent = "--";
    elements.valMarginStatus.textContent = "NO FIX";
    elements.valBearing.textContent = "--°";
    elements.valBearingCardinal.textContent = "--";
    elements.valCurrentCoords.innerHTML = "Acquiring satellites...<br>Please enable GPS";
    elements.valDeltaN.textContent = "--";
    elements.valDeltaE.textContent = "--";
    elements.valVectorStatus.textContent = "ACQUIRING";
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

  // 5. Geo-Lock Error Margin Check (<= 15m)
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

  elements.compassWrapper.classList.add('locked');
  elements.heroCard.classList.add('in-range');
  elements.hudStatusBadge.classList.add('locked');
  elements.lockStateText.textContent = `LOCKED // ${state.targetName}`;
  elements.lockTag.textContent = "GEO-LOCKED";
}

function onGeoLockLost() {
  elements.compassWrapper.classList.remove('locked');
  elements.heroCard.classList.remove('in-range');
  elements.hudStatusBadge.classList.remove('locked');
  elements.lockStateText.textContent = `TRACKING // ${state.targetName}`;
  elements.lockTag.textContent = "TRACKING";
}

function renderDashboard() {
  const dist = state.distanceToTarget;
  const margin = state.errorMarginMeters;
  const deltaFromMargin = dist - margin;

  // Big Distance Remaining Readout
  if (dist < 1000) {
    elements.valDistanceBig.textContent = dist.toFixed(1);
    elements.valDistanceUnit.textContent = "METERS";
  } else {
    elements.valDistanceBig.textContent = (dist / 1000).toFixed(2);
    elements.valDistanceUnit.textContent = "KILOMETERS";
  }

  // Margin delta readout (distance remaining to enter the 15m error margin)
  if (state.isArrived) {
    elements.marginDeltaText.textContent = `LOCKED: ${Math.abs(deltaFromMargin).toFixed(1)}m deep inside margin`;
    elements.valMarginRemaining.textContent = `-${Math.abs(deltaFromMargin).toFixed(1)}`;
    elements.valMarginStatus.textContent = "INSIDE 15m ZONE";
  } else {
    elements.marginDeltaText.textContent = `${deltaFromMargin.toFixed(1)}m outside 15m margin`;
    elements.valMarginRemaining.textContent = `+${deltaFromMargin.toFixed(1)}`;
    elements.valMarginStatus.textContent = "APPROACHING";
  }

  // Margin Progress Bar Fill
  const proximityRatio = Math.max(0, Math.min(1, 1 - (dist / (margin * 4))));
  elements.marginBarFill.style.width = `${(proximityRatio * 100).toFixed(1)}%`;

  // Bearing & Facing
  elements.valBearing.textContent = `${Math.round(state.bearingToTarget)}°`;
  elements.valBearingCardinal.textContent = getCardinalDirection(state.bearingToTarget);
  elements.valHeading.textContent = `${Math.round(state.heading).toString().padStart(3, '0')}° (${getCardinalDirection(state.heading)})`;

  // Coordinates
  elements.valCurrentCoords.innerHTML = `${state.currentLat.toFixed(6)}° N<br>${state.currentLng.toFixed(6)}° E`;

  // Delta offsets
  const signN = state.deltaNorth >= 0 ? '+' : '';
  const signE = state.deltaEast >= 0 ? '+' : '';
  elements.valDeltaN.textContent = `${signN}${state.deltaNorth.toFixed(1)} m`;
  elements.valDeltaE.textContent = `${signE}${state.deltaEast.toFixed(1)} m`;

  // GPS Accuracy
  elements.valGpsAcc.textContent = `±${state.gpsAccuracy ? state.gpsAccuracy.toFixed(1) : 0}m`;
  elements.valVectorStatus.textContent = "LIVE GPS";
}

// ============================================================================
// Animation Loop (60 FPS)
// ============================================================================
function animationFrame(time) {
  let desiredAngle = state.targetScreenAngle;

  if (state.isArrived) {
    physics.spinSpeed = (physics.spinSpeed + 0.05) % (Math.PI * 2);
    desiredAngle += Math.sin(physics.spinSpeed * 4) * 4;
  } else if (state.hasGpsFix) {
    desiredAngle += Math.sin(time * 0.003) * 0.5;
  } else {
    // Gentle scanning sweep when waiting for initial GPS
    desiredAngle = (time * 0.05) % 360;
  }

  let diff = (desiredAngle - physics.angle + 540) % 360 - 180;
  physics.velocity += diff * physics.tension;
  physics.velocity *= physics.damping;
  physics.angle += physics.velocity;

  // Update centered SVG Needle Transform
  elements.needleAssembly.setAttribute('transform', `translate(200, 200) rotate(${physics.angle.toFixed(2)})`);

  // Render anime particles
  mana.render();

  requestAnimationFrame(animationFrame);
}

// ============================================================================
// Real Hardware Geolocation & Device Orientation
// ============================================================================
let watchId = null;

function initRealGeolocation() {
  if (!navigator.geolocation) {
    elements.lockStateText.textContent = "GPS NOT SUPPORTED";
    alert("Geolocation is not supported by your browser/device.");
    return;
  }

  elements.lockStateText.textContent = "SEEKING GPS FIX...";

  // 1. Immediate one-shot fix for fastest response
  navigator.geolocation.getCurrentPosition(
    onGpsSuccess,
    onGpsError,
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );

  // 2. Continuous watch for real-time walking updates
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

  // Use hardware GPS heading if actively moving
  if (position.coords.heading !== null && !isNaN(position.coords.heading) && position.coords.heading >= 0) {
    state.heading = position.coords.heading;
  }

  if (!state.isArrived) {
    elements.lockStateText.textContent = `GPS LOCKED (±${Math.round(state.gpsAccuracy)}m)`;
  }

  updateTelemetry();
}

function onGpsError(error) {
  console.warn("GPS Position Error:", error.code, error.message);
  if (!state.hasGpsFix) {
    if (error.code === 1) {
      elements.lockStateText.textContent = "GPS PERMISSION DENIED";
    } else {
      elements.lockStateText.textContent = "GPS WEAK SIGNAL";
    }
  }
}

// Device orientation sensor (Compass heading)
function handleOrientation(event) {
  let compassHeading = null;

  // iOS Safari webkitCompassHeading
  if (event.webkitCompassHeading !== undefined) {
    compassHeading = event.webkitCompassHeading;
  } else if (event.absolute === true || event.alpha !== null) {
    // Android Chrome / Standard orientation
    compassHeading = 360 - event.alpha;
  }

  if (compassHeading !== null && !isNaN(compassHeading)) {
    state.hasOrientation = true;
    state.heading = (compassHeading + 360) % 360;
    updateTelemetry();
  }
}

function requestSensorPermissions() {
  audio.init();
  audio.playBlip();

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission()
      .then(res => {
        if (res === 'granted') {
          window.addEventListener('deviceorientation', handleOrientation, true);
          alert("📱 Phone compass sensor linked!");
        } else {
          alert("Sensor permission denied.");
        }
      })
      .catch(console.error);
  } else {
    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    alert("📱 Device orientation listener active! Point your device to steer the compass.");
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
  elements.btnSoundToggle.addEventListener('click', () => {
    audio.init();
    state.soundEnabled = !state.soundEnabled;
    elements.soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';
    if (state.soundEnabled) audio.playBlip();
  });

  // Sensor permission button
  elements.btnEnableSensors.addEventListener('click', requestSensorPermissions);

  // GPS Re-lock button
  elements.btnRefreshGps.addEventListener('click', () => {
    audio.init();
    audio.playBlip();
    elements.lockStateText.textContent = "REFRESHING GPS...";
    initRealGeolocation();
  });

  // Custom Target Edit Modal
  elements.btnEditTarget.addEventListener('click', () => {
    audio.init();
    audio.playBlip();
    elements.inputTargetLat.value = state.targetLat;
    elements.inputTargetLng.value = state.targetLng;
    elements.inputMargin.value = state.errorMarginMeters;
    elements.inputMarginVal.textContent = `${state.errorMarginMeters} m`;
    elements.modalTarget.style.display = 'flex';
  });

  elements.btnModalClose.addEventListener('click', () => elements.modalTarget.style.display = 'none');
  elements.btnTargetCancel.addEventListener('click', () => elements.modalTarget.style.display = 'none');

  elements.inputMargin.addEventListener('input', e => {
    elements.inputMarginVal.textContent = `${e.target.value} m`;
  });

  elements.btnTargetSave.addEventListener('click', () => {
    audio.init();
    audio.playLockTone();

    const nLat = parseFloat(elements.inputTargetLat.value);
    const nLng = parseFloat(elements.inputTargetLng.value);
    const nMargin = parseFloat(elements.inputMargin.value);

    if (isNaN(nLat) || isNaN(nLng)) return;

    state.activeDestId = 'custom';
    state.targetName = 'Custom Target';
    state.targetLat = nLat;
    state.targetLng = nLng;
    state.errorMarginMeters = nMargin || 15;

    // Deselect preset pills
    document.querySelectorAll('.dest-pill').forEach(p => p.classList.remove('active'));

    elements.targetCoordsText.textContent = `Custom (${state.targetLat.toFixed(6)}° N, ${state.targetLng.toFixed(6)}° E)`;
    elements.modalTarget.style.display = 'none';

    updateTelemetry();
  });

  // Register orientation listeners automatically
  window.addEventListener('deviceorientationabsolute', handleOrientation, true);
  window.addEventListener('deviceorientation', handleOrientation, true);

  // Audio unlock
  window.addEventListener('click', () => audio.init(), { once: true });
  window.addEventListener('touchstart', () => audio.init(), { once: true });
}

// ============================================================================
// Initialization Entry Point
// ============================================================================
function init() {
  initEventListeners();
  initRealGeolocation();

  // Set initial default destination (Apartment 2)
  selectDestination('apt_2');

  // Start 60fps render loop
  requestAnimationFrame(animationFrame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
