# Recreation prompts

Written for: someone who wants to rebuild this site with an AI coding assistant, one step at a time.

**How to use these:** paste the **Setup prompt** first, then go through the steps in order. Each step is self-contained, so you can paste it into a fresh chat if the old one gets long. Wait for each step to pass its **Check** before moving on. Replace `[Restaurant name]`, `[Tagline]` and `[Currency]` with your own values.

---

## Setup prompt (paste first)

```
I am building a walkable 3D beach restaurant booking website using Three.js and Vite.

Stack:
- Three.js (latest r18x) for rendering, Vite for dev and build
- postprocessing + n8ao (or three's own passes) for bloom, AO and sun shafts
- Plain HTML, CSS and JavaScript for the UI, no framework
- glTF/GLB models, compressed with @gltf-transform/cli (meshopt + WebP)

Rules for every step:
1. Keep all code modular: one file per scene area (street, building, hall, furniture, lighting, UI).
2. Make every change visible: after each step, show what the user should see and how to check it.
3. Use only CC0 or CC-BY assets. Record every model's name, author and licence in CREDITS.md.
4. Keep the guest in control. No forced tours and no pop-ups on arrival.
5. Performance first: target 60 fps on a mid-range laptop, and first frame under 4 s on a 50 Mbps connection.

Project name: [Restaurant name]. Tagline: [Tagline]. Currency: [Currency].
Start by creating the Vite project and an empty scene with a sky and a ground plane. Stop there and tell me what to check.
```

**Check:** `npm run dev` opens a page with a sky and a ground plane, no console errors.

---

## Step 1: Layout and camera

```
Create a layout for a beach restaurant:
- A road with a crossing, a promenade and street lamps running along the front
- The restaurant building set back from the road, with a central entrance
- The sea behind the building, with a beach strip between
Add a first-person walking camera: WASD or arrows to move, drag to look, click the floor to walk,
Shift to run. Walls and furniture should block the camera.
Give me a floor plan as a comment at the top of layout.js so I can check the measurements.
```

**Check:** you can walk from the street to the entrance and cannot walk through the walls.

---

## Step 2: Street and neighbours

```
Add a commercial street along the road:
- 12 to 18 hotel towers with lit windows (procedural canvas facades are fine)
- Cafés with striped awnings, glowing shopfronts and bistro tables
- Beach umbrellas and loungers on the sand side
- Palm trees along the promenade
Keep the number of draw calls low: instance repeated objects and merge static geometry.
```

**Check:** the street looks busy but the frame rate stays above 50 fps.

---

## Step 3: Building facade and entrance

```
Build the restaurant facade:
- Stone-clad walls (flagstone or sandstone texture)
- A tall carved timber panel above the entrance with the name [Restaurant name] in serif lettering
- A canopy over the doors with a thin strip light underneath
- Glass sliding doors, with a view into the hall through them
- Potted plants either side of the entrance
Add a "scroll to step inside" cue. The scroll moves the camera along a curved path through the doors.
```

**Check:** scrolling from the entrance moves the camera smoothly into the hall and stops just inside.

---

## Step 4: Dining hall interior

```
Build a warm, earthy bar-restaurant interior, about 36 m wide and 4.2 m high:
- Flagstone floor
- Lime-plaster walls, with a few arched niches
- Dark walnut beams across the ceiling, with reed-slat panels between them
- Full-height glass on the sea side, framed in walnut
- Free-standing carved walnut lattice (jali) screens between the glass panels
- A walnut plank strip under the bar area
- Olive trees in large terracotta pots, placed off the main walking path
Keep each element in its own file so I can move it later.
```

**Check:** the hall reads as warm and natural in daylight. Nothing floats, and nothing blocks the view to the sea.

---

## Step 5: Bar and lounge

```
Add a bar and lounge zone:
- A ribbed walnut bar counter with a brass foot rail and brass bar stools with leather seats
- Back-lit arched niches behind the bar holding bottles (use instanced lathe-turned bottles)
- A hanging brass glass rack holding wine glasses upside down
- A banquette along the lounge wall in rust velvet, with cushions
- Two cane-back armchairs in olive velvet for each lounge table
Velvet materials must not use a roughness map, or they look wrong.
```

**Check:** the bar and banquette look correct in both daylight and night.

---

## Step 6: Tables, chairs and place settings

```
Build the dining tables:
- Round walnut tables with fluted pedestals and marble or walnut tops
- A flower-shade lamp on each table
- Per seat: a plate, napkin, fork, knife and a wine glass
- Chairs: cane-back dining chairs, plus tub chairs for the window tables
Write a test script (check-place-settings.mjs) that fails if any two items on a table overlap,
or if any item hangs over the table edge. Run it after every change to the table layout.
```

**Check:** the test script passes for every table type. Every seat is clickable.

---

## Step 7: Sky, moods and lighting

```
Add three moods: Day, Sunset and Night.
Each mood sets:
- An HDR sky environment (for light and reflections), loaded lazily: load only the current mood at start, and fetch the others after the first frame
- A sun direction, colour and strength
- A fill light
- Shadow strength
Shadows: the sun's shadow map must follow the camera (about 30 m ahead) and snap to texels to stop shimmering.
Sunset: low sun at about 10 degrees, warm colour, raking light into the hall.
Night: a low moon, a few warm pools of light from the lamps, and a dark blue sky.
Add a mood switch at the top of the page (Day / Sunset / Night) that cross-fades the sky.
```

**Check:** each mood changes the sky, sun and shadows. The shadows stay sharp near the camera.

---

## Step 8: Colour grade and film look

```
Add a post-processing chain:
- Bloom (threshold about 1.6 so only lamps and sun glow)
- Screen-space sun shafts, with fewer steps when the sun is outside the view
- A colour grade per mood, applied as a 17x17x17 lookup table (LUT) at the end of the chain
- Film tone: split toning, an S-curve, a little vibrance, a soft vignette and light grain
- A sharpen pass
Add URL flags to turn each effect off (?grade=0, ?film=0, ?sharp=0) so I can compare.
```

**Check:** each mood has its own colour. Turning off the flags shows the difference.

---

## Step 9: Models: source, simplify, compress

```
Set up the asset pipeline:
- Put raw downloads in _raw/ (not in git)
- Simplify heavy models with gltf-transform (keep the original as *.orig.glb)
- Compress with: gltf-transform optimize --compress meshopt --texture-compress webp
- Put the results in public/assets/models
- Add each model's name, author and licence to CREDITS.md
Report the triangle count and file size before and after for each model.
```

**Check:** total scene triangles fall to about half, and the page loads in under 5 s on a fast connection.

---

## Step 10: Water

```
Add water:
- A sea with animated waves, a foam line on the shore and reflections of the sky
- A plunge pool with dark clear water and ripple rings where the water lands
- A small waterfall falling from rock lips into the pool, using ribbon meshes with streaks of foam
Keep the water shader lit and reflective. Indoors the sky reflection must be dimmed, or the pool turns pale blue.
```

**Check:** the sea shows the sky, and the pool is dark and clear.

---

## Step 11: Seat picking and booking UI

```
Add seat picking:
- Hover over a table or chair: a small tooltip shows the zone, the seat number and whether it is free
- Click a table or chair: a bar at the bottom shows the zone, a serif title, pills (seats, date, time), the minimum spend, and Prev / Next buttons
- Free-walk stays on: booking never forces the camera to move
- A "Floor plan" button shows a top-down view with a list of zones and free counts
Use a 200 ms hold for clicks in tests, so hover does not cancel the click.
```

**Check:** clicking any seat shows its bar, and the floor plan lists each zone with its free count.

---

## Step 12: Reservation sheet and confirmation

```
Build the reservation sheet:
- Two columns in a single card, with notched edges and a dotted perforation
- Left stub: zone, short description, table and seat numbers, minimum spend
- Right form: date, time, guests (stepper), name, phone, occasion chips, a one-line note
- Fit to 1600x900 with no scrolling. On a phone, stack the stub on top.
On submit, show a confirmation ticket with a drawn tick, a reference code, and an "Add to calendar" button that downloads an .ics file.
Save bookings to localStorage for now.
```

**Check:** the form fits 1600x900 with no scrolling. Submitting shows the ticket, and the .ics file opens in a calendar app.

---

## Step 13: Loader and first-frame speed

```
Make the first frame appear fast:
1. Render a poster image of the entrance view (a still from the 3D scene) and show it at once.
2. Fetch the frame photos and TV posters first, because they are visible early.
3. Hold heavy scene work until the poster is on screen (max 6 s), so the logo animation stays smooth.
4. Compile shaders before the first frame, with the render target set to the post-processing buffer, so the first frame does not recompile.
5. Decode textures off the main thread with ImageBitmapLoader.
Measure the time to first frame with a throttled network test at 50 Mbps. Target: under 4 s.
```

**Check:** the poster appears in under 1 s, and the scene is interactive in under 5 s.

---

## Step 14: Tests and screenshot checks

```
Set up headless screenshot checks:
- Use puppeteer-core with the installed Edge (or Chrome) at 1600x900
- Expose window.app with hooks: setPreset(mood), skip(), view(pos, target), seat(n), plan()
- Write one script that captures each scene (entrance, hall, seat, floor plan, bar) in each mood
- Fail the script if the console shows any error
Run it after every visual change and check the images before continuing.
```

**Check:** the script saves all screenshots with no console errors.

---

## Optional: video-to-3D pilot

```
I have a 30-second walkthrough video rendered from my 3D scene.
Write a prompt for an AI video tool that turns the video into a photorealistic walkthrough.
Requirements:
- Follow the camera path exactly: same speed, same turns, one shot, no cuts
- Keep the room layout, furniture and window positions as in the reference
- No people, nothing moving except the camera, TVs switched off
- Negative prompt: people, camera shake, motion blur, cuts, zoom, morphing furniture, text, watermark
Split the output into 10-second parts if the tool has a short limit.
```

**Check:** the video keeps the same room. Its furniture and window positions match the 3D scene.
