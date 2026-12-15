# Zwembad KZC IJsberen Boom: waterkwaliteit en pompen

Twee kleine modules in de machinekamer van het zwembad laten je **vanop je gsm de waterkwaliteit
uitlezen en de pompen tussen laag en hoog debiet schakelen**. De watertemperatuur staat daarnaast
publiek op <https://ijsberen-boom.netlify.app>.

```mermaid
flowchart LR
    G["Jouw gsm of laptop<br/>(op het Wi-Fi van de machinekamer)"] -- "webpagina" --> D["mod-dulcopool"]
    R["Zwembadregelaar<br/>DULCOPOOL Pro"] --> D
    D <--> P["mod-pompen"]
    P --> PO["Pompen<br/>laag / hoog debiet"]
    D -- "watertemperatuur" --> W["ijsberen-boom.netlify.app"]
```

## Verbinden

1. Verbind je gsm of laptop met het **Wi-Fi van de machinekamer**. Van buitenaf kan het (nog) niet.
2. Surf naar **<http://mod-dulcopool.local>**. Lukt dat niet (sommige Android-gsm's), gebruik dan
   **<http://192.168.1.106>**.
3. Meld je aan:
   - gebruiker: `admin`
   - wachtwoord: hint *paswoord van de Wifi*
4. Tip: zet de pagina op je beginscherm (*Deel → Zet op beginscherm*).

## Wat je ziet

De pagina werkt live: waarden verversen vanzelf, je hoeft niet te herladen.

| Blok | Wat erin staat | Wat het betekent |
|---|---|---|
| **Zwembad** | pH, vrije chloor (mg/l), temperatuur (°C), redox (mV) | Dezelfde waarden als op het scherm van de regelaar, elke 30 s bijgewerkt |
| **Pompen** | Debiet (m³/h), pomp 1 en 2 *Draait / Draait niet*, storing pomp 1 en 2 (*OK* of rood *Storing*), verbinding | De toestand van de pompinstallatie |
| **Debiet pompen** | Twee knoppen: **Laag** en **Hoog** | Schakelt de pompen tussen laag en hoog debiet; de groene knop is de huidige stand |
| **Beheer** | *Module herstarten* | Alleen nodig als de pagina vreemd doet; na ± 30 s werkt alles weer |
| **Logs** | Live berichten van de module | Voor wie een probleem zoekt |

**Goed om te weten:**

- **Na een stroomonderbreking staan de pompen altijd op Laag.** Zet ze daarna zelf weer op Hoog
  als dat nodig is.
- Staat **Verbinding** in het rood, dan hoort mod-dulcopool de pompmodule niet. De pompwaarden zijn
  dan leeg en schakelen gaat niet; de pompen blijven in hun laatste stand.
- De pompmodule heeft ook een eigen, eenvoudigere pagina: <http://mod-pompen.local>
  (of <http://192.168.1.107>), met dezelfde login.
- pH, chloor, redox en de pompen blijven **binnen het zwembad**. Alleen de watertemperatuur gaat
  naar internet.
- Instellingen van de waterbehandeling verander je op de regelaar zelf, niet via deze pagina.

## Iets werkt niet?

| Probleem | Wat te doen |
|---|---|
| Pagina laadt niet | Zit je op het Wi-Fi van de machinekamer? Probeer het IP-adres in plaats van `.local` |
| Waarden zijn leeg of "—" | Wacht een minuut; anders *Module herstarten* |
| Knop Laag/Hoog doet niets | Kijk naar **Verbinding**; staat die rood, herstart dan de pompmodule (stroom even af) |
| Nog steeds niet | Contacteer de beheerder van de modules |

## Technische documentatie

- [mod-dulcopool](esphome/mod-dulcopool/README.md): leest de regelaar uit, toont deze pagina en
  stuurt de temperatuur naar de website.
- [mod-pompen](esphome/mod-pompen/README.md): schakelt het relais *hoog debiet* en leest debiet en
  pompstatus.

## Future Work

1. **Toegang van buitenaf voor geselecteerde gebruikers.** De pagina ook van thuis bekijken en de
   pompen schakelen, voor een beperkte groep. Idee: de module connecteert zelf naar een server
   (bv. via UDP), zodat er geen poort open moet in de router; die server toont de pagina na
   aanmelding per gebruiker.
2. **Google Agenda koppelen aan de verhuur van het zwembad.** Tijdens een verhuurperiode gaat het
   relais *hoog debiet* uit en is de schakelaar geblokkeerd.
