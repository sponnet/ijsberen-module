# IJsberen-module

Toont de **watertemperatuur van het zwembad live op <https://ijsberen-boom.netlify.app>** en in een
widget voor de site van KZC IJsberen Boom. Een klein ESP32-bordje naast de zwembadregelaar
(ProMinent DULCOPOOL Pro) leest de temperatuur uit en stuurt ze elke 15 minuten naar de cloud.
De website toont de laatste meting.

---

## De setup in het kort

Stand van 15 december 2026: alles werkt. Twee ESP32-modules in de technische ruimte, allebei met
ESPHome en een eigen webpagina, die via het lokale Wi-Fi-netwerk met elkaar praten.

```mermaid
flowchart LR
    R["DULCOPOOL Pro<br/>regelaar"] -- "Modbus RTU (RS-485)<br/>+ 12 V voeding" --> D["mod-dulcopool<br/>ESP32 + RS-485"]
    D -- "HTTPS, elke 15 min<br/>(alleen temperatuur)" --> C["ThingSpeak · Adafruit IO · Ubidots<br/>→ website"]
    P["mod-pompen<br/>ESP32 DevKit V1"] -- "waarden (UDP, versleuteld)" --> D
    D -- "opdracht hoog/laag" --> P
    P -- "GPIO2" --> REL["Relais<br/>pompen hoog debiet"]
    FM["Debietmeter"] -- "analoog, GPIO32" --> P
    K["Statuscontacten<br/>pomp 1/2, storing 1/2,<br/>waterniveau"] --> P
    G["Gsm / laptop<br/>op het Wi-Fi"] -. "webpagina" .-> D
    G -. "webpagina" .-> P
```

### De twee modules

| | **mod-dulcopool** (module 1) | **mod-pompen** (module 2) |
|---|---|---|
| Taak | Leest pH, redox, vrije chloor en watertemperatuur uit de regelaar; stuurt de temperatuur naar de cloud; toont ook alles van de pompen en kan de pompen hoog/laag zetten | Schakelt het relais "pompen hoog debiet", meet het debiet en leest de statuscontacten van de pompinstallatie |
| Hardware | NodeMCU ESP32 + H28 RS-485-module op de montageplaat (§5–7), gevoed met 12 V uit de regelaar | ESP32 DevKit V1 (ESP32-WROOM-32D), 1-kanaals relaismodule, debietmeter, 5 potentiaalvrije contacten |
| Adres | `http://mod-dulcopool.local` (nu 192.168.1.106) | `http://mod-pompen.local` (nu 192.168.1.107) |
| Webpagina | Eigen startpagina, gemaakt voor de gsm: **Zwembad** (pH, vrije chloor, temperatuur, redox), **Pompen** (debiet, storing pomp 1/2, pomp 1/2 draait of niet, verbinding, schakelaar *Laag / Hoog*), **Beheer** (module herstarten), daaronder de live logs | Grote knop *Hoog / Laag* en een overzicht van debiet, pompen, storingen en waterniveau; logs op `/#logs` |
| Firmware | [esphome/mod-dulcopool/mod-dulcopool.yaml](esphome/mod-dulcopool/mod-dulcopool.yaml) + [dulcopool-ui/](esphome/mod-dulcopool/dulcopool-ui/dulcopool.js) | [esphome/mod-pompen/mod-pompen.yaml](esphome/mod-pompen/mod-pompen.yaml) + [pompen-ui/](esphome/mod-pompen/pompen-ui/pompen.js) |
| Details | §8, §9.4 | §9.5 |

De IP-adressen komen van de router (DHCP) en kunnen veranderen; de `.local`-namen blijven altijd
gelden. Werkt `.local` niet op een toestel (sommige Android-gsm's), zoek dan het IP-adres op in de
router.

**Aanmelden op de webpagina's:** gebruiker `admin`. Hint voor het wachtwoord: *paswoord van de
Wifi*. Het staat als `web_password` in `esphome/secrets.yaml` en in de wachtwoordkluis van de club
(§9.2).

### Hoe de twee samenwerken

- mod-pompen stuurt al zijn waarden (debiet, pompen, storingen, waterniveau en de stand van het
  relais) bij elke wijziging en minstens elke 15 s **versleuteld per UDP-broadcast** naar
  mod-dulcopool (ESPHome `packet_transport`, poort 18511, sleutel `pompen_link_key`).
- De schakelaar *Laag / Hoog* op mod-dulcopool stuurt langs dezelfde weg een opdracht terug.
  mod-pompen voert alleen een **nieuwe** druk uit; na een herstart of stroomuitval blijft het relais
  **uit** (laag debiet), ook als er nog een oude opdracht rondgaat.
- Hoor mod-dulcopool 60 s niets van mod-pompen, dan staat *Verbinding* in het rood en worden de
  pompwaarden onbekend: er blijven nooit oude waarden staan.
- Beide modules moeten op **hetzelfde Wi-Fi-netwerk** zitten; een broadcast gaat niet van het ene
  netwerk naar het andere.
- Pompwaarden, pH, redox en chloor blijven **lokaal**; alleen de watertemperatuur gaat naar de cloud.

### Aansluitschema mod-dulcopool

Regelaar → RS-485 (H28) → ESP32, met 12 V uit de regelaar via een stepdown. Volledige uitleg en
klemmenplan in §7.

![Aansluitschema mod-dulcopool](docs/aansluitschema_dulcopool_esp32.svg)

### Aansluitschema mod-pompen

![Aansluitschema mod-pompen](docs/aansluitschema_pompen_esp32.svg)

| GPIO | Draad | Functie |
|---|---|---|
| 2 (D2) | groen | Uitgang naar IN van het relais *hoog debiet*; ook de blauwe LED op het bord (LED aan = Hoog) |
| 32 (D32) | blauw | Debietmeter, analoog 0–3,1 V; geijkt op 1,90 V = 165 m³/h (§9.5) |
| 21 (D21) | oranje | Pomp 1 draait |
| 19 (D19) | geel | Pomp 2 draait |
| 5 (D5) | paars | Storing pomp 1 |
| 15 (D15) | grijs | Storing pomp 2 |
| 4 (D4) | blauw, gemarkeerd | Waterniveau (vlotter) |
| GND | zwart | Gemeenschappelijke massa van contacten, debietmeter en relais |
| VIN | rood | 5 V naar VCC van het relais |

De ingangen zijn potentiaalvrije contacten naar GND (contact dicht = aan), zonder externe spanning.
Laat 230 V aan de relaiskant aansluiten door een elektricien.

### Flashen

Beide modules worden draadloos (OTA, versleuteld) bijgewerkt vanaf de Mac, in de map `esphome/`:

```bash
esphome run mod-dulcopool/mod-dulcopool.yaml --device mod-dulcopool.local
```

```bash
esphome run mod-pompen/mod-pompen.yaml --device mod-pompen.local
```

Via USB: `--device /dev/cu.usbserial-XXXX`. Lukt flashen van mod-pompen via USB niet, koppel dan
even de groene draad (GPIO2, strapping-pin) los. Meer in §9.3.

---

## 1. In één oogopslag

```mermaid
flowchart LR
    S["Temperatuursensor<br/>4–20 mA"] --> R["DULCOPOOL Pro<br/>zwembadregelaar"]
    R -- "Modbus RTU<br/>RS-485, elke 30 s" --> M["IJsberen-module<br/>ESP32 + RS-485"]
    R -- "12 V voeding" --> M
    M -- "Wi-Fi / HTTPS<br/>elke 15 min" --> T["ThingSpeak<br/>(hoofdbron, historiek)"]
    M -.-> A["Adafruit IO<br/>(dashboard)"]
    M -.-> U["Ubidots<br/>(dashboard, alarmen)"]
    T --> F["Netlify-functie<br/>/api/temperatuur"]
    A -.-> F
    U -.-> F
    F --> W["ijsberen-boom.netlify.app"]
    T --> G["Widget clubsite<br/>(GitHub Pages)"]
```

| | |
|---|---|
| **Wat** | Watertemperatuur van het zwembad op de clubwebsite, met historiek in de cloud |
| **Bron** | De temperatuur die de DULCOPOOL Pro zelf al meet en toont |
| **Module** | NodeMCU ESP32 + RS-485-module op een 3D-geprinte montageplaat, in een kastje naast de regelaar |
| **Firmware** | [ESPHome](https://esphome.io), één configuratiebestand |
| **Verbinding** | Modbus RTU naar de regelaar (één Cat 6-kabel, ook voor de voeding), Wi-Fi naar internet |
| **Cloud** | ThingSpeak (hoofdbron + website), Adafruit IO en Ubidots (extra dashboards); alle drie gratis |
| **Website** | Netlify: één schermvullende pagina + een functie die de laatste meting 15 min cachet (§10.4) |
| **Ritme** | Uitlezen elke 30 s, versturen elke 15 min, website ververst elke 5 min |

## 2. Hoe het werkt

1. **Meten.** De temperatuursensor in het zwembadwater hangt al aan de DULCOPOOL Pro. De regelaar
   rekent het 4–20 mA-signaal om naar °C en toont dat op zijn scherm. Daar verandert niets aan.
2. **Uitlezen.** De IJsberen-module vraagt de regelaar elke 30 seconden via **Modbus RTU** om die
   waarde, zoals een computer dat ook kan. Ze **leest alleen**: er wordt nooit iets naar de regelaar
   geschreven, dus de werking van het zwembad kan niet beïnvloed worden.
3. **Controleren.** Een meting telt alleen als ze binnen −5 … 45 °C ligt en minder dan 2 minuten
   oud is. Valt de verbinding met de regelaar weg, dan stuurt de module niets in plaats van een oude
   waarde.
4. **Versturen.** Elke 15 minuten gaat de laatste geldige temperatuur via Wi-Fi en HTTPS naar
   ThingSpeak, Adafruit IO en Ubidots.
5. **Bewaren.** De cloudplatformen bewaren de historiek en tonen grafieken. ThingSpeak bewaart
   onbeperkt; de andere twee ongeveer 30 dagen.
6. **Tonen.** Een Netlify-functie haalt de meest recente meting op uit de cloud en bewaart het
   antwoord 15 minuten. De pagina op ijsberen-boom.netlify.app vraagt die elke 5 minuten op en toont
   de temperatuur schermvullend, met het tijdstip van de meting. Is die ouder dan 45 minuten
   (3 gemiste updates), dan wordt het getal grijs; na 2 uur toont ze "Geen recente meting".

**Wat de module bewust niet doet:**

- Niets schrijven naar de regelaar of instellingen wijzigen.
- Metingen bufferen bij een internetstoring: dan ontstaat er een gat in de grafiek.
- Een eigen sensor gebruiken: ze gebruikt de meting van de regelaar, zodat website en regelaar
  altijd hetzelfde tonen.

**Waarom zo?**

| Keuze | Reden |
|---|---|
| Modbus RTU in plaats van de cloud van ProMinent (DULCOnneX) | Geen abonnement en geen afhankelijkheid van de fabrikant; de DULCOPOOL Pro stond in 2023 niet op de lijst van DULCOnneX-toestellen |
| ESPHome | Eén leesbaar configuratiebestand, updates via Wi-Fi, ingebouwde webpagina om te testen |
| Voeding uit de regelaar (12 V) | Geen stopcontact nodig; de module gaat aan en uit met de regelaar |
| Drie cloudplatformen | ThingSpeak volstaat; Adafruit IO en Ubidots geven extra dashboards en een back-up |

## 3. Status

| Onderdeel | Stand (2 december 2026) |
|---|---|
| Installatie ter plaatse | **Werkt.** De module hangt naast de regelaar, leest via Modbus (19200 8N2, adres 1) de temperatuur van **AI4** en stuurt elke 15 minuten naar de cloud. Wi-Fi-signaal ± −56 dBm |
| Firmware | `mod-dulcopool.yaml` draait op de module (§9.4) |
| ThingSpeak | Kanaal **3588555** "ijsberen - dulcopool", publiek, velden *watertemperatuur* en *Wi-Fi signaal* |
| Website | Online op <https://ijsberen-boom.netlify.app> (2 december 2026), leest via de Netlify-functie |
| Adafruit IO, Ubidots | Ontvangen elke 15 minuten de temperatuur; dashboards nog op te zetten |
| mod-pompen (15 december 2026) | **Werkt.** Relais op GPIO2, debietmeter geijkt (1,90 V = 165 m³/h), statuscontacten; waarden en schakelaar zichtbaar op mod-dulcopool (§9.5) |

## 4. Projectbestanden

| Bestand | Wat | In git |
|---|---|---|
| [esphome/mod-dulcopool/](esphome/mod-dulcopool/mod-dulcopool.yaml) | Module 1, DULCOPOOL modbus lezer: `mod-dulcopool.yaml` met eigen startpagina in `dulcopool-ui/`, werkt vanop de Mac én in de ESPHome Device Builder (§9.4) | ✓ |
| [esphome/secrets.example.yaml](esphome/secrets.example.yaml) | Sjabloon voor Wi-Fi, wachtwoorden en API-sleutels → kopieer naar `secrets.yaml` (§9.2) | ✓ |
| `esphome/secrets.yaml` | Jouw ingevulde geheimen; hoofdkopie in de wachtwoordkluis (§9.2) | ✗ (`.gitignore`) |
| `esphome/*/secrets.yaml` | Link naar `esphome/secrets.yaml` in elke firmwaremap (§9.2) | ✗ (`.gitignore`) |
| [esphome/mod-pompen/](esphome/mod-pompen/mod-pompen.yaml) (met `pompen-ui/`) | Module 2: relais "Pompen hoog debiet", debietmeter en statusingangen, met eigen webpagina "Debiet pompen" (§9.5) | ✓ |
| [esphome/debugging/](esphome/debugging/) | Tests: Modbus-scanfirmware, `modbus_scan.py` voor de Mac, RS-485-testset met twee ESP32's en de demo `mod-reader.yaml` (§9.6) | ✓ |
| [montageplaat/esp32-rs485-montageplaat.stl](montageplaat/esp32-rs485-montageplaat.stl) | Montageplaat om te 3D-printen (§6) | ✓ |
| [montageplaat/esp32-rs485-montageplaat.sc](montageplaat/esp32-rs485-montageplaat.sc) | Parametrisch ontwerp van de montageplaat (SolidCraft) | ✓ |
| [docs/aansluitschema_dulcopool_esp32.svg](docs/aansluitschema_dulcopool_esp32.svg) | Aansluitschema (§7) | ✓ |
| [docs/aansluitschema_pompen_esp32.svg](docs/aansluitschema_pompen_esp32.svg) | Aansluitschema module 2, pompen (§9.5) | ✓ |
| [website/index.html](website/index.html) | De website: schermvullende watertemperatuur (§10.4) | ✓ |
| [website/historiek.html](website/historiek.html), [iframe.html](website/iframe.html), [demo.html](website/demo.html), [test.html](website/test.html) | Grafiek van de laatste 30 dagen, widget om in te sluiten, demo op de zwembadfoto, testpagina met de drie databronnen (§10.4) | ✓ |
| [netlify/functions/](netlify/functions/), [netlify/lib/bronnen.mjs](netlify/lib/bronnen.mjs), [netlify.toml](netlify.toml) | Netlify-functies `/api/temperatuur`, `/api/historiek` en `/api/bronnen`, de gedeelde code voor de drie clouddiensten, en de siteconfiguratie (§10.4) | ✓ |
| `docs/klemmen/` | Klemmenpagina's uit de handleiding van ProMinent | ✗ (auteursrecht, alleen lokaal) |

---

# Technische details

## 5. Hardware

Alle elektronica werkt op **3,3 V**, zodat de pinnen van de ESP32 veilig zijn.

| Onderdeel | Specificatie / artikel | Leverancier |
|---|---|---|
| Microcontroller | NodeMCU ESP32 WROOM, USB-C, CH340C, 3,3 V-logica (art. `N53`) | [Ben's Electronics](https://www.benselectronics.nl/products/nodemcu-esp32-wroom-wifi-en-bluetooth-usb-c) |
| RS-485-module | UART TTL to RS485 Converter, 3,3/5 V, automatische richting (art. `H28`) | [Ben's Electronics](https://www.benselectronics.nl/products/uart-ttl-to-rs485-converter) |
| Kabel naar de regelaar | Cat 6 S/FTP (PiMF), dubbel afgeschermd: 3 m (`N32`) of 10 m (`N31`) | [Ben's Electronics](https://www.benselectronics.nl/collections/netwerk-kabels) |
| Stepdown-converter | 12 V → 5 V, min. 500 mA, bv. **Recom R-78E5.0-0.5** (7–28 V in, geen koeling nodig) of een MP1584-moduletje afgesteld op 5,0 V | elektronicawinkel |
| Zekering | PTC ± 200 mA houdstroom (bv. Bourns MF-R020) **of** trage microzekering **T250mA** (TR5-type, radiaal) | elektronicawinkel / Amazon |
| Interne bedrading | 6× Dupont female-female (ESP32 ↔ H28 en ESP32 ↔ stepdown) | standaard |
| Montageplaat | 3D-geprint, zie §6 | zelf printen |
| Behuizing | IP65-doos met wartels, binnenmaat minstens ± 110 × 100 mm en ± 45 mm diep. In een technische ruimte van een zwembad is het vochtig en zit chloor in de lucht. | standaard |
| USB-C-**data**kabel | Alleen om de eerste keer te flashen; daarna gaan updates via Wi-Fi | standaard |
| Alternatieve voeding | 5 V USB-C-adapter (min. 1 A), als klem 17 van de regelaar al belast is (§7.3) | standaard |

> **Gebruik niet** de goedkope 5 V-only MAX485-module (art. `Y26`). Die zet 5 V op de RX-pin van
> de ESP32 en kan het bord beschadigen.

## 6. Montageplaat (STL)

![Montageplaat](montageplaat/esp32-rs485-montageplaat-preview.png)

Een 3D-geprinte plaat waarop de ESP32 en de RS-485-module vast zitten, zodat ze in het kastje
niet los rondhangen.

| Kenmerk | Waarde |
|---|---|
| Afmetingen | 105 × 97 mm, 3 mm dik; totale hoogte 17 mm (met afstandhouders) |
| Bevestiging in het kastje | 4 gaten Ø 3,05 mm (M3) op 97 × 90 mm hartafstand, hoeken afgerond (r = 4 mm) |
| ESP32 | 4 afstandhouders Ø 6 × 14 mm met schroefgaatjes Ø 2,9 mm, op het gatenpatroon van de NodeMCU (47 × 23,5 mm, bord 51,5 × 28,5 mm) |
| RS-485-module (H28) | Klikt vast tussen twee rails met clips (module 43 × 14,3 mm), naast de ESP32 |
| Kabelbinder-ankers | 6 stuks, om de Cat 6-kabel te ontlasten en de stepdown en de zekering vast te binden |
| Afwerking | Gegraveerd "IJSBEREN BOOM" en het ijsberenlogo |

**Printen:** plat op het bed, met de afstandhouders naar boven. Kies **PETG of ASA** in plaats van
PLA: PLA vervormt bij warmte en vocht. Het ontwerp is parametrisch
([esp32-rs485-montageplaat.sc](montageplaat/esp32-rs485-montageplaat.sc)); maten zoals de afstand tussen de
gaten pas je daar aan en exporteer je opnieuw naar STL.

## 7. Aansluitschema en bedrading

![Aansluitschema](docs/aansluitschema_dulcopool_esp32.svg)

> **Maak de regelaar spanningsloos voor je de behuizing opent.** De RS-485- en 12 V-klemmen zijn
> laagspanning, maar in dezelfde behuizing zit 230 V. Liefst doet een elektricien dit.

### 7.1 ESP32 ↔ H28 (Dupont-kabeltjes)

| H28 | NodeMCU ESP32 | Functie |
|---|---|---|
| VCC | **3V3** | 3,3 V voeding (nooit op 5V/VIN) |
| GND | GND | massa |
| TXD | **GPIO16** (RX2, op sommige printen **D16**) | data van RS-485 naar ESP32 |
| RXD | **GPIO17** (TX2, op sommige printen **D17**) | data van ESP32 naar RS-485 |

De H28 schakelt zelf tussen zenden en ontvangen, dus DE/RE-pinnen zijn niet nodig.

### 7.2 Module ↔ DULCOPOOL Pro (Cat 6-kabel)

| Module | Ader | DULCOPOOL Pro |
|---|---|---|
| H28 **A+** | oranje | **klem 31** – RS485 (A) |
| H28 **B−** | oranje/wit | **klem 32** – RS485 (B) |
| H28 **GND** (schroefklem aan de RS-485-kant, of de GND-pin) | groen + groen/wit samen | **klem 18** – C (GND): referentie én min van de voeding |
| stepdown **IN+** (via zekering) | blauw + blauw/wit samen | **klem 17** – +12 V (§7.3) |
| – | afscherming (gevlochten mantel) | PE/aarde, **alleen aan de kant van de regelaar** |
| – | bruin paar | vrij, reserve |

1. Knip de RJ45-stekkers af en strip de mantel.
2. Het groene paar is de **referentie-massa** voor RS-485 en tegelijk de min van de voeding.
   Zonder gemeenschappelijke massa kan RS-485 onbetrouwbaar zijn, zeker naast pompen. Omdat de
   module alleen via deze kabel met de regelaar verbonden is, ontstaat er geen aardlus.
3. De afscherming gaat alleen bij de regelaar aan PE.
4. Houd de kabel weg van 230 V/400 V-kabels.
5. **A/B-naamgeving verschilt per fabrikant.** Geen antwoord? Wissel eerst A en B om.
6. Microschakelaars op de printkaart van de regelaar (handleiding p. 68): **RS+ (A)** en
   **RS− (B)** = bias aan, **RS** = 120 Ω-afsluiting. Bij een kabel tot ± 10 m zijn ze meestal niet
   nodig; zet de bias aan als je timeouts blijft krijgen.

### 7.3 Voeding uit de regelaar (12 V)

De DULCOPOOL Pro heeft een DC-uitgang voor sensoren (handleiding p. 23 en 66): **klem 17 = +12 V,
klem 18 = C, max. 500 mA**. Een 5 V-uitgang is er niet, dus er komt een stepdown-converter tussen:

```
DULCOPOOL klem 17 (+12 V) ──blauw paar──[zekering]──► stepdown IN+    OUT+ (5 V) ──► NodeMCU 5V/VIN
DULCOPOOL klem 18 (C)     ──groen paar───────────────► H28 GND ── NodeMCU GND ── stepdown IN−/OUT−
```

De zekering en de stepdown zitten aan de kant van de module, in hetzelfde kastje.

**Eerst controleren (regelaar spanningsloos):**

1. **Hangt er al iets aan klem 17?** Volgens de handleiding is die uitgang bedoeld voor chloor- of
   broomsensoren die externe voeding nodig hebben. Tel hun verbruik op bij dat van de module. Komt
   het totaal boven ± 400 mA, of weet je het niet zeker, gebruik dan een 5 V USB-adapter.
2. Zet de regelaar aan en meet tussen klem 17 en 18: ongeveer 12 V.
3. Sluit de stepdown aan **zonder** ESP32 en meet de uitgang: 4,9–5,2 V.
4. Pas daarna de ESP32 aansluiten.

**Verbruik:** de ESP32 met Wi-Fi en de H28 trekken via de stepdown gemiddeld ± 100–150 mA uit de
12 V, met korte pieken tot ± 250 mA bij het zenden.

**Belangrijk:**

- **Nooit 12 V op de VIN-pin van de NodeMCU.** Daar zit een lineaire 3,3 V-regelaar die ± 9 V als
  warmte moet wegwerken; hij wordt te heet en valt uit.
- De **zekering** beschermt de regelaar: bij een kortsluiting aan de kant van de module blijven de
  regelaar en zijn sensoren gevoed. Een PTC herstelt vanzelf na afkoelen; een T250mA-zekering moet
  je na het doorslaan vervangen.
- **USB en 12 V niet tegelijk aansluiten.** Flash de eerste keer op de werkbank via USB. Na de
  installatie gaan updates via Wi-Fi (§9.3). Moet je toch via USB ter plaatse, haal dan eerst de
  5 V-draad van de stepdown los.
- Spanningsverlies op 10 m Cat 6 met twee aders per pool: ± 0,2 V.

### 7.4 Voeding en Modbus in dezelfde kabel

Dat mag; veel Modbus-toestellen krijgen zo hun 12/24 V. Voorwaarden:

- Elk signaal op een **eigen getwist paar** (oranje = A/B, blauw = +12 V, groen = C). Nooit voeding
  en data op hetzelfde paar.
- RS-485 is differentieel: een kleine, stabiele gelijkstroom op een ander paar stoort het niet.
- Alleen laagspanning: 230 V hoort nooit in deze kabel of in dezelfde kabelgoot.

### 7.5 Klemmenplan van de regelaar

Uit de [officiële handleiding van ProMinent](https://www.prominent.it/resources/OperatingInstructions/English/30667/990354-BA-DM-238-05-23-EN-DULCOPOOL-PRO-EN.pdf)
(document 990354, BA DM 238 05/23). De pagina's staan lokaal ook als afbeelding in `docs/klemmen/`
(niet in git).

| Pagina | Wat erop staat |
|---|---|
| 22 | Sensoringangen, klem 1–12: PI1/PI2 (pH/ORP), AI1/AI2 (chloor), **AI3 = 9/10**, **AI4 = 11/12** |
| 23–24 | Klem 13–40: **PWR 17 = +12 V, 18 = C (max. 500 mA)**, **RS485 31 = A, 32 = B**, analoge uitgangen, digitale ingangen, relais RO1/RO2 |
| 25 | Klem 41–52: relais FO1/FO2 (potentiaalvrij) en PO1/PO2 (**230 V**) |
| 26 | Netvoeding X1, klem 53–55 (L1/N/PE, 100–230 V AC) |
| 66 | Overzicht van de geopende behuizing, met de plaats van de PWR-klemmen |
| 67 | RS-485 naar een USB-converter: A → 31, B → 32, C → 18 |
| 68 | Microschakelaars RS, RS− (B) en RS+ (A) |

In de tabel op p. 22 staan AI3 en AI4 per vergissing ook als klem 7/8. De foto en de opdruk op de
print tonen 9/10 en 11/12.

## 8. De regelaar: Modbus

### 8.1 Instellingen op de regelaar

Menu → *Settings → Communication → Communication settings → MODBUS* (handleiding p. 70–71):

| Instelling | Waarde | In de YAML |
|---|---|---|
| Modbus on RS485 | **RTU** | – |
| Speed | **19200** | `baud_rate: 19200` |
| Parity | **None** ("WITHOUT", standaard) → 2 stopbits | `parity: NONE`, `stop_bits: 2` |
| Address | **1** | `address: 1` |

Sla op met het diskette-icoon. De instellingen moeten exact overeenkomen met de YAML. Staat de
pariteit op *Even*, zet dan in de YAML `parity: EVEN` en `stop_bits: 1`.

**Geen antwoord van de regelaar?** Gebruik de scanfirmware (§9.6.1): die probeert zelf alle
snelheden, pariteiten en adressen en toont welke combinatie antwoordt.

### 8.2 Registers

Alle registers zijn **holding registers** (functiecode 03); protocoladres = `register − 40001`.
REAL-waarden zijn IEEE-754 floats over 2 registers met het **laag woord eerst** (p. 85); in ESPHome
is dat `value_type: FP32_R`.

**Wat de module uitleest:**

| Op de webpagina | Register | Adres | Wat het is |
|---|---|---|---|
| AI3 sensorwaarde (42009) | 42009 | 2008 | Waarde van analoge ingang AI3 in de ingestelde eenheid (°C als de temperatuursensor daar hangt) |
| AI4 sensorwaarde (42011) | 42011 | 2010 | Idem voor AI4 |
| E1 meetwaarde (41203) | 41203 | 1202 | Meetwaarde van regelkanaal E1 (meestal pH of chloor) |
| AI3 stroom (41009) | 41009 | 1008 | Ruwe ingangsstroom AI3 in mA, ter controle |
| AI4 stroom (41011) | 41011 | 1010 | Ruwe ingangsstroom AI4 in mA, ter controle |
| PI1 / PI2 sensorwaarde (42001 / 42003) | 42001 / 42003 | 2000 / 2002 | Potentiometrische ingangen: pH en redox (§8.4) |
| AI1 / AI2 sensorwaarde (42005 / 42007) | 42005 / 42007 | 2004 / 2006 | Analoge ingangen, meestal chloor (§8.4) |
| PI1 / PI2 spanning (41001 / 41003) | 41001 / 41003 | 1000 / 1002 | Ruwe elektrodespanning in mV, ter controle |
| AI1 / AI2 stroom (41005 / 41007) | 41005 / 41007 | 1004 / 1006 | Ruwe ingangsstroom in mA, ter controle |
| pH, Redox, Vrij chloor | – | – | Kopie van de gekozen bron (§8.4); **alleen lokaal, niet naar de cloud** |

Omrekening bij de standaardschaal −5 … +45 °C: `T = −5 + (I_mA − 4) / 16 × 50`
(bv. 6,88 mA = 4,0 °C). Een lege ingang geeft ± 0 mA.

<details>
<summary>Volledige registertabel (handleiding Tab. 17, p. 79–85)</summary>

**Sensorwaarden in de ingestelde eenheid (REAL):**

| Register | Adres | Naam | Betekenis |
|---|---|---|---|
| 42001 / 42003 | 2000 / 2002 | sensor_PI1 / PI2 | pH/ORP |
| 42005 / 42007 | 2004 / 2006 | sensor_AI1 / AI2 | meestal chloor |
| **42009 / 42011** | **2008 / 2010** | **sensor_AI3 / AI4** | **vaak temperatuur** |
| 42013 / 42015 | 2012 / 2014 | sensor_MI1 / MI2 | module-ingangen |
| 42017 / 42019 | 2016 / 2018 | sensor_K1 / K2 | flow/volume |

**Ruwe ingangssignalen (REAL):** 41001/41003 = PI1/PI2 in mV, 41005/41007 = AI1/AI2 in mA,
41009/41011 = AI3/AI4 in mA.

**Regelkanalen E1…E8**, elk een blok van 50 registers (+50 per kanaal):

| Kanaal | state (DWORD, rw) | meetwaarde (REAL) | setpoint (REAL, rw) | dosering | alarm hoog | alarm laag |
|---|---|---|---|---|---|---|
| E1 | 41201 | **41203** | 41205 | 41207 | 41209 | 41211 |
| E2 | 41251 | 41253 | 41255 | 41257 | 41259 | 41261 |
| E3 | 41301 | 41303 | 41305 | 41307 | 41309 | 41311 |

De tabel in de handleiding bevat tikfouten, maar het patroon "+2 per veld, +50 per kanaal" is
consistent.

**Toestel:** 41092 = lokale tijd van de regelaar (DWORD, seconden sinds 1970, lokale tijd),
41101 = statuswoord (bit 0 = toestel draait), 41041…41046 = relais PO1, PO2, FO1, FO2, RO1, RO2.

**ParamState-bits** (DWORD op 41201, 41251, …): bit 0 parameter aan, bit 1 opstartvertraging,
bit 2 gepauzeerd, bit 3 = 0 → geen flow, bit 4 onderhoud nodig, bit 5 doseert, bit 6 alarm,
bit 7 pauze door timer, **bit 8 sensor buiten bereik of niet aangesloten**, bit 9 onder bereik.

</details>

### 8.3 Welke ingang is de temperatuur?

1. Op de regelaar: *Menu → Inputs*. De ingang met "Temperature" en eenheid °C (p. 89–90).
2. In de behuizing: zit de draad van de temperatuursensor op klem 9/10 (AI3) of 11/12 (AI4)?
3. Of op de webpagina van de module: vergelijk AI3, AI4 en E1 met het scherm van de regelaar
   (§9.4.4).

Zet de juiste bron in de YAML; alleen die gaat naar de cloud:

```yaml
temp_bron: temp_ai4   # of temp_ai3, of temp_e1
```

Bij de IJsberen zit de temperatuursensor op **AI4** (klemmen 11/12), bevestigd door de technieker.
Alle configuraties staan daarom op `temp_ai4`.

### 8.4 pH, redox en chloor

De module leest ook de waterkwaliteit uit. Die waarden staan **alleen op de webpagina van de module**
(met wachtwoord) en in de log. Ze gaan **niet** naar ThingSpeak, Adafruit IO of Ubidots, en dus ook
niet naar de website. Een tijdelijke piek zonder uitleg zou bezoekers alleen ongerust maken.

Welke ingang wat meet, hangt af van de bekabeling (sensoringangen op klem 1–12, §7.5). Standaard staat in de YAML:

```yaml
ph_bron: sensor_pi1      # pH-elektrode op PI1
redox_bron: sensor_pi2   # redox-elektrode (ORP) op PI2
chloor_bron: sensor_ai1  # chloorsensor (4–20 mA) op AI1
```

Bij de IJsberen klopt dit: pH op **PI1**, redox op **PI2** en chloor op **AI1**, bevestigd door de
technieker.

Controleer ter plaatse: vergelijk *PI1*, *PI2*, *AI1* en *AI2* op de webpagina met het scherm van de
regelaar, en pas de bron aan als het anders is. Filters gooien onmogelijke waarden weg: pH buiten
0–14, redox buiten ±2000 mV, chloor buiten 0–20 mg/l. Een niet-aangesloten ingang geeft dan
"onbekend".

## 9. Firmware (ESPHome)

### 9.1 Overzicht

Alle firmware staat onder `esphome/`, één map per module. Elke map heeft een link `secrets.yaml`
naar het ene gedeelde `esphome/secrets.yaml` (§9.2). De YAML-bestanden zelf bevatten geen
geheimen en staan in git.

| Map / bestand | Apparaat (`.local`-naam) | Wat | Uitleg |
|---|---|---|---|
| [mod-dulcopool/mod-dulcopool.yaml](esphome/mod-dulcopool/mod-dulcopool.yaml) | `mod-dulcopool` | **Module 1:** leest temperatuur, pH, redox en chloor uit de DULCOPOOL Pro en stuurt de temperatuur naar de cloud | §9.4 |
| [mod-pompen/mod-pompen.yaml](esphome/mod-pompen/mod-pompen.yaml) + `pompen-ui/` | `mod-pompen` | **Module 2:** relais "Pompen hoog debiet" met een eigen webpagina (Hoog/Laag) | §9.5 |
| [debugging/mod-dulcopool-scan.yaml](esphome/debugging/mod-dulcopool-scan.yaml) | `mod-dulcopool` | Test: zoekt de Modbus-instellingen van de regelaar (tijdelijk op module 1) | §9.6.1 |
| [debugging/modbus_scan.py](esphome/debugging/modbus_scan.py) | – (Mac) | Test: dezelfde scan rechtstreeks vanaf de Mac, zonder ESP32 | §9.6.2 |
| [debugging/rs485-test-zender.yaml](esphome/debugging/rs485-test-zender.yaml), [rs485-test-ontvanger.yaml](esphome/debugging/rs485-test-ontvanger.yaml) | `rs485-test-zender`, `rs485-test-ontvanger` | Test: twee ESP32's praten Modbus met elkaar, zonder regelaar | §9.6.3 |
| [debugging/mod-reader.yaml](esphome/debugging/mod-reader.yaml) | `mod-reader` | Demo: gesimuleerde temperatuur, pH en chloor voor Home Assistant | §9.6.4 |

Gemeenschappelijk voor alle firmware: bord `esp32dev` met ESP-IDF, twee Wi-Fi-netwerken
(hoofd + reserve), een fallback-hotspot `<naam> fallback`, een webpagina met login `admin` /
`web_password`, de Home Assistant-API en draadloos flashen, beide versleuteld met de
`api_encryption_key`.

### 9.2 secrets.yaml: geheimen aanmaken en bewaren

Alle wachtwoorden en sleutels staan in **één bestand**: `esphome/secrets.yaml`. Dat bestand zit
**nooit in git** en wordt nergens gepubliceerd. Het sjabloon
[esphome/secrets.example.yaml](esphome/secrets.example.yaml) staat wel in git, met nepwaarden.

**Wat erin staat:**

| Sleutel | Wat | Gebruikt door | Kwijt of veranderd? |
|---|---|---|---|
| `wifi_ssid`, `wifi_password` | Wi-Fi van het zwembad (alleen 2,4 GHz) | alle firmware | Fallback-hotspot (§9.4.5), daarna `secrets.yaml` aanpassen |
| `wifi_ssid_2`, `wifi_password_2` | Reservenetwerk (bv. thuis of een gsm-hotspot); geen? herhaal het eerste | alle firmware | idem |
| `fallback_ap_password` | Wachtwoord van de hotspot `<naam> fallback` | alle firmware | Nieuw kiezen en flashen; zonder dit wachtwoord blijft bij een nieuw Wi-Fi-wachtwoord alleen USB over |
| `web_password` | Login `admin` op de webpagina van elke module | alle firmware | Nieuw kiezen en flashen (draadloos lukt) |
| `api_encryption_key` | Sleutel voor Home Assistant **én** voor draadloos flashen. Maak er een met `openssl rand -base64 32` | alle firmware | **Zonder de oude sleutel lukt draadloos flashen niet meer**: flash elke module één keer via USB en voeg ze opnieuw toe in Home Assistant |
| `thingspeak_write_key` | Write API Key van kanaal 3588555 | mod-dulcopool | Nieuwe sleutel aanmaken op ThingSpeak, invullen, flashen |
| `adafruit_username`, `adafruit_aio_key` | Adafruit IO-account en Active Key | mod-dulcopool | Nieuwe key op io.adafruit.com |
| `ubidots_token` | Ubidots Default Token | mod-dulcopool | Nieuw token in het Ubidots-profiel |
| `pompen_link_key` | Versleuteling van de link mod-pompen → mod-dulcopool (§9.5). Maak er een met `openssl rand -base64 32` | mod-pompen, mod-dulcopool | Nieuwe sleutel invullen en **beide** modules flashen; zolang ze verschillen, komen de pompwaarden niet door |

De leessleutels van de **website** staan hier niet in: die zijn Netlify-omgevingsvariabelen (§10.4).

**Aanmaken op een nieuwe computer:**

```bash
cd esphome
cp secrets.example.yaml secrets.yaml      # of: plak de inhoud uit de wachtwoordkluis
for d in mod-dulcopool mod-pompen debugging; do ln -sf ../secrets.yaml $d/secrets.yaml; done
git check-ignore -v secrets.yaml mod-dulcopool/secrets.yaml   # moet beide bestanden tonen
```

`git check-ignore` bevestigt dat git het bestand en de links negeert (regels in
[.gitignore](.gitignore) en [esphome/.gitignore](esphome/.gitignore)). Toont `git status` toch een
`secrets.yaml`, commit dan niets en controleer eerst die `.gitignore`-bestanden.

**Bewaren:**

1. **Hoofdkopie in de wachtwoordkluis van de club** (bv. Bitwarden of 1Password): een *beveiligde
   notitie* "IJsberen-module – secrets.yaml" met de **volledige inhoud** van het bestand. Zet er de
   datum bij van de laatste wijziging.
2. **Elke wijziging meteen in de kluis zetten.** Verander je iets in `secrets.yaml` (nieuw Wi-Fi,
   nieuwe sleutel), werk dan dezelfde dag de notitie bij. De modules draaien met de waarden van de
   laatste flash; een verouderde kopie betekent later flashen via USB.
3. **Home Assistant (Device Builder)** heeft een eigen kopie: rechtsboven *Secrets*. Houd die gelijk
   met de kluis, anders bouwt de Device Builder firmware met andere wachtwoorden.
4. **Niet** via mail, WhatsApp of een gedeelde map doorsturen, niet in een screenshot, niet in een
   issue of chat plakken en nooit in de website-map (`website/` gaat volledig online).
5. Op de laptop staat het bestand alleen in `esphome/`. Een back-up van de laptop (Time Machine) is
   prima, zolang die versleuteld is.

**Een sleutel is uitgelekt?** Maak een nieuwe aan op het platform (ThingSpeak, Adafruit, Ubidots)
of kies een nieuw wachtwoord, zet die in `secrets.yaml` en in de kluis, en flash de betrokken
modules (§9.3). De oude sleutel werkt dan niet meer.

### 9.3 Lokaal flashen vanaf de Mac

Dit werkt voor elke firmware in de tabel van §9.1; vervang `MAP` en `BESTAND` door de juiste
waarden (bv. `mod-pompen` en `mod-pompen.yaml`).

**Eenmalig voorbereiden:**

1. ESPHome installeren (2026.9 of nieuwer, nodig voor het versleuteld draadloos flashen):

   ```bash
   brew install esphome
   esphome version
   ```

2. `secrets.yaml` en de links aanmaken (§9.2).
3. macOS: *Systeeminstellingen → Privacy en beveiliging → Lokaal netwerk*: zet **Terminal** (of de
   app waarin je `esphome` start) aan. Anders faalt draadloos flashen met `No route to host`.
4. Configuratie controleren, vanuit de map van de firmware:

   ```bash
   cd esphome/MAP
   esphome config BESTAND
   ```

   Je moet eindigen met `INFO Configuration is valid!`.

**De eerste keer: via USB.** Een nieuw bordje heeft nog geen ESPHome, dus de eerste keer gaat altijd
via de kabel.

1. Sluit de NodeMCU aan met een USB-C-**data**kabel, **zonder 12 V** op de module.
2. Zoek de poort:

   ```bash
   ls /dev/cu.*
   ```

   Je zoekt iets als `/dev/cu.usbserial-10`. Zie je niets, probeer een andere kabel of installeer de
   [CH34x-driver van WCH](https://www.wch-ic.com/downloads/CH34XSER_MAC_ZIP.html).
3. Compileren en flashen:

   ```bash
   cd esphome/MAP
   esphome run BESTAND --device /dev/cu.usbserial-10
   ```

   - De eerste compilatie duurt 5–15 minuten (de ESP32-toolchain wordt gedownload); later ± 1 minuut.
   - Blijft het hangen op `Connecting....`, houd dan de **BOOT**-knop ingedrukt tot het uploaden begint.
   - Na het flashen toont het venster de logs. Stoppen met `Ctrl+C`; de module blijft draaien.

**Daarna: draadloos (OTA).** De Mac en de module moeten op hetzelfde netwerk zitten.

```bash
cd esphome/MAP
esphome run BESTAND --device NAAM.local     # bv. mod-pompen.local
```

- Werkt `.local` niet, gebruik dan het IP-adres (staat in de router of in de USB-logs bij
  `WiFi Connected!`).
- Draadloos flashen is versleuteld met de `api_encryption_key`. Draait er op een module nog firmware
  van vóór ESPHome 2026.9 (met een apart OTA-wachtwoord), of is de sleutel veranderd, dan weigert de
  module de upload: flash dan **één keer via USB**.
- De webpagina's laten geen firmware-upload toe; flashen gaat alleen via `esphome run`.

**Logs bekijken zonder te flashen:**

```bash
esphome logs BESTAND --device /dev/cu.usbserial-10    # via USB
esphome logs BESTAND --device NAAM.local              # via Wi-Fi
```

Of open `http://NAAM.local` in de browser (login `admin` / `web_password`).

**Alternatief: ESPHome Device Builder in Home Assistant.** Zet dezelfde sleutels in *Secrets*
(rechtsboven), maak een nieuw apparaat met dezelfde naam aan ("Skip" bij installeren), vervang de
YAML door het bestand uit deze repo en kies *Install*. De bovenaan elk YAML-bestand beschreven
stappen gelden daar ook.

### 9.4 Module 1: DULCOPOOL modbus lezer (mod-dulcopool)

De ESP32 in het kastje naast de regelaar: [esphome/mod-dulcopool/mod-dulcopool.yaml](esphome/mod-dulcopool/mod-dulcopool.yaml).
In Home Assistant heet ze *DULCOPOOL modbus lezer*.

#### 9.4.1 Wat de configuratie doet

| Onderdeel | Instelling |
|---|---|
| Bord | `esp32dev`, framework ESP-IDF |
| Modbus | UART met `tx_pin: GPIO16` / `rx_pin: GPIO17`, 19200 8N2, slave-adres 1, elke 30 s |
| Sensoren | AI3, AI4, E1 en de ruwe stromen van AI3/AI4; `Watertemperatuur` = kopie van `temp_bron`, gefilterd op −5 … 45 °C |
| Waterkwaliteit | PI1, PI2, AI1, AI2 en hun ruwe signalen; `pH`, `Redox` en `Vrij chloor` = kopie van `ph_bron`, `redox_bron`, `chloor_bron` (§8.4). Alleen lokaal. |
| Bewaking | "Meting actueel" staat aan zolang er de laatste 2 minuten een geldige temperatuur binnenkwam |
| Versturen | Elke 15 min en 2 min na het opstarten; alleen als "Meting actueel" aan staat |
| Verbindingstest | Schakelaar "Test: Wi-Fi-signaal versturen zonder meting" (standaard **aan**): zonder actuele meting gaat alleen het Wi-Fi-signaal naar ThingSpeak (`field2`). Zet hem uit zodra de regelaar antwoordt (§9.4.4). |
| Cloud | **Alleen de watertemperatuur**: HTTPS-POST naar ThingSpeak (`field1` = temperatuur, `field2` = Wi-Fi-signaal), Adafruit IO en Ubidots; certificaten worden gecontroleerd |
| Pompen | Ontvangt de waarden van mod-pompen (versleutelde UDP, `pompen_link_key`): *Pompen: debiet*, *pomp 1/2*, *storing 1/2*, *waterniveau* en *verbinding*. Schakelaar *Pompen: hoog debiet* stuurt het relais op mod-pompen. Alleen lokaal, niet naar de cloud (§9.5) |
| Webpagina | `http://mod-dulcopool.local` (gebruiker `admin`): eigen startpagina (kaarten onder elkaar, gemaakt voor de gsm) met de blokken **Zwembad** (pH, vrije chloor, temperatuur, redox), **Pompen** (debiet, storing pomp 1/2, pomp 1/2 draait of niet, verbinding, schakelaar *Laag / Hoog*) en **Beheer** (module herstarten), daaronder de live logs en ingeklapt *Alle waarden van de module* (ruwe Modbus-registers). Code in [dulcopool-ui/](esphome/mod-dulcopool/dulcopool-ui/dulcopool.js), mee in de firmware gebakken; niets van internet. De knop "Nu naar de cloud sturen" en de testschakelaar staan niet op de pagina, wel in Home Assistant. In de Device Builder: kopieer eerst de map `dulcopool-ui/` naar `/config/esphome/dulcopool-ui/` |
| Wi-Fi | Bij geen verbinding na ± 1 min: hotspot `mod-dulcopool fallback` om een nieuw netwerk in te stellen |
| Updates | Via Wi-Fi (OTA), versleuteld met de `api_encryption_key` |

#### 9.4.2 Flashen

Volg §9.3 met `MAP` = `mod-dulcopool`:

```bash
cd esphome/mod-dulcopool
esphome run mod-dulcopool.yaml --device /dev/cu.usbserial-10      # eerste keer, op de werkbank
esphome run mod-dulcopool.yaml --device mod-dulcopool.local       # daarna via Wi-Fi
```

**In het kastje: nooit USB en 12 V tegelijk** (§7.3). Draadloos flashen lukt alleen vanaf een toestel
op het netwerk van het zwembad. Moet het toch via USB ter plaatse, haal dan eerst de 5 V-draad van
de stepdown los.

#### 9.4.3 Werkbanktest (zonder regelaar)

| Wat je controleert | Verwacht resultaat |
|---|---|
| Wi-Fi | In de log `WiFi Connected!` met een IP-adres |
| Webpagina | `http://mod-dulcopool.local`, inloggen met `admin` en je `web_password` |
| Modbus | Waarschuwingen `no response received`: normaal zonder regelaar |
| "Meting actueel" | **uit** |
| Knop "Nu naar de cloud sturen" | Log: `Geen actuele temperatuurmeting: geen temperatuur verstuurd`, daarna `ThingSpeak (test): HTTP 200` |
| ThingSpeak | Op het kanaal verschijnt een punt in de grafiek *Wi-Fi signaal*; *watertemperatuur* blijft leeg. De website blijft de laatste echte temperatuur tonen (grijs zodra die ouder is dan 45 min). |

#### 9.4.4 Test ter plaatse


1. Regelaar: Modbus-instellingen controleren (§8.1), kijken wat er aan klem 17 hangt (§7.3).
2. Staat het Wi-Fi van het zwembad nog niet in `secrets.yaml`, vul het in en flash nog thuis via
   USB.
3. Regelaar spanningsloos, kabel aansluiten op klem 31/32/18/17 (§7.2), stepdown controleren
   (§7.3), regelaar aanzetten. De module start mee.
4. Open de webpagina. Binnen 30 s verschijnen waarden bij AI3, AI4 en E1. Kies de bron die de
   watertemperatuur toont (§8.3) en flash via Wi-Fi als het niet AI3 is.
   Doe hetzelfde voor pH, redox en chloor (§8.4).
5. **Watertemperatuur** heeft een waarde en **Meting actueel** staat aan.
6. Druk op **Nu naar de cloud sturen**. In de log:

   ```
   Versturen: 7.40 °C
   ThingSpeak: HTTP 200
   Adafruit IO: HTTP 200
   Ubidots: HTTP 200
   ```

   Controleer ThingSpeak-kanaal 3588555 en de website. ThingSpeak aanvaardt maar één update per
   15 s; twee keer snel na elkaar geeft `0`.
7. Zet op de webpagina de schakelaar **Test: Wi-Fi-signaal versturen zonder meting** uit. Anders
   komt er bij een korte Modbus-storing een testpunt zonder temperatuur op ThingSpeak. (De website
   slaat zulke punten over en toont de laatste echte temperatuur.)
8. Laat het een uur draaien: er moeten 4–5 punten bijgekomen zijn.
9. Monteer alles in het kastje en plak een etiket met de naam van de fallback-hotspot (§9.4.5).

#### 9.4.5 Als het Wi-Fi-wachtwoord verandert


1. Na ± 1 minuut zonder verbinding start de module de hotspot **`mod-dulcopool fallback`**.
2. Verbind met je gsm (wachtwoord: `fallback_ap_password`). Er opent een venster; anders surf je
   naar `http://192.168.4.1`.
3. Kies het netwerk en geef het nieuwe wachtwoord in. De module verbindt opnieuw.
4. Pas daarna ook `secrets.yaml` aan, zodat een volgende flash het juiste wachtwoord bevat.

Bewaar het hotspotwachtwoord in de wachtwoordkluis van de club: zonder blijft alleen flashen via USB
over.

#### 9.4.6 Probleemoplossing

| Symptoom | Oorzaak / oplossing |
|---|---|
| Geen `/dev/cu.usbserial…` | Laadkabel i.p.v. datakabel, of CH34x-driver ontbreekt |
| `Failed to connect to ESP32` | BOOT-knop ingedrukt houden tijdens `Connecting...` |
| Geen Wi-Fi | Alleen 2,4 GHz werkt; gebruik de fallback-hotspot (§9.4.5) |
| Modbus: geen antwoord | 1) A en B wisselen. 2) Groene massa-ader naar klem 18. 3) Instellingen 19200, pariteit, adres 1. 4) TXD/RXD (D16/D17) wisselen. 5) Bias-schakelaars RS+/RS− aanzetten. |
| Onzinwaarde (bv. `1.2e-41`) | Verkeerde woordvolgorde: probeer `FP32` i.p.v. `FP32_R` |
| Plausibele waarde, maar niet de temperatuur | Verkeerde `temp_bron` (§8.3) |
| Watertemperatuur leeg, sensorwaarde wel ingevuld | Waarde valt buiten −5 … 45 °C en wordt weggefilterd; controleer de schaal op de regelaar |
| Herstart steeds (`Brownout detector was triggered`) | 5 V zakt weg: meet de stepdown onder belasting, controleer zekering en klem 17 |
| Module dood, regelaar werkt | Zekering doorgeslagen of stepdown los; spanningsloos maken en nakijken |
| `HTTP -1` of `verzenden mislukt` | Geen internet, DNS of firewall (poort 443 naar buiten) |
| ThingSpeak antwoordt `0` | Verkeerde Write API Key of minder dan 15 s sinds de vorige update |
| Adafruit `401` / `404` | Verkeerde sleutel, gebruikersnaam of feed-key; `429` = te veel aanvragen |
| Ubidots `401` / `404` | Verkeerde token; probeer `ubidots_host: things.ubidots.com` |

### 9.5 Module 2: Pompen hoog debiet (mod-pompen)

Een aparte ESP32 (los van de temperatuurmodule) met één relais, een analoge debietmeter en vijf
statusingangen. Surf je naar het IP-adres van de module (of `http://mod-pompen.local`), dan zie je
de pagina **Debiet pompen**: één grote knop **Hoog / Laag**, daaronder *Huidige debiet: Hoog* of
*Laag* en een overzicht met het gemeten debiet, pomp 1/2 (*Draait / Stil*), storing 1/2
(*OK / Storing*, rood bij storing) en het waterniveau. Relais aan = Hoog, relais af = Laag. Alles
volgt live; staat er *Geen verbinding met de module*, dan is de knop geblokkeerd.

Pinnen en draadkleuren (zelfde pinnen als de oude Arduino-sketch `Websocket_ESP32_Pavame_V2.ino`):

![Aansluitschema mod-pompen](docs/aansluitschema_pompen_esp32.svg)

| GPIO | Draad | Functie | Naam in de sketch |
|---|---|---|---|
| 2 | groen | Uitgang → IN van de relaismodule (hoog debiet); ook de ingebouwde blauwe LED | `HOGE_SNELHEID_PIN` (was GPIO23) |
| 32 | blauw | Analoge ingang debietmeter, 0–3,1 V | (actieve `loop()`: `analogRead(32)`) |
| 21 | oranje | Pomp 1 draait | `POMP1_PIN` |
| 19 | geel | Pomp 2 draait | `POMP2_PIN` |
| 5 | paars | Storing 1 | `FOUT1_PIN` |
| 15 | grijs | Storing 2 | `FOUT2_PIN` |
| 4 | blauw | Waterniveau | `WATERNIVEAU_PIN` |

- **Twee blauwe draden**: debietmeter en waterniveau zijn allebei blauw. Markeer er één (tape of
  label) zodat ze niet verwisseld worden.
- **Ingangen**: potentiaalvrij contact tussen de pin en GND, zonder externe spanning. De module
  gebruikt de interne pull-up: contact dicht = aan (net als *active LOW* in de sketch). Werkt een
  ingang omgekeerd, zet dan `ingangen_inverted: "false"`.
- **Storing 1** zat in de oude kast niet op GPIO5; bij de nieuwe bedrading gaat de paarse draad wel
  naar GPIO5. GPIO5 en GPIO15 zijn strapping-pinnen, maar een gesloten contact bij het opstarten
  stoort niet.
- **Debietmeter**: maximaal 3,3 V op de pin. Een sensor met 0–10 V of 4–20 mA heeft eerst een
  spanningsdeler of shuntweerstand nodig. *Debiet spanning* toont de gemeten spanning; *Debiet*
  rekent die lineair om met `debiet_v_min`, `debiet_v_max` en `debiet_max` bovenaan de YAML. Die
  staan voorlopig op 0–3,0 V = 0–100 m³/h: vul de waarden van de debietmeter in.

| | |
|---|---|
| Configuratie | [esphome/mod-pompen/mod-pompen.yaml](esphome/mod-pompen/mod-pompen.yaml) (geen geheimen, direct bruikbaar) |
| Webpagina | [esphome/mod-pompen/pompen-ui/pompen.js](esphome/mod-pompen/pompen-ui/pompen.js) en [pompen.css](esphome/mod-pompen/pompen-ui/pompen.css), worden mee in de firmware gebakken |
| Home Assistant (Device Builder) | Kopieer eerst de map `pompen-ui/` naar `/config/esphome/pompen-ui/` (add-on *Samba share* → share `config` → map `esphome`, of *File editor*), plak dan `mod-pompen.yaml` bij het apparaat en kies *Install* |
| Webserver | Versie 3 zonder de standaardinterface van ESPHome (`js_url: ""`): alleen onze eigen `/0.css` en `/0.js`, niets van internet. Aanmelden met **digest** (wachtwoord gaat niet leesbaar over het netwerk); geen firmware-upload via de webpagina (`ota: false`) |
| Flashen (OTA) | **Versleuteld** met de `api_encryption_key` (§9.3). Draait er nog firmware van vóór ESPHome 2026.9 op de module, flash dan één keer via USB |
| Geheimen | Dezelfde `esphome/secrets.yaml` als module 1 (§9.2) |
| Relais | **GPIO2** (D2, groene draad) → IN van de relaismodule; VCC naar 5 V (of 3,3 V, zie de module), GND naar GND |
| LED | De ingebouwde blauwe LED hangt ook aan GPIO2: LED aan = pin hoog = relais aan = Hoog (bij `relais_inverted: "false"`). GPIO2 is een strapping-pin: lukt flashen via USB niet met het relais aangesloten, koppel de groene draad dan even los |
| Home Assistant | Switch *Pompen hoog debiet*, sensoren *Debiet* en *Debiet spanning*, binaire sensoren *Pomp 1*, *Pomp 2*, *Storing 1*, *Storing 2*, *Waterniveau* |
| Doorsturen naar mod-dulcopool | Alle waarden plus de stand van het relais gaan versleuteld per UDP-broadcast (poort 18511) naar mod-dulcopool, bij elke wijziging en minstens elke 15 s. Op `http://mod-dulcopool.local` staan ze als *Pompen: debiet*, *Pompen: pomp 1*, … |
| Schakelen vanaf mod-dulcopool | *Pompen: hoog debiet* op mod-dulcopool is een schakelaar: ze toont de echte stand van het relais en stuurt bij een druk een versleutelde opdracht (met *rolling code*, dus niet opnieuw af te spelen) naar mod-pompen. Elke druk krijgt een nieuw volgnummer; mod-pompen voert alleen een nieuwe opdracht uit, nooit het herhalen van een oude. Schakel je daarna op mod-pompen zelf, dan blijft dat zo. Na een herstart van mod-pompen wordt een opdracht van vóór de herstart **niet** uitgevoerd: het relais blijft uit. Zonder verbinding is de schakelaar onbekend en gebeurt er niets |
| Verbinding | *Pompen: verbinding* gaat af als er 60 s niets binnenkomt; de pompwaarden worden dan onbekend. Beide modules moeten op **hetzelfde Wi-Fi-netwerk** zitten (een broadcast gaat niet van het ene Wi-Fi-netwerk naar het andere) en dezelfde `pompen_link_key` hebben |
| Aanmelden | Gebruiker `admin`, wachtwoord `web_password` uit `secrets.yaml` |
| Na stroomuitval | Relais altijd af, dus debiet **Laag** (`restore_mode: ALWAYS_OFF`) |
| Logs | Verborgen pagina `http://mod-pompen.local/#logs`: live, alleen nieuwe regels sinds het openen |

Schakelt het relais omgekeerd (Laag op de pagina = relais aangetrokken)? Dan is het een module met
*low level trigger*: zet `relais_inverted: "true"` bovenaan de YAML en flash opnieuw.

Flashen, volgens §9.3:

```bash
cd esphome/mod-pompen
esphome run mod-pompen.yaml --device /dev/cu.usbserial-10   # eerste keer via USB
esphome run mod-pompen.yaml --device mod-pompen.local       # daarna via Wi-Fi
```

Controle na het flashen: open `http://mod-pompen.local`, log in en druk op de knop. Het relais klikt
en onderaan staat *Huidige debiet: Hoog*.

Het relais is ook beschikbaar in Home Assistant (zelfde `api_encryption_key`). Schakel je met het relais
230 V, laat dat dan aansluiten door een elektricien; de relaismodule moet geschikt zijn voor de
stroom van de pompen (of stuurt een contactor aan).

### 9.6 Tests en hulpmiddelen (`esphome/debugging/`)

Hulpmiddelen om een probleem stap voor stap te isoleren. Geen enkele ervan stuurt iets naar de
cloud. Ze gebruiken dezelfde `secrets.yaml` (de link `debugging/secrets.yaml`) en worden geflasht
zoals in §9.3, met `MAP` = `debugging`.

| Vraag | Test | Nodig |
|---|---|---|
| Module 1 krijgt geen antwoord van de regelaar: welke instelling gebruikt die? | Scanfirmware op module 1 (§9.6.1) | Module 1 in het kastje |
| Ligt het aan de ESP32 of aan de rest? | `modbus_scan.py` vanaf de Mac (§9.6.2) | USB-TTL-adapter + H28, of een USB-RS485-stick |
| Werken de H28-modules en de bedrading? | Twee ESP32's met elkaar (§9.6.3) | 2× ESP32 + 2× H28, geen regelaar |
| Hoe ziet het eruit in Home Assistant? | Demo mod-reader (§9.6.4) | 1 losse ESP32, geen bedrading |

#### 9.6.1 Modbus-scanfirmware (mod-dulcopool-scan)

[esphome/debugging/mod-dulcopool-scan.yaml](esphome/debugging/mod-dulcopool-scan.yaml) vervangt
**tijdelijk** de gewone firmware op module 1. Ze heeft dezelfde naam (`mod-dulcopool`) en dezelfde
sleutel, dus je flasht ze gewoon draadloos over de gewone firmware heen:

```bash
cd esphome/debugging
esphome run mod-dulcopool-scan.yaml --device mod-dulcopool.local
```

De scan probeert om de 400 ms een andere combinatie: 4800–115200 baud, 8N2/8E1/8O1/8N1 en adressen
1–10 (een ronde duurt ongeveer 1,5 minuut en begint dan opnieuw). Elk antwoord, ook onleesbare
bytes, komt in de logs en op de webpagina (`http://mod-dulcopool.local`) onder *Scan: gevonden*.
Tijdens de scan gaat er niets naar de cloud; de website wordt na 45 minuten grijs.

- **Iets gevonden:** zet snelheid, pariteit, stopbits en adres in `mod-dulcopool/mod-dulcopool.yaml`
  (`uart:` en `modbus_controller:`, zie §8.1).
- **Niets gevonden:** de regelaar zendt niet. Controleer *Modbus on RS485* = RTU, de bedrading en de
  massa (klem 18), of test de rest met §9.6.2 en §9.6.3.

**Daarna altijd de gewone firmware terugzetten:**

```bash
cd esphome/mod-dulcopool
esphome run mod-dulcopool.yaml --device mod-dulcopool.local
```

#### 9.6.2 Modbus-scan vanaf de Mac (modbus_scan.py)

[esphome/debugging/modbus_scan.py](esphome/debugging/modbus_scan.py) doet dezelfde scan rechtstreeks
vanaf de Mac, zonder ESP32. Zo sluit je de ESP32 en zijn firmware uit.

Bedrading: USB-TTL-adapter TXD → H28 RXD, RXD → TXD, GND → GND, 3,3 V → VCC; H28 A+ → klem 31,
B− → klem 32, GND → klem 18. Een USB-RS485-stick gaat rechtstreeks op klem 31/32/18.

Het script gebruikt `pyserial`, dat al in de Python van ESPHome zit:

```bash
cd esphome/debugging
/opt/homebrew/opt/esphome/libexec/bin/python modbus_scan.py                                 # toont de poorten
/opt/homebrew/opt/esphome/libexec/bin/python modbus_scan.py /dev/cu.usbserial-XXXX          # volledige scan
/opt/homebrew/opt/esphome/libexec/bin/python modbus_scan.py /dev/cu.usbserial-XXXX --snel   # alleen 19200 8N2 adres 1, herhaald
```

Elke ontvangen byte wordt getoond, met de combinatie waarbij ze binnenkwam.

#### 9.6.3 RS-485 testen zonder regelaar (twee ESP32's)

Antwoordt de regelaar niet, dan test je hiermee de H28-modules, de bedrading en de firmware los van
de DULCOPOOL. Twee ESP32's met elk een H28 praten Modbus met elkaar, op een lage snelheid (1200 baud,
8N2):

| Firmware | Rol | Wat hij doet |
|---|---|---|
| [esphome/debugging/rs485-test-zender.yaml](esphome/debugging/rs485-test-zender.yaml) | Modbus-master | Stuurt elke 3 s een teller naar register 40011 van de ontvanger en leest 40001/40002 terug |
| [esphome/debugging/rs485-test-ontvanger.yaml](esphome/debugging/rs485-test-ontvanger.yaml) | Modbus-slave, adres 1 | Bewaart de ontvangen teller, beantwoordt leesvragen met een vraagteller en zijn uptime |

```text
   ESP32 "zender"           H28 (1)                         H28 (2)           ESP32 "ontvanger"
  ┌─────────────┐       ┌─────────────┐                 ┌─────────────┐       ┌─────────────┐
  │ GPIO17 (D17)├──────►│ RXD      A+ ├─────────────────┤ A+      RXD │◄──────┤ (D17) GPIO17│
  │ GPIO16 (D16)│◄──────┤ TXD      B− ├─────────────────┤ B−      TXD ├──────►│ (D16) GPIO16│
  │ 3V3         ├───────┤ VCC     GND ├─────────────────┤ GND     VCC ├───────┤ 3V3         │
  │ GND         ├───────┤ GND         │                 │         GND ├───────┤ GND         │
  └──────┬──────┘       └─────────────┘                 └─────────────┘       └──────┬──────┘
        USB                                                                          USB
```

- Aan de ESP32-kant is de bedrading **exact dezelfde** als in het kastje (§7.1): RXD van de H28 op
  GPIO17, TXD op GPIO16, VCC op **3V3** (niet 5V).
- Aan de bus-kant: A+ op A+, B− op B−, GND op GND. Korte draadjes volstaan; eindweerstanden zijn
  bij deze lengte en snelheid niet nodig.
- Voed beide ESP32's via USB (Mac, laders of powerbank). Niet tegelijk 12 V en USB op de module in
  het kastje.

Flashen: elk bordje apart via USB (daarna kan het draadloos):

```bash
cd esphome/debugging
esphome run rs485-test-ontvanger.yaml --device /dev/cu.usbserial-XXXX
esphome run rs485-test-zender.yaml --device /dev/cu.usbserial-YYYY
```

Wat je ziet als het werkt:

| Waar | Teken dat het werkt |
|---|---|
| Lampjes H28 bij de zender | **RX** flitst (vraag gaat de bus op), meteen daarna **TX** (antwoord komt binnen) |
| Lampjes H28 bij de ontvanger | **TX** flitst (vraag komt binnen), meteen daarna **RX** (antwoord gaat terug) |
| Log zender (http://rs485-test-zender.local) | `>>> VERBINDING OK: de ontvanger antwoordt`, en de sensoren *Ontvanger: …* krijgen waarden |
| Log ontvanger (http://rs485-test-ontvanger.local) | `>>> ONTVANGEN van de zender: 1, 2, 3…` en `Leesvraag … beantwoord` |

Hoe je het resultaat leest:

- **Werkt het**: de H28's, de GPIO's en de firmware zijn in orde. Het probleem zit dan bij de
  regelaar of de kabel ernaartoe.
- **Zender-RX flitst, ontvanger-TX niet**: het signaal komt niet over de bus; kijk A+/B−/GND na, of
  wissel A+ en B− aan één kant.
- **Ontvanger-TX flitst, maar geen antwoord**: kijk de draad H28 TXD → GPIO16 van de ontvanger na
  en de draad GPIO17 → RXD.
- **Wissel de H28's om** (en de ESP32's) om een defecte module te vinden.
- Lukt 1200 baud niet, zet `baud: "9600"` in **beide** bestanden. Sommige modules met automatische
  richting werken slecht op heel lage snelheden.

Was een van de twee bordjes module 1 uit het kastje, zet daar dan de gewone firmware terug:

```bash
cd esphome/mod-dulcopool && esphome run mod-dulcopool.yaml --device /dev/cu.usbserial-XXXX
```

#### 9.6.4 Demo zonder regelaar (mod-reader)

[esphome/debugging/mod-reader.yaml](esphome/debugging/mod-reader.yaml) is een losse ESP32 zonder
bedrading die **doet alsof** ze de regelaar uitleest. Bedoeld om te tonen hoe de waarden in Home
Assistant binnenkomen. Elke minuut een nieuwe waarde. De beweging is versneld (sinusgolf + kleinere
tweede golf + wat ruis), zodat je binnen een half uur een volledige cyclus in de grafiek ziet:

| Sensor | Bereik | Eenheid | Periode |
|---|---|---|---|
| Watertemperatuur | 24,0 – 30,0 | °C | 20 min |
| pH | 6,8 – 7,8 | (pH) | 24 min |
| Vrij chloor | 0,3 – 2,0 | mg/L (= ppm) | 16 min |

```bash
cd esphome/debugging
esphome run mod-reader.yaml --device /dev/cu.usbserial-XXXX
```

Daarna kan het ook draadloos (`--device mod-reader.local`). In Home Assistant:
Instellingen → Apparaten & diensten → *mod-reader* ontdekt → Configureren met de `api_encryption_key`.
Het apparaat heet daar *Zwembad demo*; een kaart *Geschiedenis* met de drie sensoren toont de golven.
Elke waarde staat ook in het logvenster (`[demo]`) op http://mod-reader.local.

## 10. Cloud en website

ThingSpeak is de hoofdbron (onbeperkte historiek, levert aan de website). Adafruit IO en Ubidots
zijn extra dashboards. Wil je er één weglaten, verwijder dan het blok in het `publiceer`-script van
de YAML. Bij één punt per 15 minuten gaat het om ± 35 000 berichten per jaar, ruim binnen alle
gratis limieten.

| Platform | Gratis plan | Historiek |
|---|---|---|
| [ThingSpeak](https://thingspeak.mathworks.com) | 3 miljoen berichten/jaar, 4 kanalen, min. 15 s tussen updates; alleen niet-commercieel | onbeperkt |
| [Adafruit IO](https://io.adafruit.com) | 10 feeds, 5 dashboards, 30 datapunten/min | 30 dagen |
| [Ubidots STEM](https://ubidots.com/stem) | ± 3 toestellen, niet-commercieel; limieten veranderen geregeld | ± 1 maand |

**Waar elke sleutel terechtkomt:**

| Waarde | Bestand | Veld |
|---|---|---|
| ThingSpeak Write API Key | `esphome/secrets.yaml` | `thingspeak_write_key` |
| ThingSpeak Channel ID (3588555) | Netlify-omgevingsvariabele (optioneel, standaard 3588555) | `THINGSPEAK_KANAAL` |
| Adafruit Username | `esphome/secrets.yaml` | `adafruit_username` |
| Adafruit Active Key | `esphome/secrets.yaml` | `adafruit_aio_key` |
| Ubidots Default Token | `esphome/secrets.yaml` | `ubidots_token` |

### 10.1 ThingSpeak

1. Account op [thingspeak.mathworks.com](https://thingspeak.mathworks.com).
2. **Channels → New Channel**: Field 1 `watertemperatuur`, Field 2 `Wi-Fi signaal`.
3. Tab **Sharing** → *Share channel view with everyone* (de website leest zonder sleutel).
4. Tab **API Keys** → **Write API Key** naar `secrets.yaml`.
5. Test:

   ```bash
   curl -s -X POST https://api.thingspeak.com/update.json -H "THINGSPEAKAPIKEY: JOUW_WRITE_KEY" -H "Content-Type: application/json" -d '{"field1": 7.4}'
   ```

   Een `entry_id` in het antwoord = goed. Testpunten wis je via **Channel Settings → Clear Channel**.

### 10.2 Adafruit IO

1. Account op [io.adafruit.com](https://io.adafruit.com).
2. **Feeds → New Feed** `zwembad-temperatuur` (de key moet ook `zwembad-temperatuur` zijn).
3. Geel sleutel-icoon: **Username** naar de YAML, **Active Key** naar `secrets.yaml`.
4. Test:

   ```bash
   curl -s -X POST "https://io.adafruit.com/api/v2/JOUW_USERNAME/feeds/zwembad-temperatuur/data" -H "X-AIO-Key: JOUW_AIO_KEY" -H "Content-Type: application/json" -d '{"value": 7.4}'
   ```

5. **Dashboards → New Dashboard** met een *Gauge* en een *Line Chart* op de feed.

### 10.3 Ubidots STEM

1. Account op [ubidots.com/stem](https://ubidots.com/stem).
2. Profiel → **API Credentials** → **Default Token** naar `secrets.yaml`.
3. Test (maakt meteen toestel `dulcopool-pro` met variabele `temperatuur` aan):

   ```bash
   curl -s -X POST "https://industrial.api.ubidots.com/api/v1.6/devices/dulcopool-pro" -H "X-Auth-Token: JOUW_TOKEN" -H "Content-Type: application/json" -d '{"temperatuur": 7.4}'
   ```

   `401`/`404`? Probeer host `things.ubidots.com` en zet die bij `ubidots_host` in de YAML.
4. **Data → Dashboards** met een *Thermometer* en *Line chart*; optioneel **Data → Events** voor
   e-mailalarmen (te warm/koud, geen data).

### 10.4 Website (Netlify)

De site **ijsberen-boom** op Netlify (<https://ijsberen-boom.netlify.app>) bestaat uit deze delen:

| Onderdeel | Bestand | Wat |
|---|---|---|
| Pagina `/` | [website/index.html](website/index.html) | "Bij de IJsberen in Boom is het water momenteel" met de temperatuur zo groot als het scherm toelaat, en "(laatste update: …)". Ververst elke 5 minuten. |
| Pagina `/iframe.html` | [website/iframe.html](website/iframe.html) | Alleen de temperatuur, om in te sluiten. Kleuren (#457AB0, #26517D, wit) en lettertype Oswald van ijsberen-boom.be; het getal vult elk kader. Geen meting van de laatste 2 uur = leeg kader. |
| Pagina `/demo.html` | [website/demo.html](website/demo.html) | De foto van het zwembad ([website/zwembad.jpg](website/zwembad.jpg), kopie van de banier van ijsberen-boom.be) schermvullend, met rechtsboven een vierkant vak met `iframe.html`; schaalt mee met het venster en is te vergroten aan de hoek linksonder. |
| Pagina `/historiek.html` | [website/historiek.html](website/historiek.html) | Lijngrafiek van de watertemperatuur over de laatste 24 uur, 7 dagen (standaard) of 30 dagen, met een trendlijn die losse pieken negeert (lopende mediaan). Toont de laatste meting, laagste, hoogste en gemiddelde volgens de trend, en een tabel per dag. Gelinkt onderaan de homepage. |
| Pagina `/test.html` | [website/test.html](website/test.html) | Testpagina: per clouddienst de laatste meting en hoe oud ze is (*actueel*, *ouder dan 45 min*, *fout* of *niet ingesteld*), plus wat de website op dat moment toont. Ververst elke minuut. Niet geïndexeerd door zoekmachines. |
| Functie `/api/temperatuur` | [netlify/functions/temperatuur.mjs](netlify/functions/temperatuur.mjs) | Vraagt de clouddiensten en geeft de meest recente meting terug als JSON (15 min gecachet). |
| Functie `/api/historiek` | [netlify/functions/historiek.mjs](netlify/functions/historiek.mjs) | Alle metingen van de laatste 30 dagen uit ThingSpeak (de enige bron met onbeperkte historiek, geen sleutel nodig), plus laagste, hoogste en gemiddelde per dag in Belgische tijd. 15 minuten gecachet. |
| Functie `/api/bronnen` | [netlify/functions/bronnen.mjs](netlify/functions/bronnen.mjs) | Vraagt **alle drie** de clouddiensten rechtstreeks op, zonder cache, en geeft per dienst de meting of de fout terug. Voor `test.html`. |
| Gedeelde code | [netlify/lib/bronnen.mjs](netlify/lib/bronnen.mjs) | Adressen en sleutels van ThingSpeak, Adafruit IO en Ubidots, gebruikt door de drie functies. |

Antwoord van `/api/temperatuur`, bv.:

```json
{"temperatuur": 6.74, "eenheid": "°C", "gemeten_op": "2026-12-02T13:20:51.000Z", "bron": "ThingSpeak", "actueel": true}
```

- **Cache.** Het antwoord blijft 15 minuten in de CDN van Netlify (`Netlify-CDN-Cache-Control:
  durable, s-maxage=900`), gedeeld over alle locaties. De clouddiensten worden dus hoogstens één
  keer per kwartier bevraagd, hoeveel bezoekers er ook zijn. Een foutantwoord (503) wordt niet bewaard.
- **Bronnen.** ThingSpeak is openbaar en werkt altijd. Adafruit IO en Ubidots doen alleen mee als
  hun sleutel als omgevingsvariabele in Netlify staat (Site configuration → Environment variables):
  `ADAFRUIT_AIO_KEY` (en eventueel `ADAFRUIT_USERNAME`) en `UBIDOTS_TOKEN`. Er staan geen sleutels in de code.
  Sinds 2 december 2026 staan beide sleutels erin: als *secret*, alleen voor functies, in de context
  *Production* (Netlify laat geheime waarden niet toe in de context *Local development*). Na het
  wijzigen van een variabele is een nieuwe deploy nodig. Verander je de sleutel in `secrets.yaml`,
  pas hem dan ook hier aan.
- **`actueel`** is `false` als de nieuwste meting ouder is dan 45 minuten.
- **Oude metingen op de pagina.** De getoonde tijd is het tijdstempel van het datapunt in de cloudfeed.
  De pagina rekent zelf de leeftijd uit (elke minuut opnieuw, ook als de functie niet bereikbaar is):

  | Leeftijd van de meting | Op de pagina |
  |---|---|
  | ≤ 45 min | Temperatuur in het wit + "(laatste update: 2 dec 2026 14:20)" |
  | 45 min – 2 uur | Dezelfde temperatuur, grijs |
  | > 2 uur | "Geen recente meting", met "(laatste meting: 6,7 °C op …)" klein eronder |
  | Nooit een meting ontvangen | "Geen meting beschikbaar" |

**Opnieuw publiceren.** De site is niet aan GitHub gekoppeld; een wijziging gaat pas online na een
nieuwe deploy (Netlify-dashboard, Netlify CLI of de Netlify-koppeling van Claude). Deploy alleen
`netlify.toml`, `netlify/` en `website/`, niet de hele repository: `esphome/secrets.yaml` hoort
niet op een server. Dashboard: <https://app.netlify.com/projects/ijsberen-boom>.

Insluiten op een andere site (de grootte mag vrij gekozen worden):

```html
<iframe src="https://ijsberen-boom.netlify.app/iframe.html" title="Watertemperatuur"
        style="border:0;width:200px;height:200px" loading="lazy"></iframe>
```

Een grafiek van de voorbije week als iframe:

```html
<iframe width="450" height="260" style="border:1px solid #ccc"
  src="https://thingspeak.mathworks.com/channels/3588555/charts/1?days=7&type=line&title=Watertemperatuur&yaxis=%C2%B0C"></iframe>
```

#### Mini-widget voor de clubsite

`temperatuur.html` op de branch `gh-pages` is één losse pagina van 240 × 64 px in de kleuren van de banier
van ijsberen-boom.be. Ze toont de temperatuur, het tijdstip van de meting en een groene stip als de meting
actueel is. Een klik opent het ThingSpeak-kanaal.

De widget staat op GitHub Pages: <https://sponnet.github.io/ijsberen-module/temperatuur.html>.
Voeg op de clubsite in:

```html
<iframe src="https://sponnet.github.io/ijsberen-module/temperatuur.html" width="240" height="64"
        title="Watertemperatuur" style="border:0;overflow:hidden" loading="lazy"></iframe>
```

GitHub Pages publiceert de branch `gh-pages`. Die bevat **alleen** `temperatuur.html` en `.nojekyll`, zodat
de rest van de repository geen website wordt. De bron staat alleen op die branch. Aanpassen:

```bash
git worktree add ../ijsberen-gh-pages gh-pages
```

Bewerk `../ijsberen-gh-pages/temperatuur.html`, dan:

```bash
cd ../ijsberen-gh-pages && git commit -am "Widget bijwerken" && git push
```

Na ± 1 minuut staat de nieuwe versie online.

- Ander kanaal: `temperatuur.html?kanaal=1234567`.
- Leest `fields/1/last.json`: de laatste meting **mét** temperatuur. Testpunten met alleen het
  Wi-Fi-signaal (§9.4.1) worden dus overgeslagen.
- Het lettertype Oswald komt van fonts.bunny.net (privacyvriendelijk alternatief voor Google Fonts, geen cookies).

| Situatie | In de widget |
|---|---|
| Meting jonger dan 45 min | `7,4 °C` · groene stip · "om 20:38" |
| Ouder, vandaag | gedimde temperatuur · "laatst om 17:42" |
| Ouder, andere dag | gedimde temperatuur · "laatst ma 23/11" |
| Nog geen temperatuur | `–` · "nog geen meting" |
| ThingSpeak onbereikbaar | `–` · "even niet beschikbaar" |

### 10.5 Data exporteren

- **ThingSpeak:** **Data Import/Export → Export recent data**, of
  `https://api.thingspeak.com/channels/3588555/feeds.csv?days=365`.
- **Adafruit IO:** feed openen → **Download All Data** (max. 30 dagen).
- **Ubidots:** variabele openen → **Export to CSV**.

## 11. Stappenplan

1. ~~Firmware flashen en werkbanktest~~ (gedaan, §9.3, §9.4.3).
2. ~~ThingSpeak-kanaal en website koppelen~~ (gedaan, kanaal 3588555).
3. ~~Montageplaat printen, stepdown en zekering~~ (gedaan, §5–6).
4. ~~Op de regelaar: temperatuuringang opzoeken en Modbus instellen~~ (gedaan: AI4, 19200 8N2, §8).
5. ~~Installeren en testen ter plaatse~~ (gedaan, 2 december 2026, §9.4.4).
6. Adafruit IO- en Ubidots-dashboards opzetten (§10.2–10.3).
7. Een week opvolgen: elke 15 minuten een punt? Wi-Fi-signaal (field 2) beter dan −75 dBm?

## 12. Open punten

- **Modbus-storingen:** de log toont af en toe een antwoord dat niet klopt (`parse failed`, CRC-fout).
  Een gemiste meting is geen probleem (de module leest elke 30 s), maar neemt het toe, kijk dan de
  afsluitweerstand, de bias-schakelaars en de massa (klem 18) na (§9.4.6).
- **H28 bij storing:** bij problemen met een lange kabel is een geïsoleerde module (bv. Waveshare
  TTL to RS485 (C)) de volgende stap.
- **Ubidots:** STEM-limieten en API-host verschillen per account.

## 13. Future Work

<!-- Open issues voor later: één punt per regel. -->

1. **Toegang van buitenaf voor geselecteerde gebruikers.** De startpagina van mod-dulcopool is nu
   alleen bereikbaar op het Wi-Fi van het zwembad. Doel: een beperkte groep mensen kan ze ook van
   thuis bekijken en de pompen schakelen. Idee: de module maakt zelf een uitgaande verbinding
   (bv. via UDP) met een server waar ze naar connecteert, zodat er geen poort open moet in de
   router; die server toont de pagina na aanmelding per gebruiker.
2. **Google Agenda koppelen aan de verhuur van het zwembad.** Wanneer het zwembad verhuurd is,
   mogen de pompen niet in het hoge regime: de verhuurperiodes uit de agenda zetten het relais
   *hoog debiet* uit en blokkeren de schakelaar zolang de verhuur loopt.

---

## Bijlage A. Bronnen

- [ProMinent DULCOPOOL Pro – productpagina](https://www.prominent.com/en/Products/Products/Measuring-Control-and-Sensor-Technology/Controllers/p-dulcopool-pro.html)
- [DULCOPOOL Pro – officiële handleiding (PDF, Engels)](https://www.prominent.it/resources/OperatingInstructions/English/30667/990354-BA-DM-238-05-23-EN-DULCOPOOL-PRO-EN.pdf): klemmen p. 22–26, communicatie p. 66–78, registers p. 79–85
- [DULCOPOOL Pro – handleiding (ManualsLib)](https://www.manualslib.de/manual/1525941/Prominent-Dulcopool-Pro.html)
- [ESPHome – Modbus Controller (sensor)](https://esphome.io/components/sensor/modbus_controller/)
- [ESPHome – HTTP Request](https://esphome.io/components/http_request/)
- [ThingSpeak – Write Data](https://www.mathworks.com/help/thingspeak/writedata.html) en [licentie-FAQ](https://thingspeak.mathworks.com/pages/license_faq)
- [Adafruit IO – HTTP API](https://io.adafruit.com/api/docs/)
- [Ubidots – HTTP API](https://docs.ubidots.com/v1.6/reference/http)
