# How we made it

Written for: developers and 3D artists who want to see the decisions behind a walkable restaurant booking site, including the dead ends.

## 1. Start with the goal

The brief: a 3D restaurant on a beach that a guest can walk through, see the view, and book a table by clicking the seat they like. Realism came first. Stylised or cartoon looks were rejected early on.

Rules that shaped everything after:

- **The guest stays in control.** No forced tour and no booking pop-up on arrival. Walk freely, click what you want, and open the reservation form only when you choose a seat.
- **Real assets beat hand-made shapes.** Licensed models from Sketchfab and CC0 assets from Poly Haven were used wherever they fit. Procedural meshes filled the gaps.
- **Fast loading matters as much as looks.** A still frame shows first, then the scene loads in the background.

## 2. Build the world in layers

1. **Street.** A commercial beach strip: road, crossing, promenade, lamps, cafés with awnings, hotel towers, beach umbrellas and loungers.
2. **Restaurant building.** Entrance, double-height dining hall, bar, outdoor terrace, pool and cabanas. The street was kept while the interior was rebuilt several times.
3. **Furniture and plants.** Tables, chairs, armchairs, bar stools and pendant lamps, plus olive trees, palms and potted plants.
4. **Water.** A lit water shader with reflections and ripples, for the plunge pool and the sea.

## 3. Interior style: from dark to warm

The first interior was dark charcoal granite with black timber. After seeing a reference "ethnic bar restaurant" render, the look moved to warm and earthy:

- Carved walnut panels and beams
- Lime plaster walls
- Flagstone floor
- Rust velvet banquettes and olive-green cushions
- Cane and rattan chairs, woven pendant lamps
- Jali (carved lattice) screens between the tables and the sea
- A ribbed walnut bar with a brass foot rail and bottle niches lit from behind

Materials were swapped in one pass. Velvet had to be set up without a roughness map, or it looked wrong.

## 4. Models: get them light enough to load

Downloaded models were heavy, so each was cleaned up:

- Simplified where the detail was not visible at the camera distances used.
- Compressed with glTF-Transform (meshopt for geometry, WebP for textures).
- Repeated models (chairs, glasses, leaves) were instanced rather than copied.
- Each source file and its licence are listed in [CREDITS.md](CREDITS.md).

Result: the scene holds roughly 5 million triangles after simplification, down from about 9 million.

## 5. Lighting and mood

Three moods (Day, Sunset, Night) share one scene. Each mood sets:

- A sky environment map (HDR) for light and reflections, plus a sky-dome photo for sharp clouds
- Sun direction, colour and strength, tuned so the sunset light raked into the hall
- Fill light and shadow strength
- A colour grade, applied as a lookup table, and film-style tone and grain

The sun's shadow map follows the camera, so shadows stay sharp near the guest. Sun shafts are screen-space rays, with a step count reduced when the sun is not in view.

## 6. Booking flow

- **Seat picking.** Hover shows a tooltip with the zone and status. Click selects the seat and opens a bar with zone, minimum spend and availability.
- **Floor plan.** A top-down view for choosing a zone or table, with free-seat counts per zone.
- **Reservation sheet.** A two-column ticket: the stub shows the table and minimum spend, the form takes date, time, guests, name, phone, occasion and note. Sized to fit a 1600×900 screen without scrolling.
- **Confirmation.** A ticket with a reference code and an "Add to calendar" file.

## 7. Loading

1. A poster image of the entrance view appears at once.
2. Frame photos and TV videos are fetched first, because they are visible early.
3. Heavy scene work waits until the poster is shown, so the logo animation stays smooth.
4. Shaders are compiled before the first frame, so the first frame does not stall.
5. Textures are decoded off the main thread.

Measured at 50 Mbps: the first frame appears in about 3.8 s. The initial download is about 30 MB.

## 8. Tried and removed

- **AI photos projected onto the 3D.** Photos generated from the 3D renders were blended back into the scene. This caused flicker and lighting shifts, and it was removed. Only the colour grade learned from those photos was kept.
- **Full AI video as the walkthrough.** A 30-second 3D camera move was rendered and sent to an AI video tool, aiming to turn it into a photoreal walkthrough. The plan was to rebuild that video as a Gaussian splat in the browser. This is a pilot and not finished.
- **Dark interior theme.** Replaced by the warm bar-restaurant look (see section 3).

## 9. How each change was checked

Every visual change was checked with a headless Chromium browser (Microsoft Edge), taking screenshots at 1600×900 and reading the frames. Test hooks on the page drive the camera, the mood, seat selection and the floor plan. A short test also checked for console errors and per-frame hitches.

Checks that caught real problems:

- A place-settings test, which found overlapping plates and glasses at some tables.
- Frame-by-frame screen captures during the scroll-in, which found a flash when the TV layer appeared.
- A load test with network throttling, which led to the poster-first loader.
