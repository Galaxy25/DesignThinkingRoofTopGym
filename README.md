# Cal Poly Recreation Center — Rooftop Outdoor Gym 3D Walkthrough

An interactive, full-3D architectural walkthrough of the proposed **~6,600 sq ft rooftop outdoor gym** at the **Cal Poly Recreation Center (Building 43)** in San Luis Obispo, CA.

**Live 3D Demo:** [https://galaxy25.github.io/DesignThinkingRoofTopGym/](https://galaxy25.github.io/DesignThinkingRoofTopGym/)

![Cal Poly Rooftop Gym 3D Preview](docs/preview.gif)

| Scan to Launch Live 3D Demo |
| :---: |
| <img src="docs/qr-code.png" alt="QR Code for Live 3D Demo" width="180" /> |

Built with **Three.js**, **Vite**, and **3d-tiles-renderer**, this app upgrades the original rooftop walkthrough into a presentation-ready 3D experience with realistic PBR materials, dynamic San Luis Obispo sky & lighting, a live **Before / After** roof comparison, and optional **Google Photorealistic 3D Tiles** integration.

---

## Visual Gallery

### Before & After Comparison (Pool Overlook)

| Existing Bare Roof (Before) | Proposed Rooftop Gym (After) |
| :---: | :---: |
| ![Existing Bare Roof](docs/screenshots/before-bare-roof.png) | ![Proposed Rooftop Gym — Pool Overlook](docs/screenshots/pool-overlook.png) |

### Key Views & Lighting

| First-Person Entry Deck | Strength Zone & Pull-Up Rig |
| :---: | :---: |
| ![First-Person Entry Deck](docs/screenshots/entry.png) | ![Strength Zone and Pull-Up Rig](docs/screenshots/strength-zone.png) |

| 35-Yard Sled & Sprint Track | Aerial Overview & Campus Context |
| :---: | :---: |
| ![35-Yard Sled Track](docs/screenshots/sled-track.png) | ![Aerial Overview](docs/screenshots/aerial.png) |

| Golden Hour Lighting & Evening Sconces |
| :---: |
| ![Golden Hour Lighting](docs/screenshots/golden-hour.png) |

---

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

To create a production build:

```bash
npm run build
npm run preview
```

---

## Key Upgrades & Features

- **Three Seamless Camera Modes**
  - **First Person (`1`)**: Walk the rooftop with `WASD` / Arrow keys, hold `Shift` to sprint, click the viewport for Pointer Lock mouse look (`Esc` to release), or drag-look / use the mobile touch thumbstick. Full wall-sliding collision detection matches all railings and equipment footprints.
  - **Free 3D Orbit (`2`)**: Smooth damped `OrbitControls` to inspect every piece of equipment, railing, and architectural detail from any angle.
  - **Aerial Overview (`3`)**: Elevated bird's-eye perspective across the Rec Center rooftop, pools, and surrounding San Luis Obispo hills.
- **Curated Presentation Viewpoints**
  - One-click smooth animated camera transitions to **Entry**, **Strength**, **Sled Track**, and **Poolside**.
- **Interactive Before / After Toggle (`B`)**
  - Instantly switch between the **Proposed Gym** (athletic turf, yardage markings, glass perimeter railings, full outdoor gym equipment) and the **Existing Bare Roof** (weathered membrane roof and existing rooftop mechanical units).
- **Dynamic Sky, Shadows & Time of Day**
  - Physical atmospheric sky, real-time soft shadows (`PCFSoftShadowMap`), ACES Filmic tone mapping, sky reflection environment map, and warm evening wall sconces across **Morning**, **Midday**, **Golden Hour**, and **Twilight**.
- **Interactive High-DPI Minimap**
  - Live player directional cone and FOV wedge, equipment footprints (reflecting Before / After state), yardage lines, nearby pool references, and **click-to-teleport** anywhere on the rooftop.
- **Self-Contained Local San Luis Obispo 3D Campus (No API Key Required)**
  - Works completely out of the box with zero configuration: features the Rec Center Building 43 massing, 50m lap pool & leisure pool with animated water, palm trees, patio furniture, real downloaded Cal Poly satellite imagery, San Luis Obispo elevation terrain, and OpenStreetMap campus buildings.

---

## Optional: Enable Live Google Photorealistic 3D Tiles

No API key is required for the default demo. If you also want to stream Google's live Photorealistic 3D Tiles mesh of Cal Poly and San Luis Obispo:

1. Create a Google Maps Platform API key in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Map Tiles API**.
2. Provide the key in either of two ways:
   - **In the app UI**: Click the subtle globe settings icon (`M`) in the top-right HUD, paste your API key, and click **Load Google 3D Tiles** (saved locally in `localStorage`).
   - **Via environment variable**: Copy `.env.example` to `.env` and set:
     ```env
     VITE_GOOGLE_MAPS_API_KEY=your_api_key_here
     ```
3. Use the **Environment Layer** toggle inside the drawer to switch between **Local Cal Poly Map**, **Google 3D Tiles**, and **Hybrid**, and dial in exact rooftop alignment using the live **Latitude**, **Longitude**, **Elevation Offset**, and **Heading** sliders.

---

## Controls Summary

| Input | Action |
| --- | --- |
| `W A S D` / Arrow Keys | Walk (First-Person mode) |
| `Shift` | Sprint (First-Person mode) |
| Click Viewport / Drag | Mouse look (Pointer Lock or drag fallback) |
| `1` / `2` / `3` | Switch First Person / Free 3D Orbit / Overview |
| `B` | Toggle Before / After (Proposed Gym vs. Bare Roof) |
| `M` | Open / close Google 3D Map drawer |
| Click Minimap | Smoothly teleport to that spot in First-Person mode |
