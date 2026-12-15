// Netlify-functie: GET /api/historiek
//
// Historiek van de watertemperatuur over de laatste 30 dagen, voor website/historiek.html.
// Bron: ThingSpeak, de enige van de drie diensten met onbeperkte historiek (Adafruit IO en
// Ubidots bewaren ongeveer 30 dagen en hebben een sleutel nodig). Het kanaal is openbaar.
//
// Het antwoord wordt 15 minuten in de CDN van Netlify bewaard: zo vaak komt er een meting bij.
//
// Antwoord, bv.:
//   { "bron": "ThingSpeak", "dagen": 30, "van": "2026-11-04T11:30:00.000Z",
//     "tot": "2026-12-04T11:30:00.000Z", "aantal": 194,
//     "punten": [[1764675811, 6.34], ...],          // [unix-seconden, °C], oud → nieuw
//     "per_dag": [{ "dag": "2026-12-02", "min": 6.34, "max": 7.33, "gem": 6.52, "n": 52 }, ...] }
//   per_dag volgt de kalenderdagen in Belgische tijd.

import { haalJson, json, thingspeakKanaal } from '../lib/bronnen.mjs';

const DAGEN = 30;
const CACHE_SECONDEN = 15 * 60;
const dagVan = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' });
const rond = (x) => Math.round(x * 100) / 100;

export default async () => {
  const tot = new Date();
  const van = new Date(tot.getTime() - DAGEN * 864e5);
  let feeds;
  try {
    // 30 dagen × 96 metingen = 2880, ruim onder het maximum van 8000 per vraag.
    const d = await haalJson(
      `https://api.thingspeak.com/channels/${thingspeakKanaal()}/fields/1.json` +
      `?start=${van.toISOString().slice(0, 19)}Z&end=${tot.toISOString().slice(0, 19)}Z&results=8000`,
    );
    feeds = d?.feeds ?? [];
  } catch (e) {
    const fout = e?.name === 'TimeoutError' ? 'ThingSpeak antwoordt niet' : String(e?.message || e);
    return json({ fout: 'historiek niet beschikbaar', details: [`ThingSpeak: ${fout}`] }, 503, 0);
  }

  const punten = [];
  for (const f of feeds) {
    const t = Date.parse(f.created_at);
    const v = parseFloat(f.field1);
    if (Number.isFinite(t) && Number.isFinite(v)) punten.push([Math.round(t / 1000), rond(v)]);
  }
  punten.sort((a, b) => a[0] - b[0]);

  const dagen = new Map();
  for (const [t, v] of punten) {
    const dag = dagVan.format(new Date(t * 1000));
    const d = dagen.get(dag) ?? { dag, min: v, max: v, som: 0, n: 0 };
    d.min = Math.min(d.min, v);
    d.max = Math.max(d.max, v);
    d.som += v;
    d.n += 1;
    dagen.set(dag, d);
  }
  const per_dag = [...dagen.values()].map(({ som, ...d }) => ({ ...d, gem: rond(som / d.n) }));

  return json(
    { bron: 'ThingSpeak', dagen: DAGEN, van: van.toISOString(), tot: tot.toISOString(), aantal: punten.length, punten, per_dag },
    200,
    CACHE_SECONDEN,
  );
};

export const config = { path: '/api/historiek' };
