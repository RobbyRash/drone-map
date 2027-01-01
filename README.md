# Drone map

A live preflight and photo-planning map for recreational drone flying. It shows FAA altitude limits, security and temporary restrictions, wind, gusts, lightning, radar, GPS conditions, and where the sun will be.

**It cannot approve a flight.** Check B4UFLY and get LAANC approval in an FAA-approved app before takeoff.

## Files

- `index.html`, `style.css`, `app.js`: the app. There is no build step.
- `spots.js`: hand-picked photo spots, all in Texas. Edit this to add places.
- `places.js`: everything that makes the app work across the US. Search, spots found from USGS place names and protected lands, who manages the land, no-launch land, and the US border check.
- `cities.js`: US cities over 100,000 people, for skyline shots (GeoNames).
- `data/abroad.json`: land outside the US (Natural Earth), so the app never shows foreign airspace as clear.
- `google.js`: the Google 3D view and visitor photos in the details panel. Without a key, the panel shows the sketch from `shot.js`.
- `data/san-antonio.json`: a saved copy of San Antonio airspace from Dec 30, 2026, used only when the FAA service is busy, and labeled as saved in the app.
- `.github/workflows/tfr.yml`: saves the FAA's temporary flight restrictions to the `data` branch every 30 minutes, because the FAA site blocks direct reads. The app says it couldn't check when that copy is over 3 hours old.
- `wrangler.jsonc`, `worker/index.js`: Cloudflare Workers hosting. The worker fetches FAA temporary flight restrictions live at `/api/tfr`.
- `sw.js`: lets the app open without a signal.

## Google key

Set `GOOGLE_MAPS_KEY` on the Worker in the Cloudflare dashboard. `keep_vars` in `wrangler.jsonc` keeps it between versions. The free demo key has no visitor photos; with a standard key, set `PHOTOS` to `true` in `google.js`. In Google Cloud, enable Maps JavaScript API and Places API (New), limit the key to those two and to this site's address, and set daily quotas. Google's terms don't allow its content near a non-Google map, so the details panel covers the USGS map while Google content is on.

## Data

FAA UAS Data Delivery System, FAA temporary flight restrictions, National Weather Service, NOAA Space Weather Prediction Center, NOAA nowCOAST lightning strike density, Iowa State University NEXRAD radar tiles, USGS The National Map. Maps drawn with Leaflet.

Your location, checklist and logbook stay in your browser. The coordinates of the place you're planning go to the National Weather Service, and the area you're viewing goes to the map, radar and FAA services.
