// Serves the app and three small lookups: FAA restrictions, ground height and the Google Maps key.
// The FAA site doesn't let web pages read its temporary flight restrictions, so this passes them along.
const FAA = 'https://tfr.faa.gov/geoserver/TFR/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=TFR:V_TFR_LOC&maxFeatures=1000&outputFormat=application/json&srsname=EPSG:4326';
const reply = (body, status, cache) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

// Ground height in metres above sea level, from the USGS.
async function elevation(url, ctx) {
  const lat = +url.searchParams.get('lat'), lon = +url.searchParams.get('lon');
  if (!(lat > 17 && lat < 72 && lon > -180 && lon < -60)) return reply({ error: 'Outside the US' }, 400, 'no-store');
  const at = `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, key = new Request(url.origin + '/api/elev?' + at), hit = await caches.default.match(key);
  if (hit) return hit;
  try {
    const r = await fetch(`https://epqs.nationalmap.gov/v1/json?x=${lon.toFixed(4)}&y=${lat.toFixed(4)}&units=Meters&wkid=4326`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('USGS answered ' + r.status);
    const v = (await r.json()).value, m = v == null || v === '' ? NaN : +v;
    if (!(m > -100 && m < 7000)) throw new Error('No height here');
    const res = reply({ m }, 200, 'public, max-age=2592000');
    ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (e) {
    return reply({ error: String(e.message || e) }, 502, 'no-store');
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Browser map keys are always visible to visitors, so limit this one to this site in Google Cloud.
    if (url.pathname === '/api/config') return reply({ maps: env.GOOGLE_MAPS_KEY || '' }, 200, 'no-store');
    if (url.pathname === '/api/elev') return elevation(url, ctx);
    if (url.pathname !== '/api/tfr') return url.pathname.startsWith('/api/') ? reply({ error: 'Not found' }, 404, 'no-store') : env.ASSETS.fetch(request);
    if (request.method !== 'GET') return reply({ error: 'GET only' }, 405, 'no-store');
    const key = new Request(url.origin + '/api/tfr'), hit = await caches.default.match(key);
    if (hit) return hit;
    try {
      const r = await fetch(FAA, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error('FAA answered ' + r.status);
      const j = await r.json();
      // An empty nationwide list means something went wrong, not that the sky is clear.
      if (!j.features?.length) throw new Error('FAA list was empty');
      const res = reply({ at: Date.now(), features: j.features }, 200, 'public, max-age=300');
      ctx.waitUntil(caches.default.put(key, res.clone()));
      return res;
    } catch (e) {
      return reply({ error: String(e.message || e) }, 502, 'no-store');
    }
  },
};
