# mod-dulcopool

ESP32 naast de zwembadregelaar (ProMinent DULCOPOOL Pro). Leest de waterkwaliteit uit, toont de
startpagina voor het personeel en stuurt de watertemperatuur naar de website.

## 1. Overzicht

### Wat doet het

- **Leest de regelaar uit** via Modbus RTU (RS-485), elke 30 s: watertemperatuur, pH, redox en
  vrije chloor. De module **leest alleen**: ze schrijft nooit iets naar de regelaar.
- **Toont de startpagina** op <http://mod-dulcopool.local> (nu 192.168.1.106): blokken Zwembad,
  Pompen, Beheer en de live logs, gemaakt voor de gsm.
- **Is de bediening van de pompen.** Ontvangt alle waarden van [mod-pompen](../mod-pompen/README.md)
  en stuurt de schakelaar *Laag / Hoog* terug.
- **Stuurt de watertemperatuur naar de cloud**, elke 15 min. Alleen een geldige meting (−5 … 45 °C,
  minder dan 2 min oud) gaat mee. pH, chloor, redox en pompen blijven lokaal.

### Hoe gebruik ik het

| Wie | Hoe |
|---|---|
| Personeel | Webpagina op het Wi-Fi van de machinekamer, gebruiker `admin`, wachtwoord = `web_password` (zie [README](../../README.md)) |
| Home Assistant | Native API (versleuteld met `api_encryption_key`), apparaat *DULCOPOOL modbus lezer*; daar ook de knop *Nu naar de cloud sturen* |
| Iedereen | Temperatuur op <https://ijsberen-boom.netlify.app> |

**Nieuw Wi-Fi-wachtwoord?** Na ± 1 min zonder verbinding start de hotspot `mod-dulcopool fallback`
(wachtwoord `fallback_ap_password`). Verbind ermee, kies het netwerk op <http://192.168.4.1> en pas
daarna ook `secrets.yaml` aan.

## 2. Software

### Wat staat er op de module

[ESPHome](https://esphome.io) 2026.11, bord `esp32dev`, framework ESP-IDF. Alles zit in één
firmware:

| Bestand | Inhoud |
|---|---|
| [mod-dulcopool.yaml](mod-dulcopool.yaml) | De configuratie: Modbus, filters, cloud, link met mod-pompen, webserver |
| [dulcopool-ui/](dulcopool-ui/dulcopool.js) | Eigen startpagina (JS + CSS), mee in de firmware gebakken; laadt niets van internet |

| Onderdeel | Instelling |
|---|---|
| Modbus | UART TX = GPIO16, RX = GPIO17, **19200 8N2**, slave-adres 1, holding registers, `FP32_R` |
| Bronnen | `temp_bron: temp_ai4`, `ph_bron: sensor_pi1`, `redox_bron: sensor_pi2`, `chloor_bron: sensor_ai1`; filters gooien onmogelijke waarden weg (pH 0–14, redox ±2000 mV, chloor 0–20 mg/l) |
| Link met mod-pompen | `packet_transport` over UDP-broadcast (poort 18511), versleuteld met `pompen_link_key`, *rolling code*. *Pompen: verbinding* valt af na 60 s stilte |
| Webserver | Versie 3 zonder standaardinterface, digest-login, geen upload via de pagina |
| Updates | OTA via Wi-Fi, versleuteld |

**Gebruikte registers** (protocoladres = register − 40001):

| Register | Wat |
|---|---|
| 42011 | AI4 sensorwaarde = **watertemperatuur** (klem 11/12) |
| 42001 / 42003 | PI1 = **pH**, PI2 = **redox** |
| 42005 | AI1 = **vrije chloor** |
| 42009, 42007, 41203 | AI3, AI2, E1: ter controle, onder *Alle waarden* |
| 41001–41011 | Ruwe signalen (mV, mA), ter controle |

### Externe afhankelijkheden

| Wat | Waarvoor |
|---|---|
| DULCOPOOL Pro | Menu *Communication → MODBUS*: RTU, 19200, pariteit *None*, adres 1 |
| Wi-Fi | 2,4 GHz; twee netwerken ingesteld (`wifi_ssid`, `wifi_ssid_2`); moet hetzelfde netwerk zijn als mod-pompen |
| [ThingSpeak](https://thingspeak.mathworks.com) kanaal 3588555 | Hoofdbron van de website: `field1` = temperatuur, `field2` = Wi-Fi-signaal |
| [Adafruit IO](https://io.adafruit.com), [Ubidots](https://ubidots.com/stem) | Extra dashboards (gratis accounts) |
| Website op Netlify | [website/](../../website/index.html) en [netlify/functions/](../../netlify/functions/temperatuur.mjs): leest ThingSpeak en toont de laatste meting |

**Geheimen** staan in `esphome/secrets.yaml` (niet in git; sjabloon:
[secrets.example.yaml](../secrets.example.yaml)), gedeeld met mod-pompen: Wi-Fi (2 netwerken),
`fallback_ap_password`, `web_password`, `api_encryption_key`, `pompen_link_key`,
`thingspeak_write_key`, `adafruit_username`, `adafruit_aio_key`, `ubidots_token`.

### Flashen

In de map `esphome/`, vanaf een toestel op het Wi-Fi van de machinekamer:

```bash
esphome run mod-dulcopool/mod-dulcopool.yaml --device mod-dulcopool.local
```

In de ESPHome Device Builder: kopieer eerst `dulcopool-ui/` naar `/config/esphome/dulcopool-ui/`.
Testfirmware (Modbus-scan, RS-485-test) staat in [../debugging/](../debugging/).

## 3. Hardware

| Onderdeel | Wat |
|---|---|
| Microcontroller | NodeMCU ESP32 WROOM, USB-C, CH340C |
| RS-485 | H28 *UART TTL to RS485* (3,3 V, automatische richting). Niet de 5 V-only MAX485 |
| Kabel naar regelaar | Cat 6 S/FTP, 3 of 10 m |
| Voeding | 12 V uit de regelaar → zekering (PTC 200 mA of T250mA) → stepdown 12 → 5 V (Recom R-78E5.0-0.5) → 5V/VIN |
| Montage | 3D-geprinte plaat ([montageplaat/](../../montageplaat/esp32-rs485-montageplaat.stl), PETG/ASA) in een IP65-doos |

![Aansluitschema mod-dulcopool](../../docs/aansluitschema_dulcopool_esp32.svg)

**ESP32 ↔ H28:** VCC → **3V3**, GND → GND, TXD/RXD → GPIO16/GPIO17. De firmware zendt op GPIO16 en
ontvangt op GPIO17; zo werkt het ter plaatse. Geen antwoord na herbedraden? Wissel TXD en RXD.

**Cat 6 ↔ DULCOPOOL Pro:**

| Module | Ader | Klem regelaar |
|---|---|---|
| H28 A+ | oranje | 31 (RS485 A) |
| H28 B− | oranje/wit | 32 (RS485 B) |
| GND (H28 + stepdown −) | groen + groen/wit | 18 (C, massa) |
| stepdown IN+ via zekering | blauw + blauw/wit | 17 (+12 V, max. 500 mA) |
| – | afscherming | PE, alleen aan de kant van de regelaar |

**Let op:**

- Maak de regelaar spanningsloos voor je hem opent: er zit ook 230 V in.
- **Nooit 12 V op VIN** en **nooit USB en 12 V tegelijk.** Flash ter plaatse via Wi-Fi.
- Geen Modbus-antwoord: wissel A en B, controleer de massa op klem 18 en de instellingen op de
  regelaar, of zet de bias-schakelaars RS+/RS− op de print van de regelaar aan.
