# ⚡ AetherLock // Anime Geo-Lock Compass HUD

A futuristic anime sci-fi / magical HUD compass designed for real-world navigation with real hardware GPS, real device orientation, instant destination switching, and an **interactive 15-second Hold Fill Sphere anchor feature**.

---

## 🎯 Destinations & 10m Margin Switcher

Switch instantly between saved locations with one tap:

1. 🎓 **College Ground**: `22.576607° N, 88.427406° E`
2. 🏢 **Apartment 1**: `22.593239° N, 88.431552° E`
3. 🏠 **Apartment 2**: `22.5927222° N, 88.4312336° E`
* **Geo-Lock Error Margin**: `10.0 meters` (Configurable via CUSTOM button)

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

## 🏢 Dynamic Z-Axis & Floor Position Engine (Sensor Fusion)

A 100% dynamic, multi-sensor vertical tracking module that automatically switches floors in real time as you change physical position with your device:

* **Real-Time Inertial Motion Tracking (`DeviceMotionEvent`)**:
  - Uses the smartphone's accelerometer and gravity vector to extract linear vertical acceleration ($a_v$) independent of phone tilt.
  - **Stair Climbing & Descent Detection**: Detects vertical stair strides ($\approx +0.19\text{m}$ / step). Climbing a standard flight of 15–16 steps ($\approx 3.0\text{m}$) automatically triggers a dynamic transition from `G` to `1F`, `2F`, etc.
  - **Elevator & Movement Dynamics**: Tracks vertical velocity ($v_z$) and displacement over time.
* **Continuous GPS Fused Location Provider**:
  - Aggressively queries GPS altitude (`position.coords.altitude`) with `maximumAge: 0` every 2.5 seconds to continuously feed fresh elevation data.
  - Smooths GPS altitude via an Exponential Moving Average (EMA) and fuses it with inertial tracking.
* **Hardware Barometric Pressure (`window.Barometer`)**:
  - Detects micro-altitude variations ($\approx 8.43\text{m/hPa}$) on devices equipped with an air pressure sensor.
* **Dynamic Floor Determination & Hysteresis**:
  - Height per floor: $3.0\text{ meters}$.
  - Floor threshold hysteresis ($1.8\text{m}$ margin) prevents bouncing near floor boundaries.
  - Automatic floor transition chime (`playFloorShift`) and neon anime glow animation (`.floor-shifted`) when the device moves to a new floor.
* **Zero Hard-Coded Buttons**: All floor transitions happen automatically from live physical movement. A single `RE-ZERO` button allows re-anchoring your baseline if desired.

---

## 🧭 Hardware GPS & Telemetry

* **100% Real Hardware GPS**: Uses `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true }`.
* **Hardware Orientation**: Connects to phone gyro/magnetic compass sensors.
* **Continuous Real-Time Telemetry**:
  - Distance remaining in meters/km.
  - Live distance remaining to enter the 10m margin (e.g. `+4.2m outside 10m margin` $\rightarrow$ `-6.5m inside 10m zone`).
  - True bearing, device facing, GPS accuracy, and North/East meter displacement offsets ($\Delta N, \Delta E$).

---

## 🚀 How to Run

Open [index.html](file:///c:/Project/demo/index.html) in any mobile or desktop browser:
```powershell
python -m http.server 8000
```
