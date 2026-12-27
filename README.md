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

## Sensor koppelen

Voeg in de app een apparaat toe. Je krijgt één keer een sleutel te zien.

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
- LoRaWAN gaat via een webhook van The Things Stack naar `/api/v1/ttn`; het token maak je bij Instellingen. Een klep aansturen via LoRaWAN zit er nog niet in.

### Zelfgebouwd bordje met simkaart

Kies bij het toevoegen simkaart, wifi of LoRaWAN. Bij simkaart en wifi maakt de app een Arduino-programma met de sleutel, het adres en de APN er al in (`shared/bord.js`). Het is geschreven voor de LilyGO T-SIM7080G (LTE-M) en bij prullenbakken voor de afstandssensor A02YYUW: VCC op DC5, GND op GND, TX op IO18.

- Nodig: Arduino-kern `esp32` 4.0 of nieuwer en de bibliotheek XPowersLib.
- Het bordje meet, verstuurt via HTTPS en slaapt daarna. Lukt versturen niet, dan probeert het het na een uur opnieuw.
- Voor andere typen vul je `leesSensor()` zelf in. Een waterklep bedienen zit niet in het programma.
- Het programma compileert en linkt met kern 4.0.0, maar is nog niet op een echt bordje getest.

## Projecten en gemeentes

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
