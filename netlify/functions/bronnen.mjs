// Netlify-functie: GET /api/bronnen
//
// Testfunctie: vraagt ALLE DRIE de clouddiensten rechtstreeks op (geen cache) en geeft per dienst
// de laatste meting terug, of waarom die er niet is. Gebruikt door website/test.html om te zien
// welke databronnen actief en actueel zijn. /api/temperatuur kiest daaruit de nieuwste.
//
// Antwoord, bv.:
//   { "opgehaald_op": "2026-12-02T15:30:02.114Z", "actueel_na_min": 45,
//     "bronnen": [
//       { "bron": "ThingSpeak", "ingesteld": true, "ok": true, "temperatuur": 6.54,
//         "gemeten_op": "2026-12-02T15:24:57.000Z", "leeftijd_min": 5, "actueel": true, "duur_ms": 212 },
//       { "bron": "Adafruit IO", "ingesteld": false, "ok": false,
//         "fout": "ADAFRUIT_AIO_KEY niet ingesteld in Netlify" }, ... ] }

import { ACTUEEL_MINUTEN, BRONNEN, leesBron, json } from '../lib/bronnen.mjs';

export default async () => {
  const bronnen = await Promise.all(BRONNEN.map(leesBron));
  return json({ opgehaald_op: new Date().toISOString(), actueel_na_min: ACTUEEL_MINUTEN, bronnen }, 200, 0);
};

export const config = { path: '/api/bronnen' };
