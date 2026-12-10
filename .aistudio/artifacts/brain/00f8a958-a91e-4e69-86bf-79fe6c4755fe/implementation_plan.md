# Level 06: Lily Pond Sanctuary — Rapier3D Physics & 3D Floating Cube Cage Plan

Level 06 (**Lily Pond Sanctuary**) establishes a **Rapier3D physics and collision engine** first, then builds a full **6×6×6 volumetric 3D floating puzzle cage** inside it where `2×1` blocks across all three axes (**East–West**, **North–South**, and **Up–Down**) collide physically and slide strictly along their own long axes to free a **Golden Honeycomb** target block.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Rapier3D (`@dimforge/rapier3d-compat`) is installed. All confirmed Phase 1 specifications plus the Rapier physics-first architecture are incorporated below—approve to begin implementation.

- **Confirmed Decision 1 — Rapier3D Collision & Physics First**: Built before spawning floating cubes—every cage wall, escape doorway frame, and `2×1` block is backed by a Rapier3D rigid body and cuboid collider (`@dimforge/rapier3d-compat`), driving swept collision detection and axis-constrained sliding.
- **Confirmed Decision 2 — 6×6×6 Floating Cage**: Full `6 × 6 × 6` volumetric grid (`X: 0..5, Y: 0..5, Z: 0..5`) inside a visible transparent glass cage matching Level 02's scale, with blocks suspended across multiple heights (`Y` layers `0..5`).
- **Confirmed Decision 3 — Camera Orbit Around Cage Center**: Orbit pivot is locked to the **center of the 6×6×6 cage**. **Left-click drag on empty space** and **Middle-click drag anywhere** smoothly rotate/orbit the camera around the cage center; **Left-click on any 2×1 block** selects and drags it along its constrained axis through Rapier collision resolution; **mouse wheel** zooms.
- **Confirmed Decision 4 — Golden Honeycomb Theme & Unlock**: Target `2×1` block uses a procedural **Golden Honeycomb** skin (`MeshLambertMaterial` across all 2×1 blocks), and clearing Level 06 unlocks **Golden Honeycomb** in the hub **Change Skin** selector and registers **06. Lily Pond Sanctuary** in the **`Tab` Completed Levels** list.
- **Confirmed Decision 5 — Portal Title**: Portal 06 retains the name **Lily Pond Sanctuary** in the Sunny Meadow biome.

---

## 1. Overview & Core Concept

- **What It Does**:
  - **Phase 1 — Rapier3D Collision World**: Initializes an isolated zero-gravity `RAPIER.World` inside the lazy-loaded Level 06 experience, constructing fixed colliders for the 6×6×6 glass boundary (with a real physical opening at the East escape gate) and dynamic/kinematic axis-locked cuboid colliders for every floating block.
  - **Phase 2 — 3D Volumetric Floating Puzzle**: Renders 3-orientation floating blocks (`2×1×1` along `X`, `1×1×2` along `Z`, and `1×2×1` vertical along `Y`) synced 1:1 to their Rapier bodies. Players maneuver vertical pillars and horizontal sliders through Rapier-resolved swept collisions to align the Golden Honeycomb block with the exit gate at `(x = 4, y = 2, z = 2)`.
  - **Phase 3 — Progression & Skin Reward**: Completing Level 06 awards the **Golden Honeycomb** cube skin for both 50×50 biomes and enables quick replay from the `Tab` Completed Levels menu.
- **Target Audience**: Players entering Portal 06 in the Sunny Meadow biome who want tactile, physically collided 3D spatial deduction.
- **Key Value**: True physical collision feedback across all three axes paired with effortless center-anchored orbiting and zero-jitter axis sliding.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Entering Level 06 & Physics Initialization**:
   - Stepping onto the **Lily Pond Sanctuary** pad in Sunny Meadow and pressing `E` / `Enter` opens the level and asynchronously boots the browser-side Rapier WASM physics world before the first frame of floating cubes becomes interactive.
2. **Inspecting 3D Layers (Center-Anchored Orbit & Zoom)**:
   - Dragging with **Middle-click anywhere** or **Left-click on empty space** orbits the camera smoothly around the exact center of the 6×6×6 cage so clearances behind and underneath floating blocks are easy to read.
   - Scrolling the mouse wheel zooms smoothly in or out (no zoom preset buttons in the HUD).
3. **Physics-Collided Sliding Across 3 Axes**:
   - **Pointer Drag**: Left-clicking any 2×1 cube selects it and projects its constrained world axis (`+X`, `+Y`, or `+Z`) onto screen space. Each drag delta is fed to Rapier's swept collider solver against the fixed cage walls and neighboring blocks—stopping crisply on physical contact before snapping cleanly to integer 3D grid slots on release.
   - **Keyboard & HUD**: `Tab` cycles the active block; `A/D` slides `X` blocks, `W/S` slides `Z` blocks, and `Q/E` (plus HUD Up/Down buttons) slides vertical `Y` blocks. Physical contact with an obstacle plays a subtle bump cue and locks progress at the collision boundary.
4. **Victory & Golden Honeycomb Unlock**:
   - Sliding the **Golden Honeycomb** block through the physically open East escape doorway (`x = 4, y = 2, z = 2`) glides it clear of the cage, unlocks and equips **Golden Honeycomb** in **Change Skin**, and adds **06. Lily Pond Sanctuary** to the **`Tab` Completed Levels** list.

### Visual Identity & Theme

- **Scene Atmosphere**: Sunny-meadow sky sanctuary (`HemisphereLight` + warm directional sunlight + soft horizon fog) framing the suspended 6×6×6 glass cage above a carved limestone and moss plinth.
- **Cage & Axis Readability**:
  - Visible transparent glass panels (`depthWrite: false`) with structural corner struts and subtle volumetric grid ticks so suspended `Y` depths remain clear without visual clutter.
  - All `2×1` blocks use **`THREE.MeshLambertMaterial`**:
    - **Target Block (`2×1×1` along X)**: Golden Honeycomb hex-cell amber & honey-gold glow.
    - **X-Axis Blocks (`2×1×1`)**: Warm bronze/amber directional slide rails.
    - **Z-Axis Blocks (`1×1×2`)**: Cool sky-cyan directional slide rails.
    - **Y-Axis Blocks (`1×2×1`)**: Emerald/jade vertical lift rails so floating vertical blocks are immediately distinguishable.
- **HUD Discipline**: Compact top-left status card (`06. Lily Pond Sanctuary · Moves · Selected Block · Axis`) and collapsible bottom dock (`Hide Controls (H)`) with block cycle, axis slide buttons, `Reset (R)`, `Sound`, and `Biome (Esc)`.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Rapier3D (`@dimforge/rapier3d-compat`) Swept Collision Solver & Lazy Loading**
  - *Chosen Approach*: Keep Rapier strictly inside the lazy-loaded Level 06 view (initialized asynchronously on the browser only, never in SSR or the initial hub bundle) using a zero-gravity `RAPIER.World` with fixed cage-wall colliders, axis-locked `2×1` kinematic rigid bodies, and `KinematicCharacterController` (`computeColliderMovement`) / shape-casting to clamp every drag and step.
  - *Why*: Delivers genuine, deterministic 3D physics collision handling for every wall, doorway cutout, and neighboring block while keeping the initial app bundle under 1 MB and preserving clean SSR builds.
  - *Alternatives Considered*: Pure grid-array math without a physics engine (rejected because the requirement specifies Rapier physics and collision handling first), or eager root bundling (rejected due to bundle budget and SSR WASM execution risk).

- **Decision 2 — Custom Center-Anchored Spherical Orbit vs. Standard OrbitControls**
  - *Chosen Approach*: Custom spherical `(theta, phi, zoom)` damping anchored strictly at `(0, 3.0, 0)` driven by left-drag on empty space and middle-drag everywhere (suppressing browser middle-click auto-scroll).
  - *Why*: Eliminates raycast-vs-controls conflict during left-click 3D block dragging and guarantees the camera always stays centered on the cage.

- **Decision 3 — Pre-Verified Solvable 6×6×6 Floating Puzzle Layout**
  - *Chosen Approach*: Construct and BFS-verify a multi-layered 6×6×6 floating puzzle (~12–16 minimum moves) where vertical `Y` pillars and horizontal `X`/`Z` blocks interlock in all three dimensions before matching their exact initial poses in the Rapier world.
  - *Why*: Guarantees zero unreachable states or accidental shortcuts while honoring physical collision bounds at every step.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        GameState (Angular Signals)                      │
│  viewMode ('level-06') · levelSixCompleted · honeycombSkinUnlocked      │
│  equippedHubSkin ('golden-honeycomb') · completedLevels (Tab Revisit)   │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ (@defer lazy-loaded Level 06 chunk)
           ┌─────────────────────────┴──────────────────────────┐
           ▼                                                    ▼
┌──────────────────────────────────┐ ┌────────────────────────────────────┐
│           LevelSixView           │ │           LevelSixEngine           │
│  ├─ Async Rapier Boot State      │ │  ├─ Center-Anchored Orbit & Zoom   │
│  ├─ Collapsible Control Dock     │ │  ├─ 6×6×6 Glass Cage & Exit Gate   │
│  ├─ Tab Cycle & Axis Slide UI    │ │  ├─ MeshLambertMaterial 2×1 Cubes  │
│  └─ Victory & Skin Unlock Modal  │ │  └─ Raycast Axis Drag & Grid Snap  │
└──────────────────────────────────┘ └─────────────────┬──────────────────┘
                                                       │ 1:1 Pose & Slide
                                                       ▼
                                     ┌────────────────────────────────────┐
                                     │        Rapier3D Physics World      │
                                     │  ├─ Fixed 6-Wall Cage + Exit Gap   │
                                     │  ├─ Axis-Locked 2×1 RigidBodies    │
                                     │  └─ Swept Collision Solver (KCC)   │
                                     └────────────────────────────────────┘
```

### Data Model & State Mapping

- **Rapier Cage & Block Entities**:
  - **Cage Boundary Bodies**: 6 fixed `RigidBodyDesc.fixed()` colliders enclosing `[0..6] × [0..6] × [0..6]` world units, with the East wall split around `[x = 6, y = 2..3, z = 2..3]` to create a real physical escape doorway.
  - **Floating Block Entities**: `{ id, label, axis: 'x' | 'y' | 'z', x, y, z, isTarget }` each paired with a `RigidBody` (rotation locked + translation enabled only on `axis`) and a slightly inset cuboid collider (`halfExtents` sized cleanly to prevent false seam snagging on adjacent grid lanes).
- **Collision & Snap Lifecycle**:
  - During pointer drag, screen motion projects onto the block's world `axis` vector; Rapier computes the maximum collision-free displacement via swept collision against cage walls and sibling blocks, updates the Three.js mesh and Rapier body translation together, and snaps cleanly to the nearest integer 3D grid coordinate on release (and on keyboard/HUD step nudges).
- **Hub Skin & Tab Integration**:
  - `HubPlayerSkin` adds `'golden-honeycomb'`; the 50×50 hub scene mounts the procedural Golden Honeycomb `MeshLambertMaterial` cube alongside Basalt, 7-Ball Dice, and Halloween Brain; the HUD exposes it in **Change Skin** and **Completed (Tab)**.
