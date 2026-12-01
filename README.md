# ⚡ AetherLock // Anime Geo-Lock Compass HUD

A futuristic anime sci-fi / magical HUD compass designed for real-world navigation with real hardware GPS, real device orientation, instant destination switching, and an **interactive 15-second Hold Fill Sphere anchor feature**.

---

## 🎯 Destinations & 10m Margin Switcher

Switch instantly between saved locations with one tap:

1. 🎓 **College Ground**: `22.576607° N, 88.427406° E`
2. 🏢 **Apartment 1**: `22.593239° N, 88.431552° E`
3. 🏠 **Apartment 2**: `22.5927222° N, 88.4312336° E`
4. 📍 **College 1**: `22.575905° N, 88.427969° E`
5. 📍 **College 2**: `22.575548° N, 88.428161° E`
6. 📍 **College 3**: `22.576110° N, 88.427554° E`
7. 📍 **College 4**: `22.575888° N, 88.428034° E`
* **Custom Saved Destinations (`localStorage`)**: Tap **`+ ADD`** to paste single or multi-line coordinates in `lat,lng` format (e.g. `22.575905,88.427969`), with optional name/prefix. Added locations persist in browser `localStorage` as clickable destination pills with individual delete (`✕`) controls.
* **Geo-Lock Error Margin**: Default `10.0 meters` with instant 1-tap quick-select buttons (`2m`, `4m`, `6m`, `8m`, `10m`, `12m`, `14m`, `16m`, `18m`, `20m`) on the HUD and in the `CUSTOM` modal.

---

## ✨ 15-Second Hold Fill Sphere Feature

When walking inside the **10-meter circle** of the selected destination:
1. **Sphere Charge Initiated**:
   - The compass begins transforming into a 3D radiant anime **Aether Sphere**.
   - Liquid mana level visibly rises from the bottom of the dial to the top over 15 seconds.
   - An outer celestial progress arc and countdown readout (`HOLD: 0.0s / 15s`, `0% - 100%`) track the exact hold duration.
2. **Hold Requirement**:
   - You must hold your position inside the 10m zone for **15 consecutive seconds**.
   - If you leave the 10m zone before 15 seconds, the liquid sphere fill decays back.
3. **100% Solidification & Site Anchor**:
   - Upon completing the 15-second hold inside the 10m circle:
     - The compass blade fully solidifies into a radiant, celestial gold **Anchored Aether Sphere**.
     - A celebratory anime fanfare plays (synthesized via Web Audio API).
     - Banner proclaims: `✨ 100% SPHERE ANCHORED // LOCATION SECURED (15s COMPLETED)`.

## 🏢 Dynamic Z-Axis & Floor Position Engine (Kalman Filter Fusion)

A 100% dynamic, multi-sensor vertical tracking module that automatically switches floors in real time as you change physical position with your device:

* **Default 1st Floor (`1F`) Anchoring & Cross-Device Datum Calibration**:
  - Calibrated default floor-to-floor spacing at **$3.6\text{m}$/floor** (verified across Ground Floor $\rightarrow$ 5th Floor multi-floor Android survey: $+0.0\text{m} \rightarrow +18.0\text{m}$).
  - Stabilizes the initial per-device baseline over the first 4 GPS fixes and classifies floors strictly using **relative $\Delta Z$** (rejecting cross-device absolute offsets between Android **WGS84** ellipsoidal height e.g. `-31.8m` and iOS **MSL** orthometric height e.g. `+6m`–`+15m` per device).
  - Automatically fetches initial altitude and anchors as **1st Floor (`1F` / $+3.6\text{m}$)** (`SET 1F` / `SET G` manual overrides available anytime).
* **1D Extended Kalman Filter (EKF) + Outlier Spike Gate**:
  - Fuses high-frequency vertical accelerometer motion with median-windowed GPS altitude and barometric pressure, plus a 3-fix sustained jump gate rejecting transient indoor multipath spikes.
  - Dynamically weights measurement noise covariance ($R$) from native iOS `altitudeAccuracy` or conservative horizontal-derived uncertainty on Android Chrome where `altitudeAccuracy` is omitted, while evaluating GPS-only floor changes cleanly on iOS Safari before IMU permissions are granted.
* **Elevation Enhancement Parameters (`⚙️ TUNE`)**:
  - **Floor Clearance Height**: Adjustable from $2.5\text{m}$ to $5.0\text{m}$ (calibrated default **$3.6\text{m}$**).
  - **Motion Sensitivity Gain**: Multiplier from $0.5\times$ to $2.5\times$ (default $1.2\times$).
  - **Noise Filter Mode**: Toggle between Adaptive Kalman Filter, Medium Smoothing, or Raw Sensors.
  - **Quick Floor Anchors**: One-tap buttons `SET 1F` and `SET G` to re-anchor anytime.
* **Real-Time Inertial Motion Tracking (`DeviceMotionEvent`)**:
  - Extracts linear vertical acceleration ($a_v$) relative to gravity independent of phone tilt.
  - **Stair Climbing & Descent Detection**: Detects stair step impulses ($\approx +0.19\text{m}$ / step) to trigger dynamic floor transitions.
* **Continuous GPS Fused Location Polling**:
  - Continuously queries GPS altitude (`maximumAge: 0`) every 2.5 seconds.
* **Dynamic Audiovisual Feedback**:
  - Proportional hysteresis deadband ($56\%$ of floor height, $\approx 2.02\text{m}$ at $3.6\text{m}$/floor) prevents boundary jitter.
  - Harmonic floor chime (`playFloorShift`) and neon anime glow (`.floor-shifted`) on floor changes.

---

## 🧭 Hardware GPS & Telemetry

* **100% Real Hardware GPS**: Uses `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true }`.
* **Hardware Orientation**: Connects to phone gyro/magnetic compass sensors.
* **Continuous Real-Time Telemetry**:
  - Distance remaining in meters/km.
  - Live distance remaining to enter the 10m margin (e.g. `+4.2m outside 10m margin` $\rightarrow$ `-6.5m inside 10m zone`).
  - True bearing, device facing, GPS accuracy, and North/East meter displacement offsets ($\Delta N, \Delta E$).

---

## 📊 Floor Altitude Calibration Data Lab (`#/calibrate`)

Integrated into the single-page application via client-side hash routing (`#/compass` ↔ `#/calibrate`, accessible from the top nav bar or `📊 LAB` button), collecting referential multi-device floor data in `localStorage` and exporting CSV datasets:

* **Custom Floor Naming & Device Tagging**: Name any floor freely (e.g., `Ground Floor`, `1st Floor`, `Basement 1`, `Rooftop`, `Lab`) or tap presets, with an editable `Device Tag` and `Site Label` for combining data across multiple phones/browsers.
* **Comprehensive Chrome / Browser Sensor Capture (50+ CSV Columns)**:
  - **Geolocation**: `latitude`, `longitude`, `gps_accuracy_m`, `gps_altitude_m`, `gps_altitude_accuracy_m`, `gps_heading_deg`, `gps_speed_mps`
  - **Barometer**: `baro_pressure_hpa`, `baro_isa_alt_m`, `baro_delta_alt_m`
  - **IMU / Motion**: `Accelerometer`, `LinearAccelerationSensor`, `GravitySensor`, `Gyroscope`, `DeviceMotionEvent`, and vertical linear acceleration `vertical_a_up`
  - **Orientation & Magnetometer**: `AbsoluteOrientationSensor` quaternions (`quat_x..w`), Euler angles (`orient_alpha/beta/gamma`), `webkitCompassHeading`, plus 3-axis `Magnetometer` flux (`mag_x_ut`, `mag_y_ut`, `mag_z_ut`, `mag_total_ut`)
  - **Environmental Context**: `AmbientLightSensor` (`illuminance_lux`), `NetworkInformation` (`net_effective_type`, `net_type`, `net_downlink_mbps`, `net_rtt_ms`), `Battery` API, and `user_agent`
* **Capture Modes**: Instant `SNAPSHOT (1 ROW)`, `10s BURST CAPTURE`, and `START CONTINUOUS` (1 Hz / 2 Hz / 5 Hz).
* **LocalStorage & CSV Downloads**:
  - `⬇ DOWNLOAD ALL CSV` (all raw samples across all floors)
  - `📊 FLOOR SUMMARY CSV` (per-floor, per-device mean, std-dev, min, and max statistics)
  - Per-floor `⬇ CSV` download buttons and individual floor delete controls.

---

## 🚀 How to Run

Open [index.html](file:///c:/Project/demo/index.html) in any mobile or desktop browser:
```powershell
python -m http.server 8000
```
