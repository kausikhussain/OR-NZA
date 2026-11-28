# The Wok — 3D walkable restaurant booking (making of)

A browser-based 3D beach restaurant you walk through to book a table. Every table and seat is clickable, the sun moves between **Day / Sunset / Night**, and booking happens by picking a seat and filling in a reservation sheet.

This repository documents **how it was made**: screenshots, the build process, and step-by-step prompts you can use to recreate it. The source code is kept in a separate private repository, so this one has **no source code**.

## Screenshots

All screenshots are taken at sunset.

| | |
|---|---|
| ![Entrance at sunset](screenshots/01-entrance-sunset.png) | ![Dining hall at sunset](screenshots/02-hall-sunset.png) |
| **Entrance.** Scroll to walk in. | **Dining hall.** Jali screens, walnut beams, and the sea behind the glass. |
| ![Seat selected at sunset](screenshots/03-seat-sunset.png) | ![Floor plan at sunset](screenshots/04-floor-plan-sunset.png) |
| **Seat selected.** The seat bar shows zone, minimum spend and availability. | **Floor plan.** Pick a zone or table and see what's free. |
| ![Bar side at sunset](screenshots/05-bar-sunset.png) | |
| **Bar side.** Warm pendant light, back-lit wall, TV screens. | |

## What it does

- Walk freely (WASD / arrows, drag to look, click the floor to walk) or scroll in from the entrance.
- Click any table or chair to see its zone, seats, minimum spend and availability.
- Switch the mood (Day / Sunset / Night); the lighting, sky and colour grade change with it.
- Floor plan view for choosing a table, then a two-pane reservation sheet (date, time, guests, name, phone, occasion, note).
- Confirmation ticket with a reference code and an "Add to calendar" file.

## Stack

- **Three.js** for rendering, with **Vite** as the dev server and bundler.
- Post-processing: bloom, screen-space sun shafts, soft shadows, a per-mood colour grade and film grain.
- **glTF / GLB** models, compressed with glTF-Transform (meshopt geometry, WebP textures).
- HDR sky environments, plus a sky-dome photo for crisp clouds.
- Plain HTML, CSS and JavaScript for the booking interface. No framework.
- Blender used for some model cleanup and planned global-illumination bakes.

## How it was made (short version)

The full story is in [docs/how-we-made-it.md](docs/how-we-made-it.md). The main phases:

1. **Layout and scene.** A beach strip with cafés and hotels as the street, and the restaurant as a single building: entrance, double-height dining hall, bar, terrace, pool and cabanas.
2. **Assets.** Free, licensed models from Sketchfab and Poly Haven. Each model is listed with its credit in [docs/CREDITS.md](docs/CREDITS.md). Models were simplified and compressed so the page loads quickly.
3. **Interior style.** Moved from dark granite and leather to a warm "bar restaurant" look: carved walnut, lime plaster, flagstone, velvet, cane and rattan.
4. **Lighting.** Sun and shadow follow the camera, and each mood has its own sky, fill light and grade.
5. **Booking flow.** Seat picking, floor plan, reservation sheet and confirmation, kept deliberately free-form so guests choose their own seat.
6. **Loading.** A poster frame appears first, then the heavy scene loads in the background. Textures are decoded off the main thread.
7. **Checks.** Every change was checked with headless-browser screenshots before moving on.

**Things that were tried and removed:** AI-generated photos projected onto the 3D scene caused flicker and lighting changes, so they were removed. An AI-video-to-Gaussian-splat route was explored as a pilot. Both are documented in the process write-up.

## Recreate it

Use the prompts in [docs/recreation-prompts.md](docs/recreation-prompts.md). They run in order, and each step ends with a check so you know it worked before moving on.

## Credits

3D models from Sketchfab are CC BY 4.0 and require attribution. Poly Haven assets are CC0. See [docs/CREDITS.md](docs/CREDITS.md).
