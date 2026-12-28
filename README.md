# BOR-IoT

Sensorplatform voor de buitenruimte: prullenbakken met vulgraadsensor, bodemvocht en irrigatie bij bomen, temperatuur, luchtkwaliteit, waterpeil en energie.

## Starten

Nodig: Node.js 22.13 of nieuwer. Er zijn geen andere pakketten om te installeren.

```
npm run demo      # echte openbare metingen in Utrecht, Rotterdam en Groningen, http://localhost:3000
npm run demo:sim  # gesimuleerde stad met prullenbakken en bomen
npm start         # leeg, maak zelf een account
npm test
npm run preview:map # vectorkaart van heel Nederland voor het voorbeeld (downloadt ongeveer 1,4 GB)
npm run preview   # de app zonder server: begint leeg, bewaart in de browser
```

## Op Firebase zetten

De app draait zonder eigen server op het Firebase-project `bor-iot`: inloggen via Authentication, gegevens in Firestore, de app zelf op Hosting.

1. Zet in de Firebase-console *Authentication > E-mail/wachtwoord* aan en maak bij *Firestore Database* een database (productiemodus, locatie in Europa).
2. Log in met `npx firebase-tools login` en draai `npm run firebase`. Dat zet de app en `firestore.rules` online op https://bor-iot.web.app.

- `public/cloud.js` vervangt de server: het biedt `app.js` dezelfde aanroepen. Meldingen worden in de browser uitgerekend uit de metingen (`shared/toets.js`).
- De sensor stuurt rechtstreeks naar Firestore. Zijn code is het bewijs; de regels laten per code hooguit één meting per 20 seconden toe.
- Niet op Firebase: webhooks, LoRaWAN, openbare sensoren en bomen met een waterklep. Die werken alleen op de eigen server.
- Grenzen van het abonnement controleert alleen de app. Een ander abonnement stel je in de console in, bij `orgs/{id}`, veld `plan`.
- Testen: `npm run test:firebase` (Java 25 nodig). `public/vendor/firebase.js` is firebase 13.5.1, gebundeld met esbuild.

## Problemen, rondes, stickers en rapport

- `shared/extra.js` bevat de afhandeling voor alle drie de versies. `public/werk.js` heeft de schermen voor buiten (problemen, planning, uitgezette rondes, scannen), `public/beheer.js` die voor de beheerder (sensorbeheer, stickers, huisstijl, push, maandrapport).
- **Voorspelling:** `weekritme` in `shared/toets.js` leert per bak hoe snel hij per weekdag en dagdeel vult. Met minder dan twee weken metingen geldt de trend van de laatste vier dagen.
- **QR-sticker:** opent `/?b=code`. Een bewoner meldt zonder account wat er is; dat kan één keer per minuut per bak en we bewaren niet wie het was. Een ingelogde medewerker komt meteen bij de bak uit.
- **Foto's** staan verkleind in Firestore (hooguit 480 kB), zodat Firebase Storage niet nodig is.
- **Zonder internet** bewaart de telefoon Geleegd, Oppakken en gemelde problemen, en verstuurt ze zodra er verbinding is. Een leging houdt de tijd waarop je tikte.
- **Op afstand instellen:** het meetritme werkt met elke sensor. Aantal metingen, wachttijd bij een mislukte verzending en signaalsterkte vragen het nieuwste programma op de sensor.

### Pushberichten

Hiervoor is het Blaze-abonnement van Firebase nodig, want dan draait er code op de server (`functions/`). Daarna: `npm run firebase:push`. De server maakt zelf binnen een kwartier zijn sleutels aan; daarna kan iedereen bij Instellingen meldingen aanzetten. `npm run firebase` blijft werken zonder Blaze.

## Vulgraadsensor koppelen

De app hoort bij één sensor: de vulgraadsensor uit het 3D-ontwerp. Onderdelen: LilyGO T-SIM7080G-S3 (H606), M5Stack ToF Unit U010 (VL53L0X), Molicel M35A en een simkaart van 1NCE.

1. Kies bij *Sensor koppelen*, tabblad *Instellen*, hoe de sensor moet werken en zet het programma op de sensor (`shared/bord.js`).
2. De sensor maakt zelf een sensorcode van 16 tekens en toont die in de seriële monitor.
3. Vul de code in de app in, geef de bak een naam en prik de plek. De sensor probeert het na het aanzetten tien minuten lang elke 20 seconden.
4. Kies bij een lege bak *De bak is nu leeg*.

- Nodig in Arduino: kern `esp32` 4.0 of nieuwer, XPowersLib en VL53L0X van Pololu.
- De maker vermeldt niet op welke pinnen het klikstekkertje zit. Het programma zoekt de sensor daarom zelf op.
- Het programma compileert en linkt met kern 4.0.0, maar is nog niet op een echt bord getest.
- Ritme, vaker meten bij een volle bak, nachtpauze en afstanden kun je later per sensor in de app wijzigen. De server stuurt na elke meting `sleep_min` terug: zo lang slaapt de sensor.
- APN, pincode, netwerk, metingen per keer en slaaptest staan vast in het programma. De pincode wordt niet bewaard.

## Andere apparaten via de API

`POST /api/devices` zonder `code` geeft één keer een sleutel terug.

```
curl -X POST https://jouw-domein/api/v1/measurements \
  -H "X-Device-Key: pp_…" -H "Content-Type: application/json" \
  -d '{"fill": 72, "battery": 88}'
```

| Type | Meetwaarden |
|---|---|
| Prullenbak | `fill` (%) of `distance_cm` / `distance_mm`, `temperature`, `battery` |
| Boom | `soil` (%), `temperature`, `battery` |
| Temperatuurpunt | `temperature` (°C), `humidity`, `battery` |
| Luchtkwaliteit | `pm25`, `co2`, `noise`, `battery` |
| Waterpeil | `level` (cm), `temperature`, `battery` |
| Energiemeter | `power` (kW) |

- `ts` (ms of ISO-tijd) mag mee voor nagezonden metingen, tot 30 dagen terug.
- Een veld `distance` zonder eenheid wordt gelezen als millimeters.
- Bomen met waterklep krijgen in het antwoord `commands: [{"id": 7, "type": "water", "liters": 40}]`. Een opdracht wordt één keer uitgegeven. Meld hem af met `{"done": [7]}`.
- LoRaWAN gaat via een webhook van The Things Stack naar `/api/v1/ttn`; het token maak je met `POST /api/org/token`, en `dev_eui` geef je mee bij `POST /api/devices`. Een klep aansturen via LoRaWAN zit er nog niet in.

## Projecten en gemeentes

Navigeren gebeurt in de app zelf (`shared/weg.js`, `public/navi.js`): de route komt uit het Nationaal Wegenbestand van Rijkswaterstaat via PDOK en wordt op het toestel berekend, zodat er geen locatie naar een routedienst gaat. Afslagverboden en afsluitingen staan niet in die bron. Rondes (`public/ronde.js`) gebruiken dezelfde wegen: eerst een volgorde op afstand, daarna op reistijd, beginnend bij je eigen plek en zonder terugrit. Straten zoeken (`public/zoek.js`) gaat via de PDOK Locatieserver: die krijgt de zoektekst en het midden van de kaart, afgerond op ongeveer 100 meter.

Voor demonstraties op Firebase kunnen de accounts in `DEMO` (`public/cloud.js`, een SHA-256 van het e-mailadres) een demosensor maken. Die heeft een eigen sensorcode en stuurt hetzelfde bericht als een echte sensor; je kiest zelf de vulgraad. Hij kan ook een jonge boom nadoen: dan is `mm` het bodemvocht in tienden van procenten. Een echte bodemvochtsensor koppelen kan op Firebase nog niet.

Een organisatie verdeelt haar sensoren over projecten: een gemeente, project, wijk, park of bedrijventerrein. Elk project heeft een eigen kaart, dashboard en meldingen. Bij een gemeente kies je de naam uit de lijst (`public/gemeenten.json`, bron PDOK) en staat de kaart meteen goed. Meldingsregels, team en abonnement gelden voor de hele organisatie. Een bestaande database krijgt bij de eerste start één project met alle apparaten.

## Openbare sensoren

Een beheerder zet ze per project aan. Elke 5 minuten haalt de server echte metingen op rond het middelpunt van het project:

| Bron | Metingen | Historie bij de start |
|---|---|---|
| Sensor.Community | temperatuur, vocht, fijnstof, geluid | 7 dagen, tot en met gisteren |
| Luchtmeetnet | fijnstof per uur | 7 dagen |
| Rijkswaterstaat | waterstand in cm NAP | 7 dagen |

Straatnamen komen van PDOK. Temperaturen die meer dan 5 graden van de mediaan afwijken en sensoren binnenshuis doen niet mee. Voor openbare waterstanden gelden geen meldingsgrenzen, omdat NAP-standen per plek verschillen. De lijst met vaste meetpunten ververs je met `npm run stations`. Controleer de licenties van de bronnen voor commercieel gebruik.

De server moet daarvoor bij `data.sensor.community`, `archive.sensor.community`, `api.luchtmeetnet.nl`, `ddapi20-waterwebservices.rijkswaterstaat.nl` en `api.pdok.nl` kunnen.

## In productie

Zet er een proxy met HTTPS voor (bijvoorbeeld Caddy) en draai één serverproces.

| Variabele | Betekenis |
|---|---|
| `PORT`, `DB_PATH` | poort (3000) en databasebestand (`data/bor-iot.db`) |
| `COOKIE_SECURE=1` | inlogcookie alleen via HTTPS, altijd aanzetten in productie |
| `TRUST_PROXY=1` | bezoekersadres uit `X-Forwarded-For`, alleen achter je eigen proxy |
| `OPEN_REGISTRATION=0` | niemand kan zelf een account maken |
| `RETENTION_DAYS` | bewaartermijn van metingen (400) |
| `TILE_URL` | andere kaartachtergrond; standaard PDOK, alleen Nederland |

Abonnement van een klant aanpassen: `npm run plan -- klant@bedrijf.nl team`. Limieten staan in `shared/types.js`.

## Bronnen

Kaart: PDOK, Kadaster (CC BY 4.0). Leaflet (BSD-2) en Public Sans (OFL) zijn meegeleverd in `public/`.

Op Firebase bewaart `sw.js` (gemaakt door `scripts/firebase.js` uit `scripts/sw.js`) de app en de bekeken kaart op het toestel. Zonder internet zie je de laatst bewaarde stand; wijzigen kan dan niet. `public/start/` zijn de startschermen voor iPhones.
