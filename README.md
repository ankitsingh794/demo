# ⚡ AetherLock // Anime Geo-Lock Compass HUD

A futuristic anime sci-fi / magical HUD compass designed for real-world navigation with real hardware GPS, real device orientation, and instant switching between saved destinations.

---

## 🎯 Destinations & 15m Margin Switcher

Switch instantly between saved locations with one tap:

1. 🎓 **College Ground**: `22.576607° N, 88.427406° E`
2. 🏢 **Apartment 1**: `22.593239° N, 88.431552° E`
3. 🏠 **Apartment 2**: `22.5927222° N, 88.4312336° E`
* **Geo-Lock Error Margin**: `15.0 meters` (Configurable via CUSTOM button)

---

## ✨ Features & Architecture

1. **100% Real Hardware GPS & Orientation**:
   * All hardcoded simulations, virtual D-pads, and fake coordinates have been removed.
   * Directly uses `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true }` to track real satellite positions in real time as you walk.
   * Auto-listens to `deviceorientationabsolute` / `deviceorientation` (plus iOS sensor calibration) to rotate the compass blade in sync with your device heading.

2. **One-Tap Destination Switcher**:
   * Sleek anime cyberpunk pill buttons in the header to switch instantly between **College Ground**, **Apartment 1**, and **Apartment 2**.
   * Selecting a destination recalculates distance, forward azimuth bearing, North/East coordinate deltas ($\Delta N, \Delta E$), and margin countdown in real time.

3. **Centered Anime Mana Blade**:
   * The crystalline anime pointer is centered at `(0, 0)` in its SVG group and translated to the center of the magical circle dial, guaranteeing zero detachment or displacement.

4. **Continuous Telemetry HUD**:
   * **Distance Remaining**: High-visibility real-time readout in meters or kilometers.
   * **Distance to 15m Geo-Lock**: Real-time counter showing how many meters remain before crossing the 15m error margin threshold.
   * **Target Bearing & Device Facing**: Forward azimuth and device orientation.
   * **Live Position & Accuracy**: Hardware GPS coordinate fix and accuracy radius (e.g., `±3.0m`).

5. **15-Meter Geo-Lock Activation**:
   * When walking within 15 meters of the destination:
     * Anime lock-on brackets converge and pulse.
     * Status switches to `LOCKED // [DESTINATION NAME]`.
     * Telemetry turns neon emerald green (`#00ff9d`).
     * Sci-fi chime plays via Web Audio API.

---

## 🚀 How to Run

Open [index.html](file:///c:/Project/demo/index.html) in any mobile or desktop browser with location permissions enabled:
```powershell
python -m http.server 8000
```
