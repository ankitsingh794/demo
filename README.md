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

## 🏢 Z-Axis Elevation & Floor Level Tracker

A dedicated vertical telemetry module that measures changes in vertical height (Z-axis) to determine what floor you are currently on:

* **Real Altitude Tracking**: Reads `position.coords.altitude` and `altitudeAccuracy` directly from GPS hardware.
* **Barometric Pressure Sensor**: Detects micro-altitude changes via the hardware Barometer Generic Sensor API (`window.Barometer`, $\approx 8.43\text{m/hPa}$) when supported by the device.
* **Floor Level Determination**:
  - Baseline altitude $Z_0$ is automatically locked to Ground Floor (`G`) on first fix.
  - Computes relative elevation $\Delta Z = Z - Z_0$.
  - Maps height to floors based on standard architectural floor height ($3.0\text{ meters}$ per floor):
    - `G`: Ground Floor ($0\text{m}$)
    - `1F`, `2F`, `3F`, ...: Upper floors
    - `B1`, `B2`: Basements (below ground level)
* **Vertical Trend Dynamics**: Detects vertical velocity trends (`▲ ASCENDING`, `▼ DESCENDING`, `LEVEL STABLE`).
* **Vertical Mini-Gauge**: Real-time anime vertical gauge with central zero-marker and range of $\pm 15\text{m}$ ($\pm 5$ floors).
* **Calibration & Adjustment Controls**:
  - `SET GROUND`: Recalibrates current height/pressure as Ground Floor ($0\text{F}$).
  - `+1F` / `-1F`: Manual override step buttons for indoor multi-story navigation where GPS satellite visibility is obstructed.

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
