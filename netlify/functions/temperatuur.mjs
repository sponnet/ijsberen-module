// Netlify-functie: GET /api/temperatuur
//
// Geeft de meest recente watertemperatuur terug uit de clouddiensten waar de DULCOPOOL-module
// elke 15 minuten naartoe post (bronnen en sleutels: netlify/lib/bronnen.mjs). Diensten zonder
// sleutel in Netlify doen niet mee.
//
// Het antwoord wordt 15 minuten in de CDN van Netlify bewaard, dus de diensten worden hoogstens
// één keer per kwartier bevraagd, hoeveel bezoekers de pagina ook heeft.
//
// Antwoord, bv.:
//   { "temperatuur": 6.35, "eenheid": "°C", "gemeten_op": "2026-12-02T12:04:35Z",
//     "bron": "ThingSpeak", "actueel": true }

import { BRONNEN, leesBron, json } from '../lib/bronnen.mjs';

const CACHE_SECONDEN = 15 * 60;

export default async () => {
  const resultaten = await Promise.all(BRONNEN.filter((b) => b.ingesteld()).map(leesBron));
  const metingen = resultaten.filter((r) => r.ok);

  if (!metingen.length) {
    // Niet cachen: bij de volgende bezoeker meteen opnieuw proberen.
    return json({ fout: 'geen temperatuur beschikbaar', details: resultaten.map((r) => `${r.bron}: ${r.fout}`) }, 503, 0);
  }

  const nieuwste = metingen.reduce((a, b) => (b.gemeten_op > a.gemeten_op ? b : a));
  return json(
    {
      temperatuur: nieuwste.temperatuur,
      eenheid: '°C',
      gemeten_op: nieuwste.gemeten_op,
      bron: nieuwste.bron,
      actueel: nieuwste.actueel,
    },
    200,
    CACHE_SECONDEN,
  );
};

export const config = { path: '/api/temperatuur' };
