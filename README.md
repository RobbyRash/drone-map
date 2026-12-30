# Drone map

A live preflight and photo-planning map for recreational drone flying. It shows FAA altitude limits, security and temporary restrictions, wind, gusts, lightning, radar, GPS conditions, and where the sun will be.

**It cannot approve a flight.** Check B4UFLY and get LAANC approval in an FAA-approved app before takeoff.

## Files

- `index.html`, `style.css`, `app.js`: the app. There is no build step.
- `spots.js`: hand-picked photo spots. Edit this to add places.
- `data/san-antonio.json`: a saved copy of San Antonio airspace from Dec 30, 2026, used only when the FAA service is busy, and labeled as saved in the app.
- `.github/workflows/tfr.yml`: saves the FAA's temporary flight restrictions to the `data` branch every 30 minutes, because the FAA site blocks direct reads. The app says it couldn't check when that copy is over 3 hours old.
- `wrangler.jsonc`, `worker/index.js`: Cloudflare Workers hosting. The worker fetches FAA temporary flight restrictions live at `/api/tfr`.
- `sw.js`: lets the app open without a signal.

## Data

FAA UAS Data Delivery System, FAA temporary flight restrictions, National Weather Service, NOAA Space Weather Prediction Center, NOAA nowCOAST lightning strike density, Iowa State University NEXRAD radar tiles, USGS The National Map. Maps drawn with Leaflet.

Your location, checklist and logbook stay in your browser. The coordinates of the place you're planning go to the National Weather Service, and the area you're viewing goes to the map, radar and FAA services.
