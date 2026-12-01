/**
 * AetherLock // Floor Altitude & Multi-Sensor Calibration Data Lab (Backpage)
 * Collects referential floor data across devices using every browser sensor API
 * available in Chrome / Edge / Safari, stores per-floor rows in localStorage,
 * and exports raw & summary datasets as CSV.
 */

const CAL_STORAGE_KEYS = {
  SAMPLES: 'aetherlock_floor_cal_samples_v1',
  DEVICE_TAG: 'aetherlock_cal_device_tag_v1',
  SITE_LABEL: 'aetherlock_cal_site_label_v1'
};

// Complete ordered CSV column schema for consistent multi-device merges
const CSV_COLUMNS = [
  'timestamp_iso',
  'epoch_ms',
  'device_tag',
  'site_label',
  'floor_name',
  'position_note',
  'capture_mode',
  'latitude',
  'longitude',
  'gps_accuracy_m',
  'gps_altitude_m',
  'gps_altitude_accuracy_m',
  'gps_heading_deg',
  'gps_speed_mps',
  'baro_pressure_hpa',
  'baro_isa_alt_m',
  'baro_delta_alt_m',
  'accel_x',
  'accel_y',
  'accel_z',
  'accel_mag',
  'lin_accel_x',
  'lin_accel_y',
  'lin_accel_z',
  'vertical_a_up',
  'gravity_x',
  'gravity_y',
  'gravity_z',
  'gyro_alpha_dps',
  'gyro_beta_dps',
  'gyro_gamma_dps',
  'orient_alpha_deg',
  'orient_beta_deg',
  'orient_gamma_deg',
  'orient_absolute',
  'webkit_compass_heading_deg',
  'quat_x',
  'quat_y',
  'quat_z',
  'quat_w',
  'mag_x_ut',
  'mag_y_ut',
  'mag_z_ut',
  'mag_total_ut',
  'illuminance_lux',
  'net_effective_type',
  'net_type',
  'net_downlink_mbps',
  'net_rtt_ms',
  'battery_pct',
  'battery_charging',
  'user_agent'
];

// Live sensor state snapshot
const live = {
  gps: {
    status: 'wait',
    lat: null,
    lng: null,
    accuracy: null,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    lastFixMs: null
  },
  baro: {
    status: 'check',
    pressureHpa: null,
    baselineHpa: null,
    isaAltM: null,
    deltaAltM: null
  },
  imu: {
    status: 'check',
    accelX: null, accelY: null, accelZ: null, accelMag: null,
    linX: null, linY: null, linZ: null,
    aUp: null,
    gravX: 0, gravY: 0, gravZ: 9.81, hasGravity: false,
    gyroAlpha: null, gyroBeta: null, gyroGamma: null
  },
  orient: {
    alpha: null, beta: null, gamma: null,
    absolute: null, webkitHeading: null,
    quatX: null, quatY: null, quatZ: null, quatW: null
  },
  mag: {
    status: 'check',
    x: null, y: null, z: null, total: null
  },
  light: {
    lux: null
  },
  env: {
    netEffectiveType: null,
    netType: null,
    netDownlink: null,
    netRtt: null,
    batteryPct: null,
    batteryCharging: null
  }
};

const calState = {
  samples: [],
  isRecordingContinuous: false,
  isBurstActive: false,
  continuousTimerId: null,
  burstTimerId: null,
  gpsWatchId: null,
  gpsPollTimerId: null,
  sensorsStarted: false
};

const dom = {};

function cacheCalDom() {
  const ids = [
    'cal-gps-badge', 'cal-gps-status', 'btn-cal-activate-sensors', 'btn-cal-refresh-gps',
    'cal-rec-indicator', 'cal-device-tag', 'cal-site-label', 'cal-floor-name',
    'floor-preset-chips', 'cal-sample-rate', 'cal-floor-notes',
    'btn-cal-snapshot', 'btn-cal-burst', 'btn-cal-continuous',
    'cal-burst-progress', 'cal-burst-fill', 'cal-burst-text',
    'cal-sensor-active-count', 'stat-gps', 'live-gps-alt', 'live-gps-alt-acc',
    'live-gps-coords', 'live-gps-acc', 'stat-baro', 'live-baro-hpa',
    'live-baro-alt', 'live-baro-delta', 'live-baro-api', 'stat-imu',
    'live-lin-acc', 'live-aup', 'live-gravity', 'live-gyro',
    'stat-mag', 'live-mag-xyz', 'live-mag-total', 'live-orient', 'live-env-misc',
    'cal-total-samples', 'btn-export-all-csv', 'btn-export-summary-csv',
    'btn-clear-cal-data', 'cal-floor-summary-list', 'cal-recent-tbody'
  ];
  ids.forEach(id => {
    const camel = id.replace(/-([a-z])/g, g => g[1].toUpperCase());
    dom[camel] = document.getElementById(id);
  });
}

// ============================================================================
// Device Detection & Metadata Defaults
// ============================================================================
function guessDeviceTag() {
  const ua = navigator.userAgent || '';
  let os = 'Unknown';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os}-${browser}`;
}

function loadMetaPreferences() {
  try {
    const savedTag = localStorage.getItem(CAL_STORAGE_KEYS.DEVICE_TAG);
    const savedSite = localStorage.getItem(CAL_STORAGE_KEYS.SITE_LABEL);
    if (dom.calDeviceTag) {
      dom.calDeviceTag.value = savedTag || guessDeviceTag();
    }
    if (dom.calSiteLabel && savedSite) {
      dom.calSiteLabel.value = savedSite;
    }
  } catch (e) {
    if (dom.calDeviceTag) dom.calDeviceTag.value = guessDeviceTag();
  }
}

function saveMetaPreferences() {
  try {
    if (dom.calDeviceTag) localStorage.setItem(CAL_STORAGE_KEYS.DEVICE_TAG, dom.calDeviceTag.value.trim());
    if (dom.calSiteLabel) localStorage.setItem(CAL_STORAGE_KEYS.SITE_LABEL, dom.calSiteLabel.value.trim());
  } catch (e) {}
}

// ============================================================================
// Starfield Background (lightweight canvas)
// ============================================================================
function initStarfield() {
  const canvas = document.getElementById('mana-canvas');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  };
  resize();
  window.addEventListener('resize', resize);

  const dots = Array.from({ length: 45 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    r: Math.random() * 1.8 + 0.5,
    s: Math.random() * 0.35 + 0.1,
    a: Math.random() * 0.5 + 0.2
  }));

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dots.forEach(d => {
      d.y -= d.s;
      if (d.y < 0) {
        d.y = canvas.height;
        d.x = Math.random() * canvas.width;
      }
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = '#00f2fe';
      ctx.globalAlpha = d.a;
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ============================================================================
// Sensor Suite Initialization (Every Available Chrome / Browser Parameter)
// ============================================================================
function initGeolocationSensor() {
  if (!navigator.geolocation) {
    live.gps.status = 'unsupported';
    if (dom.calGpsStatus) dom.calGpsStatus.textContent = 'GPS UNSUPPORTED';
    return;
  }

  const onPos = pos => {
    const c = pos.coords;
    live.gps.status = 'live';
    live.gps.lat = c.latitude;
    live.gps.lng = c.longitude;
    live.gps.accuracy = c.accuracy;
    live.gps.altitude = c.altitude;
    live.gps.altitudeAccuracy = c.altitudeAccuracy;
    live.gps.heading = c.heading;
    live.gps.speed = c.speed;
    live.gps.lastFixMs = Date.now();

    if (dom.calGpsBadge) dom.calGpsBadge.classList.add('locked');
    if (dom.calGpsStatus) {
      const altTxt = c.altitude !== null && !isNaN(c.altitude) ? `${c.altitude.toFixed(1)}m Z` : 'NO ALT';
      dom.calGpsStatus.textContent = `GPS LOCKED (${altTxt})`;
    }
    renderLiveTelemetry();
  };

  const onErr = err => {
    if (dom.calGpsStatus && live.gps.status !== 'live') {
      dom.calGpsStatus.textContent = err.code === 1 ? 'GPS DENIED' : 'GPS SEEKING...';
    }
  };

  if (calState.gpsWatchId !== null) {
    navigator.geolocation.clearWatch(calState.gpsWatchId);
  }
  navigator.geolocation.getCurrentPosition(onPos, onErr, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  calState.gpsWatchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });

  // Active poll every 2s so Android Fused Location keeps refreshing altitude continuously
  if (!calState.gpsPollTimerId) {
    calState.gpsPollTimerId = setInterval(() => {
      navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 });
    }, 2000);
  }
}

function updateVerticalAccelerationFromGravity() {
  const imu = live.imu;
  if (imu.linX === null || !imu.hasGravity) return;
  const gMag = Math.sqrt(imu.gravX * imu.gravX + imu.gravY * imu.gravY + imu.gravZ * imu.gravZ);
  if (gMag < 0.1) return;
  const gx = imu.gravX / gMag;
  const gy = imu.gravY / gMag;
  const gz = imu.gravZ / gMag;
  imu.aUp = -(imu.linX * gx + imu.linY * gy + imu.linZ * gz);
}

function initGenericSensors() {
  // 1. Barometer
  if (typeof Barometer !== 'undefined') {
    try {
      const baro = new Barometer({ frequency: 2 });
      baro.addEventListener('reading', () => {
        const p = baro.pressure;
        if (p && !isNaN(p)) {
          live.baro.status = 'live';
          live.baro.pressureHpa = p;
          if (live.baro.baselineHpa === null) live.baro.baselineHpa = p;
          live.baro.isaAltM = 44330 * (1 - Math.pow(p / 1013.25, 0.190295));
          live.baro.deltaAltM = (live.baro.baselineHpa - p) * 8.43;
        }
      });
      baro.addEventListener('error', () => { live.baro.status = 'unsupported'; });
      baro.start();
    } catch (e) {
      live.baro.status = 'unsupported';
    }
  } else {
    live.baro.status = 'unsupported';
  }

  // 2. Generic Accelerometer, LinearAccelerationSensor, GravitySensor, Gyroscope
  if (typeof Accelerometer !== 'undefined') {
    try {
      const acc = new Accelerometer({ frequency: 20 });
      acc.addEventListener('reading', () => {
        live.imu.status = 'live';
        live.imu.accelX = acc.x;
        live.imu.accelY = acc.y;
        live.imu.accelZ = acc.z;
        live.imu.accelMag = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
      });
      acc.addEventListener('error', () => {});
      acc.start();
    } catch (e) {}
  }

  if (typeof GravitySensor !== 'undefined') {
    try {
      const grav = new GravitySensor({ frequency: 20 });
      grav.addEventListener('reading', () => {
        live.imu.hasGravity = true;
        live.imu.gravX = grav.x;
        live.imu.gravY = grav.y;
        live.imu.gravZ = grav.z;
        updateVerticalAccelerationFromGravity();
      });
      grav.addEventListener('error', () => {});
      grav.start();
    } catch (e) {}
  }

  if (typeof LinearAccelerationSensor !== 'undefined') {
    try {
      const lin = new LinearAccelerationSensor({ frequency: 20 });
      lin.addEventListener('reading', () => {
        live.imu.status = 'live';
        live.imu.linX = lin.x;
        live.imu.linY = lin.y;
        live.imu.linZ = lin.z;
        updateVerticalAccelerationFromGravity();
      });
      lin.addEventListener('error', () => {});
      lin.start();
    } catch (e) {}
  }

  if (typeof Gyroscope !== 'undefined') {
    try {
      const gyro = new Gyroscope({ frequency: 20 });
      gyro.addEventListener('reading', () => {
        live.imu.status = 'live';
        live.imu.gyroAlpha = gyro.x * (180 / Math.PI);
        live.imu.gyroBeta = gyro.y * (180 / Math.PI);
        live.imu.gyroGamma = gyro.z * (180 / Math.PI);
      });
      gyro.addEventListener('error', () => {});
      gyro.start();
    } catch (e) {}
  }

  // 3. AbsoluteOrientationSensor
  if (typeof AbsoluteOrientationSensor !== 'undefined') {
    try {
      const absOrient = new AbsoluteOrientationSensor({ frequency: 10, referenceFrame: 'device' });
      absOrient.addEventListener('reading', () => {
        if (absOrient.quaternion) {
          live.orient.quatX = absOrient.quaternion[0];
          live.orient.quatY = absOrient.quaternion[1];
          live.orient.quatZ = absOrient.quaternion[2];
          live.orient.quatW = absOrient.quaternion[3];
        }
      });
      absOrient.addEventListener('error', () => {});
      absOrient.start();
    } catch (e) {}
  }

  // 4. Magnetometer
  if (typeof Magnetometer !== 'undefined') {
    try {
      const mag = new Magnetometer({ frequency: 10 });
      mag.addEventListener('reading', () => {
        live.mag.status = 'live';
        live.mag.x = mag.x;
        live.mag.y = mag.y;
        live.mag.z = mag.z;
        live.mag.total = Math.sqrt(mag.x * mag.x + mag.y * mag.y + mag.z * mag.z);
      });
      mag.addEventListener('error', () => { live.mag.status = 'unsupported'; });
      mag.start();
    } catch (e) {
      live.mag.status = 'unsupported';
    }
  } else {
    live.mag.status = 'unsupported';
  }

  // 5. AmbientLightSensor
  if (typeof AmbientLightSensor !== 'undefined') {
    try {
      const als = new AmbientLightSensor({ frequency: 2 });
      als.addEventListener('reading', () => {
        live.light.lux = als.illuminance;
      });
      als.addEventListener('error', () => {});
      als.start();
    } catch (e) {}
  }
}

function handleDeviceMotion(ev) {
  const imu = live.imu;
  imu.status = 'live';

  const ag = ev.accelerationIncludingGravity;
  if (ag && ag.x !== null) {
    if (imu.accelX === null) {
      imu.accelX = ag.x;
      imu.accelY = ag.y;
      imu.accelZ = ag.z;
      imu.accelMag = Math.sqrt(ag.x * ag.x + ag.y * ag.y + ag.z * ag.z);
    }

    // Fallback gravity estimation if GravitySensor is unavailable
    if (typeof GravitySensor === 'undefined') {
      const alpha = 0.92;
      imu.gravX = alpha * imu.gravX + (1 - alpha) * ag.x;
      imu.gravY = alpha * imu.gravY + (1 - alpha) * ag.y;
      imu.gravZ = alpha * imu.gravZ + (1 - alpha) * ag.z;
      imu.hasGravity = true;
    }
  }

  if (typeof LinearAccelerationSensor === 'undefined') {
    if (ev.acceleration && ev.acceleration.x !== null) {
      imu.linX = ev.acceleration.x;
      imu.linY = ev.acceleration.y;
      imu.linZ = ev.acceleration.z;
    } else if (ag && ag.x !== null) {
      imu.linX = ag.x - imu.gravX;
      imu.linY = ag.y - imu.gravY;
      imu.linZ = ag.z - imu.gravZ;
    }
    updateVerticalAccelerationFromGravity();
  }

  if (typeof Gyroscope === 'undefined' && ev.rotationRate) {
    if (ev.rotationRate.alpha !== null) {
      imu.gyroAlpha = ev.rotationRate.alpha;
      imu.gyroBeta = ev.rotationRate.beta;
      imu.gyroGamma = ev.rotationRate.gamma;
    }
  }
}

function handleDeviceOrientation(ev) {
  if (ev.alpha !== null) live.orient.alpha = ev.alpha;
  if (ev.beta !== null) live.orient.beta = ev.beta;
  if (ev.gamma !== null) live.orient.gamma = ev.gamma;
  if (ev.absolute !== undefined) live.orient.absolute = ev.absolute;
  if (ev.webkitCompassHeading !== undefined) live.orient.webkitHeading = ev.webkitCompassHeading;
}

function initNetworkAndBattery() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn) {
    const syncNet = () => {
      live.env.netEffectiveType = conn.effectiveType || null;
      live.env.netType = conn.type || null;
      live.env.netDownlink = conn.downlink !== undefined ? conn.downlink : null;
      live.env.netRtt = conn.rtt !== undefined ? conn.rtt : null;
    };
    syncNet();
    if (conn.addEventListener) conn.addEventListener('change', syncNet);
  }

  if (typeof navigator.getBattery === 'function') {
    navigator.getBattery().then(bat => {
      const syncBat = () => {
        live.env.batteryPct = Math.round(bat.level * 100);
        live.env.batteryCharging = bat.charging;
      };
      syncBat();
      bat.addEventListener('levelchange', syncBat);
      bat.addEventListener('chargingchange', syncBat);
    }).catch(() => {});
  }
}

async function activateAllSensors() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const res = await DeviceMotionEvent.requestPermission();
      if (res === 'granted') {
        window.addEventListener('devicemotion', handleDeviceMotion, true);
      }
    } else {
      window.addEventListener('devicemotion', handleDeviceMotion, true);
    }
  } catch (e) {}

  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res === 'granted') {
        window.addEventListener('deviceorientation', handleDeviceOrientation, true);
      }
    } else {
      window.addEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
      window.addEventListener('deviceorientation', handleDeviceOrientation, true);
    }
  } catch (e) {}

  initGeolocationSensor();
  if (!calState.sensorsStarted) {
    initGenericSensors();
    calState.sensorsStarted = true;
  }
  renderLiveTelemetry();
}

// ============================================================================
// Live Telemetry Rendering
// ============================================================================
function setPillState(elPill, status) {
  if (!elPill) return;
  elPill.className = 'sensor-pill';
  if (status === 'live') {
    elPill.classList.add('live');
    elPill.textContent = 'LIVE';
  } else if (status === 'unsupported') {
    elPill.classList.add('unsupported');
    elPill.textContent = 'N/A';
  } else {
    elPill.textContent = 'WAIT';
  }
}

function fmt(val, dec = 2, unit = '') {
  if (val === null || val === undefined || isNaN(val)) return '--';
  return `${Number(val).toFixed(dec)}${unit}`;
}

function renderLiveTelemetry() {
  // Status pills
  setPillState(dom.statGps, live.gps.status);
  setPillState(dom.statBaro, live.baro.status);
  setPillState(dom.statImu, live.imu.status);
  setPillState(dom.statMag, live.mag.status);

  let activeCount = 0;
  if (live.gps.status === 'live') activeCount++;
  if (live.baro.status === 'live') activeCount++;
  if (live.imu.status === 'live') activeCount++;
  if (live.mag.status === 'live') activeCount++;
  if (live.light.lux !== null) activeCount++;
  if (dom.calSensorActiveCount) dom.calSensorActiveCount.textContent = `${activeCount} / 5 STREAMS LIVE`;

  // GPS
  if (dom.liveGpsAlt) dom.liveGpsAlt.textContent = fmt(live.gps.altitude, 2, ' m');
  if (dom.liveGpsAltAcc) dom.liveGpsAltAcc.textContent = fmt(live.gps.altitudeAccuracy, 1, ' m');
  if (dom.liveGpsCoords) {
    dom.liveGpsCoords.textContent = live.gps.lat !== null
      ? `${live.gps.lat.toFixed(6)}, ${live.gps.lng.toFixed(6)}`
      : '--';
  }
  if (dom.liveGpsAcc) {
    dom.liveGpsAcc.textContent = `±${fmt(live.gps.accuracy, 1, 'm')} / ${fmt(live.gps.speed, 1, 'm/s')}`;
  }

  // Baro
  if (dom.liveBaroHpa) dom.liveBaroHpa.textContent = fmt(live.baro.pressureHpa, 2, ' hPa');
  if (dom.liveBaroAlt) dom.liveBaroAlt.textContent = fmt(live.baro.isaAltM, 2, ' m');
  if (dom.liveBaroDelta) {
    const d = live.baro.deltaAltM;
    dom.liveBaroDelta.textContent = d !== null ? `${d >= 0 ? '+' : ''}${d.toFixed(2)} m` : '--';
  }

  // IMU
  if (dom.liveLinAcc) {
    dom.liveLinAcc.textContent = live.imu.linX !== null
      ? `${live.imu.linX.toFixed(2)}, ${live.imu.linY.toFixed(2)}, ${live.imu.linZ.toFixed(2)}`
      : '--';
  }
  if (dom.liveAup) dom.liveAup.textContent = fmt(live.imu.aUp, 3, ' m/s²');
  if (dom.liveGravity) {
    dom.liveGravity.textContent = live.imu.hasGravity
      ? `${live.imu.gravX.toFixed(2)}, ${live.imu.gravY.toFixed(2)}, ${live.imu.gravZ.toFixed(2)}`
      : '--';
  }
  if (dom.liveGyro) {
    dom.liveGyro.textContent = live.imu.gyroAlpha !== null
      ? `${live.imu.gyroAlpha.toFixed(1)}, ${live.imu.gyroBeta.toFixed(1)}, ${live.imu.gyroGamma.toFixed(1)}`
      : '--';
  }

  // Mag & Env
  if (dom.liveMagXyz) {
    dom.liveMagXyz.textContent = live.mag.x !== null
      ? `${live.mag.x.toFixed(1)}, ${live.mag.y.toFixed(1)}, ${live.mag.z.toFixed(1)}`
      : '--';
  }
  if (dom.liveMagTotal) dom.liveMagTotal.textContent = fmt(live.mag.total, 2, ' µT');
  if (dom.liveOrient) {
    dom.liveOrient.textContent = live.orient.alpha !== null
      ? `${live.orient.alpha.toFixed(0)}°, ${live.orient.beta.toFixed(0)}°, ${live.orient.gamma.toFixed(0)}°`
      : '--';
  }
  if (dom.liveEnvMisc) {
    const luxTxt = live.light.lux !== null ? `${Math.round(live.light.lux)} lx` : '-- lx';
    const netTxt = live.env.netEffectiveType || '--';
    const batTxt = live.env.batteryPct !== null ? `${live.env.batteryPct}%` : '--%';
    dom.liveEnvMisc.textContent = `${luxTxt} / ${netTxt} / ${batTxt}`;
  }
}

// ============================================================================
// LocalStorage Persistence & Sample Recording
// ============================================================================
function loadSamples() {
  try {
    const raw = localStorage.getItem(CAL_STORAGE_KEYS.SAMPLES);
    if (!raw) {
      calState.samples = [];
      return;
    }
    const parsed = JSON.parse(raw);
    calState.samples = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('Failed to parse calibration samples:', e);
    calState.samples = [];
  }
}

function saveSamples() {
  try {
    localStorage.setItem(CAL_STORAGE_KEYS.SAMPLES, JSON.stringify(calState.samples));
  } catch (e) {
    console.warn('localStorage quota exceeded or unavailable:', e);
    alert('LocalStorage quota reached! Please download your CSV and clear old samples.');
  }
}

function buildSampleRow(captureMode) {
  const now = new Date();
  const floorName = (dom.calFloorName ? dom.calFloorName.value.trim() : '') || 'Unnamed Floor';
  const deviceTag = (dom.calDeviceTag ? dom.calDeviceTag.value.trim() : '') || guessDeviceTag();
  const siteLabel = dom.calSiteLabel ? dom.calSiteLabel.value.trim() : '';
  const note = dom.calFloorNotes ? dom.calFloorNotes.value.trim() : '';

  const round = (v, d = 4) => (v !== null && v !== undefined && !isNaN(v) ? Number(v.toFixed(d)) : '');

  return {
    timestamp_iso: now.toISOString(),
    epoch_ms: now.getTime(),
    device_tag: deviceTag,
    site_label: siteLabel,
    floor_name: floorName,
    position_note: note,
    capture_mode: captureMode,
    latitude: round(live.gps.lat, 7),
    longitude: round(live.gps.lng, 7),
    gps_accuracy_m: round(live.gps.accuracy, 2),
    gps_altitude_m: round(live.gps.altitude, 3),
    gps_altitude_accuracy_m: round(live.gps.altitudeAccuracy, 3),
    gps_heading_deg: round(live.gps.heading, 2),
    gps_speed_mps: round(live.gps.speed, 3),
    baro_pressure_hpa: round(live.baro.pressureHpa, 4),
    baro_isa_alt_m: round(live.baro.isaAltM, 3),
    baro_delta_alt_m: round(live.baro.deltaAltM, 3),
    accel_x: round(live.imu.accelX, 4),
    accel_y: round(live.imu.accelY, 4),
    accel_z: round(live.imu.accelZ, 4),
    accel_mag: round(live.imu.accelMag, 4),
    lin_accel_x: round(live.imu.linX, 4),
    lin_accel_y: round(live.imu.linY, 4),
    lin_accel_z: round(live.imu.linZ, 4),
    vertical_a_up: round(live.imu.aUp, 4),
    gravity_x: live.imu.hasGravity ? round(live.imu.gravX, 4) : '',
    gravity_y: live.imu.hasGravity ? round(live.imu.gravY, 4) : '',
    gravity_z: live.imu.hasGravity ? round(live.imu.gravZ, 4) : '',
    gyro_alpha_dps: round(live.imu.gyroAlpha, 3),
    gyro_beta_dps: round(live.imu.gyroBeta, 3),
    gyro_gamma_dps: round(live.imu.gyroGamma, 3),
    orient_alpha_deg: round(live.orient.alpha, 2),
    orient_beta_deg: round(live.orient.beta, 2),
    orient_gamma_deg: round(live.orient.gamma, 2),
    orient_absolute: live.orient.absolute === null ? '' : live.orient.absolute,
    webkit_compass_heading_deg: round(live.orient.webkitHeading, 2),
    quat_x: round(live.orient.quatX, 5),
    quat_y: round(live.orient.quatY, 5),
    quat_z: round(live.orient.quatZ, 5),
    quat_w: round(live.orient.quatW, 5),
    mag_x_ut: round(live.mag.x, 3),
    mag_y_ut: round(live.mag.y, 3),
    mag_z_ut: round(live.mag.z, 3),
    mag_total_ut: round(live.mag.total, 3),
    illuminance_lux: round(live.light.lux, 1),
    net_effective_type: live.env.netEffectiveType || '',
    net_type: live.env.netType || '',
    net_downlink_mbps: live.env.netDownlink !== null ? live.env.netDownlink : '',
    net_rtt_ms: live.env.netRtt !== null ? live.env.netRtt : '',
    battery_pct: live.env.batteryPct !== null ? live.env.batteryPct : '',
    battery_charging: live.env.batteryCharging === null ? '' : live.env.batteryCharging,
    user_agent: navigator.userAgent || ''
  };
}

function captureOneSample(mode = 'snapshot') {
  saveMetaPreferences();
  const row = buildSampleRow(mode);
  calState.samples.push(row);
  saveSamples();
  renderStoredSummary();
}

function startBurstCapture() {
  if (calState.isBurstActive || calState.isRecordingContinuous) return;
  saveMetaPreferences();

  const intervalMs = parseInt(dom.calSampleRate ? dom.calSampleRate.value : '500', 10) || 500;
  const totalCount = Math.max(10, Math.round(10000 / intervalMs));
  let done = 0;

  calState.isBurstActive = true;
  if (dom.calRecIndicator) {
    dom.calRecIndicator.classList.add('recording');
    dom.calRecIndicator.textContent = 'BURST REC';
  }
  if (dom.calBurstProgress) dom.calBurstProgress.style.display = 'flex';

  const step = () => {
    captureOneSample('burst_10s');
    done++;
    const pct = Math.min(100, (done / totalCount) * 100);
    if (dom.calBurstFill) dom.calBurstFill.style.width = `${pct.toFixed(1)}%`;
    if (dom.calBurstText) dom.calBurstText.textContent = `Recording ${done} / ${totalCount}...`;

    if (done >= totalCount) {
      clearInterval(calState.burstTimerId);
      calState.burstTimerId = null;
      calState.isBurstActive = false;
      if (dom.calRecIndicator) {
        dom.calRecIndicator.classList.remove('recording');
        dom.calRecIndicator.textContent = 'BURST SAVED';
      }
      setTimeout(() => {
        if (dom.calBurstProgress && !calState.isBurstActive) {
          dom.calBurstProgress.style.display = 'none';
        }
        if (dom.calRecIndicator && !calState.isRecordingContinuous && !calState.isBurstActive) {
          dom.calRecIndicator.textContent = 'STANDBY';
        }
      }, 1500);
    }
  };

  step();
  calState.burstTimerId = setInterval(step, intervalMs);
}

function toggleContinuousRecording() {
  if (calState.isBurstActive) return;

  if (calState.isRecordingContinuous) {
    clearInterval(calState.continuousTimerId);
    calState.continuousTimerId = null;
    calState.isRecordingContinuous = false;
    if (dom.btnCalContinuous) {
      dom.btnCalContinuous.classList.remove('recording');
      dom.btnCalContinuous.textContent = '▶ START CONTINUOUS';
    }
    if (dom.calRecIndicator) {
      dom.calRecIndicator.classList.remove('recording');
      dom.calRecIndicator.textContent = 'STANDBY';
    }
  } else {
    saveMetaPreferences();
    const intervalMs = parseInt(dom.calSampleRate ? dom.calSampleRate.value : '500', 10) || 500;
    calState.isRecordingContinuous = true;
    if (dom.btnCalContinuous) {
      dom.btnCalContinuous.classList.add('recording');
      dom.btnCalContinuous.textContent = '⏹ STOP RECORDING';
    }
    if (dom.calRecIndicator) {
      dom.calRecIndicator.classList.add('recording');
      dom.calRecIndicator.textContent = 'RECORDING';
    }
    captureOneSample('continuous');
    calState.continuousTimerId = setInterval(() => captureOneSample('continuous'), intervalMs);
  }
}

// ============================================================================
// Per-Floor Statistics & Stored Data Rendering
// ============================================================================
function computeStats(arr) {
  const nums = arr.filter(v => v !== '' && v !== null && v !== undefined && !isNaN(Number(v))).map(Number);
  if (nums.length === 0) return { count: 0, mean: null, min: null, max: null, std: null };
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const variance = nums.reduce((acc, x) => acc + Math.pow(x - mean, 2), 0) / nums.length;
  return { count: nums.length, mean, min, max, std: Math.sqrt(variance) };
}

function renderStoredSummary() {
  const samples = calState.samples;
  if (dom.calTotalSamples) dom.calTotalSamples.textContent = `${samples.length} SAMPLES`;

  // Render per-floor summary cards
  if (dom.calFloorSummaryList) {
    dom.calFloorSummaryList.innerHTML = '';

    if (samples.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cal-empty-state';
      empty.textContent = 'No floor calibration samples recorded yet. Name a floor above and press Snapshot, Burst, or Start Continuous.';
      dom.calFloorSummaryList.appendChild(empty);
    } else {
      const byFloor = new Map();
      samples.forEach(s => {
        const key = s.floor_name || 'Unnamed Floor';
        if (!byFloor.has(key)) byFloor.set(key, []);
        byFloor.get(key).push(s);
      });

      byFloor.forEach((rows, floorName) => {
        const altStats = computeStats(rows.map(r => r.gps_altitude_m));
        const baroStats = computeStats(rows.map(r => r.baro_pressure_hpa));
        const magStats = computeStats(rows.map(r => r.mag_total_ut));
        const devices = new Set(rows.map(r => r.device_tag)).size;

        const card = document.createElement('div');
        card.className = 'cal-floor-row';

        const info = document.createElement('div');
        info.className = 'cal-floor-row-info';

        const title = document.createElement('div');
        title.className = 'cal-floor-row-title';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = floorName;
        const countPill = document.createElement('span');
        countPill.className = 'cal-floor-count-pill';
        countPill.textContent = `${rows.length} rows · ${devices} dev`;
        title.appendChild(nameSpan);
        title.appendChild(countPill);

        const statsLine = document.createElement('div');
        statsLine.className = 'cal-floor-stats';
        const altPart = altStats.mean !== null
          ? `GPS Alt: ${altStats.mean.toFixed(2)}m (σ=${altStats.std.toFixed(2)}, ${altStats.min.toFixed(1)}..${altStats.max.toFixed(1)})`
          : 'GPS Alt: --';
        const baroPart = baroStats.mean !== null ? ` | Baro: ${baroStats.mean.toFixed(2)} hPa` : '';
        const magPart = magStats.mean !== null ? ` | |Mag|: ${magStats.mean.toFixed(1)} µT` : '';
        statsLine.textContent = `${altPart}${baroPart}${magPart}`;

        info.appendChild(title);
        info.appendChild(statsLine);

        const actions = document.createElement('div');
        actions.className = 'cal-floor-row-actions';

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn-hud-tiny btn-add-dest';
        dlBtn.textContent = '⬇ CSV';
        dlBtn.title = `Download CSV for ${floorName}`;
        dlBtn.addEventListener('click', () => exportFloorCsv(floorName));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-hud-tiny btn-danger-tiny';
        delBtn.textContent = '🗑';
        delBtn.title = `Delete samples for ${floorName}`;
        delBtn.addEventListener('click', () => deleteFloorSamples(floorName));

        actions.appendChild(dlBtn);
        actions.appendChild(delBtn);

        card.appendChild(info);
        card.appendChild(actions);
        dom.calFloorSummaryList.appendChild(card);
      });
    }
  }

  // Render last 8 rows preview table
  if (dom.calRecentTbody) {
    dom.calRecentTbody.innerHTML = '';
    const recent = samples.slice(-8).reverse();
    recent.forEach(r => {
      const tr = document.createElement('tr');
      const timeShort = r.timestamp_iso ? r.timestamp_iso.slice(11, 19) : '--';
      const cells = [
        timeShort,
        r.device_tag || '--',
        r.floor_name || '--',
        r.gps_altitude_m !== '' ? `${r.gps_altitude_m}m` : '--',
        r.gps_altitude_accuracy_m !== '' ? `±${r.gps_altitude_accuracy_m}` : '--',
        r.baro_pressure_hpa !== '' ? r.baro_pressure_hpa : '--',
        r.mag_total_ut !== '' ? r.mag_total_ut : '--',
        r.vertical_a_up !== '' ? r.vertical_a_up : '--'
      ];
      cells.forEach(val => {
        const td = document.createElement('td');
        td.textContent = String(val);
        tr.appendChild(td);
      });
      dom.calRecentTbody.appendChild(tr);
    });
  }
}

function deleteFloorSamples(floorName) {
  calState.samples = calState.samples.filter(s => (s.floor_name || 'Unnamed Floor') !== floorName);
  saveSamples();
  renderStoredSummary();
}

// ============================================================================
// CSV Conversion & Browser File Download
// ============================================================================
function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(columns, rows) {
  const header = columns.map(csvEscape).join(',');
  const body = rows.map(row => columns.map(col => csvEscape(row[col])).join(','));
  return [header, ...body].join('\r\n');
}

function triggerCsvDownload(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(str) {
  return (str || 'floor').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'floor';
}

function makeTimestampSlug() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function exportAllCsv() {
  if (calState.samples.length === 0) {
    alert('No samples recorded yet. Capture floor readings first.');
    return;
  }
  const csv = rowsToCsv(CSV_COLUMNS, calState.samples);
  const devSlug = slugify(dom.calDeviceTag ? dom.calDeviceTag.value : 'device');
  triggerCsvDownload(`aetherlock-all-floors-${devSlug}-${makeTimestampSlug()}.csv`, csv);
}

function exportFloorCsv(floorName) {
  const filtered = calState.samples.filter(s => (s.floor_name || 'Unnamed Floor') === floorName);
  if (filtered.length === 0) return;
  const csv = rowsToCsv(CSV_COLUMNS, filtered);
  const devSlug = slugify(dom.calDeviceTag ? dom.calDeviceTag.value : 'device');
  triggerCsvDownload(`aetherlock-${slugify(floorName)}-${devSlug}-${makeTimestampSlug()}.csv`, csv);
}

function exportSummaryCsv() {
  if (calState.samples.length === 0) {
    alert('No samples recorded yet. Capture floor readings first.');
    return;
  }

  // Group by (floor_name, device_tag) so multi-device calibration stays clean
  const groups = new Map();
  calState.samples.forEach(s => {
    const floor = s.floor_name || 'Unnamed Floor';
    const dev = s.device_tag || 'Unknown';
    const key = `${floor}|||${dev}`;
    if (!groups.has(key)) groups.set(key, { floor, dev, rows: [] });
    groups.get(key).rows.push(s);
  });

  const summaryCols = [
    'floor_name', 'device_tag', 'site_label', 'sample_count',
    'gps_alt_count', 'gps_alt_mean_m', 'gps_alt_std_m', 'gps_alt_min_m', 'gps_alt_max_m',
    'gps_alt_acc_mean_m', 'baro_hpa_mean', 'baro_hpa_std', 'baro_isa_alt_mean_m',
    'mag_total_mean_ut', 'illuminance_mean_lux', 'first_timestamp_iso', 'last_timestamp_iso'
  ];

  const summaryRows = [];
  const f = (v, d = 3) => (v !== null && v !== undefined && !isNaN(v) ? Number(v.toFixed(d)) : '');

  groups.forEach(({ floor, dev, rows }) => {
    const alt = computeStats(rows.map(r => r.gps_altitude_m));
    const altAcc = computeStats(rows.map(r => r.gps_altitude_accuracy_m));
    const baro = computeStats(rows.map(r => r.baro_pressure_hpa));
    const baroAlt = computeStats(rows.map(r => r.baro_isa_alt_m));
    const mag = computeStats(rows.map(r => r.mag_total_ut));
    const lux = computeStats(rows.map(r => r.illuminance_lux));

    summaryRows.push({
      floor_name: floor,
      device_tag: dev,
      site_label: rows[0].site_label || '',
      sample_count: rows.length,
      gps_alt_count: alt.count,
      gps_alt_mean_m: f(alt.mean, 3),
      gps_alt_std_m: f(alt.std, 3),
      gps_alt_min_m: f(alt.min, 3),
      gps_alt_max_m: f(alt.max, 3),
      gps_alt_acc_mean_m: f(altAcc.mean, 2),
      baro_hpa_mean: f(baro.mean, 4),
      baro_hpa_std: f(baro.std, 4),
      baro_isa_alt_mean_m: f(baroAlt.mean, 3),
      mag_total_mean_ut: f(mag.mean, 2),
      illuminance_mean_lux: f(lux.mean, 1),
      first_timestamp_iso: rows[0].timestamp_iso,
      last_timestamp_iso: rows[rows.length - 1].timestamp_iso
    });
  });

  const csv = rowsToCsv(summaryCols, summaryRows);
  triggerCsvDownload(`aetherlock-floor-summary-${makeTimestampSlug()}.csv`, csv);
}

// ============================================================================
// Event Listeners & Initialization
// ============================================================================
function initCalListeners() {
  if (dom.btnCalActivateSensors) {
    dom.btnCalActivateSensors.addEventListener('click', activateAllSensors);
  }
  if (dom.btnCalRefreshGps) {
    dom.btnCalRefreshGps.addEventListener('click', initGeolocationSensor);
  }

  // Floor preset chips
  if (dom.floorPresetChips) {
    dom.floorPresetChips.addEventListener('click', e => {
      const chip = e.target.closest('.cal-chip');
      if (!chip) return;
      const floorVal = chip.getAttribute('data-floor');
      if (dom.calFloorName && floorVal) {
        dom.calFloorName.value = floorVal;
      }
      document.querySelectorAll('.cal-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
    });
  }

  // Sync chip highlight if user types custom floor name
  if (dom.calFloorName) {
    dom.calFloorName.addEventListener('input', () => {
      const val = dom.calFloorName.value.trim().toLowerCase();
      document.querySelectorAll('.cal-chip').forEach(c => {
        const match = (c.getAttribute('data-floor') || '').toLowerCase() === val;
        c.classList.toggle('active', match);
      });
    });
  }

  if (dom.calDeviceTag) dom.calDeviceTag.addEventListener('change', saveMetaPreferences);
  if (dom.calSiteLabel) dom.calSiteLabel.addEventListener('change', saveMetaPreferences);

  if (dom.btnCalSnapshot) dom.btnCalSnapshot.addEventListener('click', () => captureOneSample('snapshot'));
  if (dom.btnCalBurst) dom.btnCalBurst.addEventListener('click', startBurstCapture);
  if (dom.btnCalContinuous) dom.btnCalContinuous.addEventListener('click', toggleContinuousRecording);

  if (dom.btnExportAllCsv) dom.btnExportAllCsv.addEventListener('click', exportAllCsv);
  if (dom.btnExportSummaryCsv) dom.btnExportSummaryCsv.addEventListener('click', exportSummaryCsv);
  if (dom.btnClearCalData) {
    dom.btnClearCalData.addEventListener('click', () => {
      if (calState.samples.length === 0) return;
      if (confirm(`Delete all ${calState.samples.length} stored floor samples from localStorage?`)) {
        calState.samples = [];
        saveSamples();
        renderStoredSummary();
      }
    });
  }
}

function initCalibrationLab() {
  cacheCalDom();
  initStarfield();
  loadMetaPreferences();
  loadSamples();
  initCalListeners();
  initNetworkAndBattery();
  renderStoredSummary();

  // Auto-bind non-prompt sensors & GPS
  window.addEventListener('devicemotion', handleDeviceMotion, true);
  window.addEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
  window.addEventListener('deviceorientation', handleDeviceOrientation, true);
  initGeolocationSensor();
  initGenericSensors();
  calState.sensorsStarted = true;

  // Refresh live readout UI smoothly at 5 Hz
  setInterval(renderLiveTelemetry, 200);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCalibrationLab);
} else {
  initCalibrationLab();
}
