// The FAA site doesn't let web pages read its temporary flight restrictions, so this passes them along.
const FAA = 'https://tfr.faa.gov/geoserver/TFR/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=TFR:V_TFR_LOC&maxFeatures=1000&outputFormat=application/json&srsname=EPSG:4326';
const reply = (body, status, cache) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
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
