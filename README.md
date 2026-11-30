# ⚡ AetherLock // Anime Geo-Lock Compass HUD

A futuristic anime sci-fi / fantasy magical HUD compass designed to lock onto a specific geographic coordinate (`22.576607° N, 88.427406° E` in Kolkata) with real-time continuous telemetry and a **15-meter error margin** geo-lock verification suite.

---

## 🎯 Target Coordinate & 15m Margin

* **Destination Coordinates**: `22.5927222° N, 88.4312336° E`
* **Geo-Lock Error Margin**: `15.0 meters` (Configurable via EDIT button)
* **Status**: Continuous live calculation via **Haversine Distance** & **Forward Azimuth Bearing** equations.

---

## ✨ What's New & Fixed

1. **Needle Centering Fixed (No Detachment)**:
   * The needle has been redesigned with its pivot centered at `(0, 0)` and placed in a dedicated SVG group with `translate(200, 200)` inside the 400x400 SVG canvas.
   * CSS `transform-origin` scaling artifacts have been removed, ensuring the glowing anime blade remains centered on the dial regardless of window size, scaling, or display DPI.

2. **Anime Aesthetic & Magical Circle**:
   * Glowing neon cyan (`#00f2fe`), deep midnight indigo (`#070b14`), and cyber magenta (`#ff007f`).
   * Hexagram rune rings, astrological circles, and bilingual Kanji/English cardinal markers:
     * **北 N** (Crimson radiant glow)
     * **東 E**
     * **南 S**
     * **西 W**
   * Floating starlight / mana particles rendered on an HTML5 canvas.
   * Glowing crystalline blade pointer with an anime plasma core.

3. **Continuous Real-Time Telemetry HUD**:
   * **Distance Remaining**: High-visibility hero readout with live decimal precision (e.g., `24.5 METERS`).
   * **Distance to 15m Geo-Lock**: Displays exact distance remaining before crossing the 15m threshold (e.g., `+9.5m outside 15m margin` -> `-8.9m inside margin`).
   * **Proximity Gauge**: Visual fill bar that dynamically charges as you get closer to the destination.
   * **Target Bearing & Device Facing**: Live forward azimuth angle (e.g., `218° SW`) and device orientation (e.g., `045° NE`).
   * **Coordinate Deltas**: Real-time North/South ($\Delta N$) and East/West ($\Delta E$) offsets in meters.
   * **Current Position**: Live 6-digit latitude and longitude telemetry.

4. **15-Meter Geo-Lock Activation ("TARGET GEO-LOCKED")**:
   * When distance $\le 15\text{m}$:
     * Hexagonal anime reticle brackets converge and pulse around the compass.
     * Status switches to `[ GEO-LOCKED (IN 15m) ]`.
     * Telemetry deck illuminates in vivid neon emerald green (`#00ff9d`).
     * Sci-fi audio chime plays via Web Audio API.

5. **Built-in Error Margin Test Controls (Simulator)**:
   * Test presets:
     * 🎯 **Inside Spot (6m)**: Immediately tests the 15m geo-lock state.
     * ⚠️ **At 15m Edge (14m)**: Tests the boundary condition.
     * 🚶 **Outside (24m)**: Tests walking into the lock zone.
     * 📍 **Real Device GPS**: Activates live hardware GPS tracking.
   * **D-Pad / Keyboard WASD**: Step 1m, 5m, or 15m in any cardinal direction.
   * **Heading Slider**: Rotate device facing (0° to 359°) to verify the needle compensates smoothly.

---

## 🚀 How to Run

Open [index.html](file:///c:/Project/demo/index.html) in any browser (Chrome, Edge, Firefox, Safari).
