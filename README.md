# Bloxd Studio — local 3D scene studio

A local-first, browser-based **3D scene studio** built on the public Bloxd asset library. Build voxel worlds, place blocks, items, models and characters, sculpt terrain, light the scene and save it — everything runs offline in your browser. This build contains **the 3D renderer and scene editing only**: there is no keyframe system, no animation timeline, and no video/audio (MP4 / MP3) export.

## Run it

**Option A — standalone file.** Double-click **START-HERE.html** in Chrome, Edge or another modern desktop WebGL browser. Everything (assets, libraries, editor) is embedded in that one file; no install, account, CDN or internet connection is needed.

**Option B — local server.**

```bash
npm start            # serves the repo on http://localhost:8000
```

Then open http://localhost:8000/.

## What it can do

- **Asset library.** The complete public collection: 1,309 base block names / 4,032 block states, 1,110 item entries, 1,674 source-model choices, every texture PNG from the default pack plus live-client additions, 922 prefab builds (houses, trees, rocks, stands), and the classic Bob character. Search, group filters, states/internal toggle and pagination.
- **Build.** Place (B) and Remove (X) blocks with a live hover cursor, select any block in the scene and transform it individually (move / rotate / scale with gizmos, typed XYZ fields, 15° snap, +90° quarter turns), duplicate (Ctrl+D) and undo/redo (Ctrl+Z) everything.
- **Terrain.** Sculpting brushes — Raise, Lower, Flatten, Smooth, Erode, Terrace, Cliff, Road, Beach, River, Snow cover, Biome paint and Vegetation — with radius, strength, falloff and six biome palettes. One-click **world generation** in nine landscape styles (Mountains, Islands, Canyon & river, Rolling hills, Volcano, Mesas, Sand dunes, Stone pillars, Crater field), sizes 96 → 500, seeded and deterministic, with optional biome blending, trees and cliff vines.
- **Import.** Drag & drop or use the buttons: **3D models** (GLB, OBJ, STL, PLY) with an optional voxelizer, and **Bloxd schematics** (`.bloxdschem` binary, `.json`, `.schem`, `.vf` and studio project worlds). A translucent ghost preview follows the cursor — wheel lifts/lowers, R rotates, overlapping cells tint red, click commits, right-click/Esc cancels.
- **Characters.** A recreated classic Bob with a 10-joint pose rig (head, torso, shoulders, elbows, hips, knees), per-joint sliders, preset poses (Idle, Walk, Wave, Mine, Jump, T-pose), held-item selection with grip editing, four armor slots, and custom 64×64 skin PNGs.
- **FX.** Five GPU particle emitters (Fire, Smoke, Rain, Snow, Sparkle) with optional image sprites, plus imported PNG/JPG/WebP images placed as 3D panels.
- **Light & camera.** Draggable sun pad, azimuth/elevation/strength, ambient fill, sun tint, four light presets, sky color or full skybox image, shadows, distance fog, and camera views (Perspective, Front, Top, Side, Close-up) with FOV control and frame-the-scene.
- **Water.** Realistic welded water surfaces with scrolling wave normals, depth-based color, Fresnel sky reflection, sun glints and shoreline foam.
- **Projects.** Save / open a `.bloxd.json` project (world, objects, poses, lighting, camera view, custom textures, skybox, images — everything embedded, nothing leaves your browser).
- **Export.** One-click **PNG frame** — a clean still of the current view with editor helpers hidden. The export dialog shows a WYSIWYG preview with optional effects (background blur, smooth textures, cleaner edges via supersampling, image soften) and draggable, rotatable 2D text (10 font choices) / PNG image overlays.

## Not included (on purpose)

Keyframes, the timeline/playback transport, pose baking, camera keys and tours, lens-distortion keys, cinematic zone builds, onion skin, Gemini AI planning, video rendering (MP4/WebM), clip montage, soundtrack/MP3 export and any other animation-related machinery have been removed from this build.

## Project layout

```
index.html      editor markup
app.js          editor application (three.js scene, tools, panels)
style.css       editor styling
lib/            asset library, voxel world, character rig, terrain, water, FX, importers
vendor/         three.js, OrbitControls, TransformControls, GLTF/OBJ/STL/PLY loaders & exporter, fflate
assets/         catalog, textures, models, prefab data, default pack manifest
tools/          asset-library and prefab build scripts
START-HERE.html self-contained build of the whole editor (generated)
```

## Development

```bash
npm install      # dev tooling (esbuild for the standalone build)
npm start        # local server on :8000
npm run build    # regenerate START-HERE.html from index.html + style.css + app.js
```

`npm run build` bundles `app.js` (with `three` aliased to `vendor/three.module.js`), inlines `style.css` and the third-party license notices into `index.html`, and writes the standalone `START-HERE.html`.

## Assets

The full public default texture/model pack is included for local editing; block names, face mappings and states are cross-referenced with the public game documentation and client data. Bob's classic skin and rig are a reference-based recreation. See `ASSET-LIBRARY.md` for catalog coverage and `assets/manifest.json` for asset provenance.
