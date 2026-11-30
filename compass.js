/**
 * AetherLock // Anime Geo-Lock Compass Telemetry Engine
 * Continuously computes distance remaining, bearing, heading, and geo-lock error margins.
 * Features centered SVG blade transform, anime mana particles, and Web Audio SFX.
 */

// ============================================================================
// State Configuration
// ============================================================================
const state = {
  // Target location (Updated Destination: 22.5927222, 88.4312336)
  targetLat: 22.5927222,
  targetLng: 88.4312336,
  errorMarginMeters: 15.0, // 15 meters geo-lock threshold

  // Current position (starts ~23.8m away for immediate testing)
  currentLat: 22.592902,
  currentLng: 88.431360,
  gpsAccuracy: 3.5,

  // Device orientation / heading (degrees, 0 = North, 90 = East)
  heading: 45.0,

  // Simulation mode
  isSimulating: true,
  stepSizeMeters: 5,

  // Navigation metrics
  distanceToTarget: 0,
  bearingToTarget: 0,
  targetScreenAngle: 0,
  deltaNorth: 0,
  deltaEast: 0,
  isArrived: false,
  previouslyArrived: false,

  // Audio & timing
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
// DOM Elements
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
  btnToggleSim: document.getElementById('btn-toggle-sim'),
  simDrawer: document.getElementById('sim-drawer'),
  btnCloseSim: document.getElementById('btn-close-sim'),
  simHeadingSlider: document.getElementById('sim-heading-slider'),
  simHeadingVal: document.getElementById('sim-heading-val'),
  dpadStepSizeBtn: document.getElementById('dpad-step-size-btn'),
  stepSizeLabel: document.getElementById('step-size-label'),
  // Modal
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
  const R = 6371000; // Earth radius in meters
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

/**
 * Shifts coordinates by delta meters North and East
 */
function translateCoordinates(lat, lng, dNorthMeters, dEastMeters) {
  const earthRadius = 6371000;
  const dLat = (dNorthMeters / earthRadius) * (180 / Math.PI);
  const dLng = (dEastMeters / (earthRadius * Math.cos(lat * Math.PI / 180))) * (180 / Math.PI);
  return {
    lat: lat + dLat,
    lng: lng + dLng
  };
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

  // Sci-fi high-tech lock beep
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

  // Subtle telemetry pulse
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

    // Populate initial stars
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
// Continuous Telemetry Calculation & UI Updates
// ============================================================================
function updateTelemetry() {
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

  // 7. Update all live displays
  renderDashboard();
}

function onGeoLockAcquired() {
  audio.init();
  audio.playLockTone();

  elements.compassWrapper.classList.add('locked');
  elements.heroCard.classList.add('in-range');
  elements.hudStatusBadge.classList.add('locked');
  elements.lockStateText.textContent = "GEO-LOCKED [IN 15m]";
  elements.lockTag.textContent = "LOCKED";
}

function onGeoLockLost() {
  elements.compassWrapper.classList.remove('locked');
  elements.heroCard.classList.remove('in-range');
  elements.hudStatusBadge.classList.remove('locked');
  elements.lockStateText.textContent = "TRACKING TARGET";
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
  // Closer to target = higher bar percentage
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
  elements.valGpsAcc.textContent = `±${state.gpsAccuracy.toFixed(1)}m`;
}

// ============================================================================
// Animation Loop (60 FPS)
// ============================================================================
function animationFrame(time) {
  // 1. Calculate desired screen angle
  let desiredAngle = state.targetScreenAngle;

  if (state.isArrived) {
    // Elegant anime lock pulse / slight harmonic scan
    physics.spinSpeed = (physics.spinSpeed + 0.05) % (Math.PI * 2);
    desiredAngle += Math.sin(physics.spinSpeed * 4) * 4;
  } else {
    // Subtle living breathing oscillation
    desiredAngle += Math.sin(time * 0.003) * 0.5;
  }

  // 2. Shortest angular distance
  let diff = (desiredAngle - physics.angle + 540) % 360 - 180;

  // 3. Spring dynamics
  physics.velocity += diff * physics.tension;
  physics.velocity *= physics.damping;
  physics.angle += physics.velocity;

  // Audio blip on quick movement
  if (Math.abs(physics.velocity) > 3.0 && time - state.lastTickTime > 180) {
    audio.playBlip();
    state.lastTickTime = time;
  }

  // 4. Update SVG Needle Transform
  // Centered at (200, 200) inside 400x400 viewBox
  elements.needleAssembly.setAttribute('transform', `translate(200, 200) rotate(${physics.angle.toFixed(2)})`);

  // 5. Render anime particle background
  mana.render();

  requestAnimationFrame(animationFrame);
}

// ============================================================================
// Real Geolocation & Sensor Management
// ============================================================================
let watchId = null;

function initRealGeolocation() {
  if (!navigator.geolocation) return;

  watchId = navigator.geolocation.watchPosition(
    position => {
      if (!state.isSimulating) {
        state.currentLat = position.coords.latitude;
        state.currentLng = position.coords.longitude;
        state.gpsAccuracy = position.coords.accuracy || 3.0;

        if (position.coords.heading !== null && !isNaN(position.coords.heading) && position.coords.heading >= 0) {
          state.heading = position.coords.heading;
        }
        updateTelemetry();
      }
    },
    error => {
      console.warn("Geolocation watch:", error.message);
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
  );
}

function handleOrientation(event) {
  if (state.isSimulating) return;

  let compassHeading = null;
  if (event.webkitCompassHeading !== undefined) {
    compassHeading = event.webkitCompassHeading;
  } else if (event.absolute === true || event.alpha !== null) {
    compassHeading = 360 - event.alpha;
  }

  if (compassHeading !== null && !isNaN(compassHeading)) {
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
        }
      })
      .catch(console.error);
  } else {
    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    alert("📱 Device orientation listener active!");
  }
}

// ============================================================================
// Simulator & Testing Controls
// ============================================================================
function teleport(preset) {
  audio.init();
  audio.playBlip();
  state.isSimulating = true;
  updateSimUI();

  switch (preset) {
    case 'inside':
      // 6 meters away (< 15m) -> Geo-Locked!
      {
        const pt = translateCoordinates(state.targetLat, state.targetLng, 4.0, 4.5);
        state.currentLat = pt.lat;
        state.currentLng = pt.lng;
      }
      break;
    case 'edge':
      // 14.0 meters away (just barely inside 15m margin)
      {
        const pt = translateCoordinates(state.targetLat, state.targetLng, 10.0, 9.8);
        state.currentLat = pt.lat;
        state.currentLng = pt.lng;
      }
      break;
    case 'outside':
      // 24.0 meters away (outside 15m margin by 9m)
      {
        const pt = translateCoordinates(state.targetLat, state.targetLng, 20.0, 13.0);
        state.currentLat = pt.lat;
        state.currentLng = pt.lng;
      }
      break;
    case 'street':
      // 110 meters away
      {
        const pt = translateCoordinates(state.targetLat, state.targetLng, 80.0, 75.0);
        state.currentLat = pt.lat;
        state.currentLng = pt.lng;
      }
      break;
    case 'realgps':
      state.isSimulating = false;
      updateSimUI();
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          pos => {
            state.currentLat = pos.coords.latitude;
            state.currentLng = pos.coords.longitude;
            updateTelemetry();
          },
          err => {
            alert("Could not acquire real GPS: " + err.message);
            state.isSimulating = true;
            updateSimUI();
          },
          { enableHighAccuracy: true }
        );
      }
      return;
  }

  updateTelemetry();
}

function walk(dNorth, dEast) {
  audio.init();
  audio.playBlip();
  state.isSimulating = true;
  updateSimUI();

  const moved = translateCoordinates(
    state.currentLat, state.currentLng,
    dNorth * state.stepSizeMeters,
    dEast * state.stepSizeMeters
  );
  state.currentLat = moved.lat;
  state.currentLng = moved.lng;

  updateTelemetry();
}

function updateSimUI() {
  if (state.isSimulating) {
    elements.btnToggleSim.classList.add('active');
  } else {
    elements.btnToggleSim.classList.remove('active');
  }
}

// ============================================================================
// Event Listeners
// ============================================================================
function initEventListeners() {
  // Preset buttons
  document.querySelectorAll('.btn-preset-anime').forEach(btn => {
    btn.addEventListener('click', () => {
      teleport(btn.getAttribute('data-preset'));
    });
  });

  // D-Pad walk
  document.getElementById('dpad-n').addEventListener('click', () => walk(1, 0));
  document.getElementById('dpad-s').addEventListener('click', () => walk(-1, 0));
  document.getElementById('dpad-e').addEventListener('click', () => walk(0, 1));
  document.getElementById('dpad-w').addEventListener('click', () => walk(0, -1));

  // Toggle step size (1m -> 5m -> 15m)
  elements.dpadStepSizeBtn.addEventListener('click', () => {
    audio.init();
    audio.playBlip();
    if (state.stepSizeMeters === 5) state.stepSizeMeters = 15;
    else if (state.stepSizeMeters === 15) state.stepSizeMeters = 1;
    else state.stepSizeMeters = 5;
    elements.stepSizeLabel.textContent = `${state.stepSizeMeters}m`;
  });

  // Keyboard navigation
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') walk(1, 0);
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') walk(-1, 0);
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') walk(0, 1);
    else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') walk(0, -1);
  });

  // Simulated Heading Slider
  elements.simHeadingSlider.addEventListener('input', e => {
    state.isSimulating = true;
    updateSimUI();
    state.heading = parseFloat(e.target.value);
    elements.simHeadingVal.textContent = `${Math.round(state.heading).toString().padStart(3, '0')}° (${getCardinalDirection(state.heading)})`;
    updateTelemetry();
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

  // Toggle Sim Drawer
  elements.btnToggleSim.addEventListener('click', () => {
    audio.init();
    audio.playBlip();
    elements.simDrawer.classList.toggle('hidden');
  });

  elements.btnCloseSim.addEventListener('click', () => {
    elements.simDrawer.classList.add('hidden');
  });

  // Target Edit Modal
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

    state.targetLat = nLat;
    state.targetLng = nLng;
    state.errorMarginMeters = nMargin || 15;

    elements.targetCoordsText.textContent = `${state.targetLat.toFixed(6)}° N, ${state.targetLng.toFixed(6)}° E`;
    elements.modalTarget.style.display = 'none';

    updateTelemetry();
  });

  // First interaction audio unlock
  window.addEventListener('click', () => audio.init(), { once: true });
  window.addEventListener('touchstart', () => audio.init(), { once: true });
}

// ============================================================================
// Initialization
// ============================================================================
function init() {
  initEventListeners();
  initRealGeolocation();

  // Initial location ~24m from Kolkata target for live testing
  const offset = translateCoordinates(state.targetLat, state.targetLng, 20.0, 13.0);
  state.currentLat = offset.lat;
  state.currentLng = offset.lng;

  elements.targetCoordsText.textContent = `${state.targetLat.toFixed(6)}° N, ${state.targetLng.toFixed(6)}° E`;
  elements.simHeadingSlider.value = state.heading;
  elements.simHeadingVal.textContent = `${Math.round(state.heading).toString().padStart(3, '0')}° (${getCardinalDirection(state.heading)})`;

  updateTelemetry();
  updateSimUI();

  // Start 60fps render loop
  requestAnimationFrame(animationFrame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
