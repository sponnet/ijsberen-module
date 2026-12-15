# mod-pompen

ESP32 in de kast van de pompinstallatie. Schakelt de pompen tussen laag en hoog debiet, meet het
debiet en leest de status van de pompen.

## 1. Overzicht

### Wat doet het

- **Schakelt het relais *Pompen hoog debiet*.** Relais aan = **Hoog**, relais af = **Laag**.
  Na een herstart of stroomuitval staat het relais altijd af (Laag).
- **Meet het debiet** (m³/h) met een analoge debietmeter.
- **Leest vijf contacten:** pomp 1 draait, pomp 2 draait, storing pomp 1, storing pomp 2 en
  waterniveau.
- **Stuurt alles naar [mod-dulcopool](../mod-dulcopool/README.md)**, waar het personeel het ziet en
  schakelt, en voert de opdracht *Laag / Hoog* van daar uit.

### Hoe gebruik ik het

| Waar | Wat |
|---|---|
| Startpagina van mod-dulcopool | Gewone manier: blok *Pompen* met de knoppen *Laag / Hoog* (zie [README](../../README.md)) |
| <http://mod-pompen.local> (nu 192.168.1.107) | Eigen pagina *Debiet pompen*: grote knop *Hoog / Laag* en een overzicht van debiet, pompen, storingen en waterniveau. Zelfde login (`admin`, `web_password`) |
| <http://mod-pompen.local/#logs> | Live logs |
| Home Assistant | Switch *Pompen hoog debiet*, sensoren *Debiet* en *Debiet spanning*, binaire sensoren *Pomp 1/2*, *Storing 1/2*, *Waterniveau* |

Schakelen kan op elke plek; de laatste opdracht geldt. De pagina's tonen altijd de echte stand van
het relais.

## 2. Software

### Wat staat er op de module

[ESPHome](https://esphome.io) 2026.11, bord `esp32dev`, framework ESP-IDF.

| Bestand | Inhoud |
|---|---|
| [mod-pompen.yaml](mod-pompen.yaml) | De configuratie; pinnen en ijking staan bovenaan als `substitutions` |
| [pompen-ui/](pompen-ui/pompen.js) | Eigen webpagina (JS + CSS), mee in de firmware gebakken; laadt niets van internet |

| Onderdeel | Instelling |
|---|---|
| Relais | GPIO2, `restore_mode: ALWAYS_OFF`. Schakelt het omgekeerd (relais met *low level trigger*), zet dan `relais_inverted: "true"` |
| Ingangen | Interne pull-up, contact dicht = aan (`ingangen_inverted: "true"`), 100 ms ontdendering |
| Debiet | ADC op GPIO32 (12 dB, 16 samples, elke 2 s, gemiddelde over 5 metingen), lineair omgerekend: **0 V = 0 m³/h, 1,90 V = 165 m³/h** (`debiet_v_min`, `debiet_v_max`, `debiet_max`). *Debiet spanning* toont de ruwe spanning |
| Link met mod-dulcopool | `packet_transport` over UDP-broadcast (poort 18511), versleuteld met `pompen_link_key`, *rolling code*; zendt bij elke wijziging en minstens elke 15 s |
| Opdracht van mod-dulcopool | Elke druk krijgt een nieuw volgnummer. mod-pompen voert alleen een **nieuwe** opdracht uit; een opdracht van vóór de eigen herstart wordt genegeerd, zodat het relais na stroomuitval af blijft |
| Webserver | Versie 3 zonder standaardinterface, digest-login, geen upload via de pagina |
| Updates | OTA via Wi-Fi, versleuteld |

**Debiet opnieuw ijken:** lees *Debiet spanning* af bij een bekend debiet en vul die spanning en dat
debiet in bij `debiet_v_max` en `debiet_max`. Daarna opnieuw flashen.

### Externe afhankelijkheden

| Wat | Waarvoor |
|---|---|
| Wi-Fi (2,4 GHz) | **Zelfde netwerk als mod-dulcopool**: een broadcast gaat niet naar een ander netwerk |
| mod-dulcopool | Toont de waarden en stuurt de opdrachten; zonder mod-dulcopool werkt de eigen pagina gewoon verder |
| `esphome/secrets.yaml` | Gedeeld met mod-dulcopool: Wi-Fi, `fallback_ap_password`, `web_password`, `api_encryption_key`, `pompen_link_key` |

### Flashen

In de map `esphome/`, vanaf een toestel op hetzelfde Wi-Fi:

```bash
esphome run mod-pompen/mod-pompen.yaml --device mod-pompen.local
```

Via USB: `--device /dev/cu.usbserial-XXXX`. Lukt dat niet, koppel dan even de groene draad (GPIO2)
los: het is een strapping-pin. In de ESPHome Device Builder: kopieer eerst `pompen-ui/` naar
`/config/esphome/pompen-ui/`.

## 3. Hardware

| Onderdeel | Wat |
|---|---|
| Microcontroller | ESP32 DevKit V1 (DOIT, 30 pinnen), ESP32-WROOM-32D |
| Relais | 1-kanaals relaismodule, 5 V-spoel, aangestuurd met 3,3 V (high level trigger) |
| Debietmeter | Analoog signaal naar GPIO32, max. 3,3 V op de pin. Een 4–20 mA- of 0–10 V-uitgang heeft eerst een shunt of spanningsdeler nodig |
| Statuscontacten | 5 potentiaalvrije contacten van de pompinstallatie, zonder externe spanning |
| Voeding | 5 V via USB of VIN |

![Aansluitschema mod-pompen](../../docs/aansluitschema_pompen_esp32.svg)

| GPIO | Draad | Functie |
|---|---|---|
| 2 (D2) | groen | IN van het relais *hoog debiet*; ook de blauwe LED op het bord (LED aan = Hoog) |
| 32 (D32) | blauw | Debietmeter, analoog |
| 21 (D21) | oranje | Pomp 1 draait |
| 19 (D19) | geel | Pomp 2 draait |
| 5 (D5) | paars | Storing pomp 1 |
| 15 (D15) | grijs | Storing pomp 2 |
| 4 (D4) | blauw, gemarkeerd | Waterniveau |
| GND | zwart | Massa van contacten, debietmeter en relais |
| VIN | rood | 5 V naar VCC van het relais |

**Let op:**

- Debietmeter en waterniveau zijn **allebei blauw**; de draad van het waterniveau is gemarkeerd.
- GPIO2, GPIO5 en GPIO15 zijn strapping-pinnen. Een gesloten contact bij het opstarten stoort niet;
  alleen flashen via USB kan haperen (zie *Flashen*).
- Laat de 230 V-kant van het relais aansluiten door een elektricien. Het relais moet de stroom
  aankunnen, of stuurt een contactor aan.
