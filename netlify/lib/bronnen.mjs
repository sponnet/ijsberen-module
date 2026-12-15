// De drie clouddiensten waar de DULCOPOOL-module elke 15 minuten de watertemperatuur naartoe post.
// Gedeeld door netlify/functions/temperatuur.mjs (/api/temperatuur), bronnen.mjs (/api/bronnen)
// en historiek.mjs (/api/historiek).
//
// ThingSpeak is openbaar en werkt altijd. Adafruit IO en Ubidots hebben een sleutel nodig, als
// omgevingsvariabele in Netlify (Project configuration → Environment variables):
//   ADAFRUIT_AIO_KEY   (+ ADAFRUIT_USERNAME, standaard sponnet_ijsberen)
//   UBIDOTS_TOKEN
//   THINGSPEAK_KANAAL  (standaard 3588555)

export const ACTUEEL_MINUTEN = 45; // de module post elke 15 min: 3 gemiste posts = niet meer actueel
const TIMEOUT_MS = 6000;

export const thingspeakKanaal = () => process.env.THINGSPEAK_KANAAL || '3588555';

export async function haalJson(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const BRONNEN = [
  {
    naam: 'ThingSpeak',
    nodig: null,
    ingesteld: () => true,
    lees: async () => {
      const d = await haalJson(`https://api.thingspeak.com/channels/${thingspeakKanaal()}/fields/1/last.json`);
      return { waarde: parseFloat(d?.field1), op: d?.created_at };
    },
  },
  {
    naam: 'Adafruit IO',
    nodig: 'ADAFRUIT_AIO_KEY',
    ingesteld: () => !!process.env.ADAFRUIT_AIO_KEY,
    lees: async () => {
      const user = process.env.ADAFRUIT_USERNAME || 'sponnet_ijsberen';
      const d = await haalJson(
        `https://io.adafruit.com/api/v2/${user}/feeds/zwembad-temperatuur/data/last`,
        { 'X-AIO-Key': process.env.ADAFRUIT_AIO_KEY },
      );
      return { waarde: parseFloat(d?.value), op: d?.created_at };
    },
  },
  {
    naam: 'Ubidots',
    nodig: 'UBIDOTS_TOKEN',
    ingesteld: () => !!process.env.UBIDOTS_TOKEN,
    lees: async () => {
      const d = await haalJson(
        'https://industrial.api.ubidots.com/api/v1.6/devices/dulcopool-pro/temperatuur/values/?page_size=1',
        { 'X-Auth-Token': process.env.UBIDOTS_TOKEN },
      );
      const p = d?.results?.[0];
      return { waarde: Number(p?.value), op: p?.timestamp };
    },
  },
];

// Leest één bron. Gooit nooit: het resultaat zegt wat er misliep.
//   { bron, ingesteld, ok, temperatuur, gemeten_op, leeftijd_min, actueel, fout, duur_ms }
export async function leesBron(b) {
  const r = { bron: b.naam, ingesteld: b.ingesteld(), ok: false };
  if (!r.ingesteld) return { ...r, fout: `${b.nodig} niet ingesteld in Netlify` };
  const start = Date.now();
  try {
    const { waarde, op } = await b.lees();
    const d = new Date(op);
    r.duur_ms = Date.now() - start;
    if (!Number.isFinite(waarde) || Number.isNaN(d.getTime())) return { ...r, fout: 'geen geldige meting in het antwoord' };
    const leeftijd = (Date.now() - d.getTime()) / 60000;
    return {
      ...r,
      ok: true,
      temperatuur: Math.round(waarde * 100) / 100,
      gemeten_op: d.toISOString(),
      leeftijd_min: Math.round(leeftijd),
      actueel: leeftijd <= ACTUEEL_MINUTEN,
    };
  } catch (e) {
    const fout = e?.name === 'TimeoutError' ? `geen antwoord binnen ${TIMEOUT_MS / 1000} s` : String(e?.message || e);
    return { ...r, duur_ms: Date.now() - start, fout };
  }
}

export function json(body, status, cacheSeconden = 0) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' };
  if (cacheSeconden > 0) {
    // Browser: altijd opnieuw vragen (goedkoop, komt uit de CDN). CDN: bewaren, gedeeld over alle
    // edge-locaties (durable); daarna nog even de oude versie tonen tijdens het verversen.
    headers['Cache-Control'] = 'public, max-age=0, must-revalidate';
    headers['Netlify-CDN-Cache-Control'] = `public, durable, s-maxage=${cacheSeconden}, stale-while-revalidate=120`;
  } else {
    headers['Cache-Control'] = 'no-store';
  }
  return new Response(JSON.stringify(body), { status, headers });
}
