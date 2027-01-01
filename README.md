# MijnBOR

Plaats en bewaak alles wat er in de buitenruimte staat: prullenbakken, bomen, speeltoestellen, banken, lichtmasten, bruggen en meer. Elke asset heeft een QR-sticker, een taak en een termijn. Bij prullenbakken schat de app zelf wanneer ze vol zijn.

## Hoe het werkt

1. *Asset plaatsen*: kies de soort, geef een naam en prik de plek op de kaart. De sticker is meteen klaar om af te drukken.
2. Een medewerker scant de sticker in de app en tikt aan dat het werk gedaan is. Bij een prullenbak vraagt de app hoe vol hij was.
3. Een bewoner scant dezelfde sticker met de camera van zijn telefoon en meldt anoniem dat er iets mis is, zonder account.
4. Rondes staan op een weekbord per medewerker (`public/rittenbord.js`). Rondes, planning, navigatie, meldingen en maandrapport rekenen daarmee.

### Soorten, taken en termijnen

- De soorten staan in `shared/types.js`, in groepen (`GROEPEN`). Een nieuwe soort is één regel daar en een pictogram in `public/ui.js`.
- Elke soort heeft een standaardtaak (`TAKEN`) en termijn, bijvoorbeeld een speeltoestel elke 30 dagen controleren. Per asset is dat aan te passen, ook naar *Alleen bijhouden*. De standaardtermijnen zijn een begin, geen wettelijke norm.
- `shared/beurt.js` rekent uit wanneer de volgende beurt is: de laatste keer plus de termijn, of het plaatsen plus de termijn. De laatste keer staat ook bij de asset zelf (`config.laatst`), want legingen en ander werk van meer dan 180 dagen terug haalt de app niet op.
- Per asset leg je ook nummer, merk of soort, jaar, staat en een notitie vast. *Alle assets* geeft de hele lijst als CSV.

### Prullenbakken

De schatting (`shared/schatting.js`):

- Vanaf drie legingen, of vanaf de eerste als er een vultijd is ingevuld. Daarvoor toont de app geen getal.
- De snelheid geldt per weekdag en telt recente legingen zwaarder. Hij kijkt 180 dagen terug.
- *Niet geleegd* bij het scannen, of *Vulgraad invullen* bij de bak, zet de stand zonder te legen. De bak loopt vanaf daar verder vol. Zonder voorspelling blijft die stand een dag staan; (bijna) vol blijft staan tot de volgende leging.
- Een melding *Vol* zet de bak op vol tot de volgende leging. Die leging lost de melding ook op.
- Opnieuw tikken binnen een uur verbetert de vorige keer.
- Alles wat geschat is, staat ook als schatting op het scherm.

Opgeloste meldingen worden na twaalf maanden verwijderd.

## Starten

Nodig: Node.js 22.13 of nieuwer. Er zijn geen andere pakketten om te installeren.

```
npm run demo      # echte openbare metingen in Utrecht, Rotterdam en Groningen, http://localhost:3000/inloggen
npm run demo:sim  # gesimuleerde stad met prullenbakken en bomen
OPEN_REGISTRATION=1 npm start   # leeg, maak zelf een account
npm test
npm run preview:map # vectorkaart van heel Nederland voor het voorbeeld (downloadt ongeveer 1,4 GB)
npm run preview   # de app zonder server: begint leeg, bewaart in de browser
```

## Op Firebase zetten

De app draait zonder eigen server op het Firebase-project `bor-iot`: inloggen via Authentication, gegevens in Firestore, de app zelf op Hosting.

1. Zet in de Firebase-console *Authentication > E-mail/wachtwoord* aan en maak bij *Firestore Database* een database (productiemodus, locatie in Europa).
2. Log in met `npx firebase-tools login` en draai `npm run firebase`. Dat zet de app en `firestore.rules` online op https://mijn-bor.web.app en op het oude https://bor-iot.web.app, en de meldsite op een eigen adres (zie hieronder). Inloggen gaat op https://mijn-bor.web.app. Dat adres mag bij dit project horen of bij een eigen project `mijn-bor`; `scripts/online.js` zoekt dat zelf uit en de gegevens blijven in `bor-iot`.

- `public/cloud.js` vervangt de server: het biedt `app.js` dezelfde aanroepen. De browser berekent de stand en de meldingen uit de legingen.
- Opruimen van oude meldingen gebeurt als een beheerder de app opent, hooguit één keer per dag.
- Niet op Firebase: webhooks, LoRaWAN, openbare sensoren en bomen met een waterklep. Die werken alleen op de eigen server.
- Grenzen van het abonnement controleert alleen de app. Een ander abonnement stel je in de console in, bij `orgs/{id}`, veld `plan`.
- Testen: `npm run test:firebase` (Java 25 nodig). `public/vendor/firebase.js` is firebase 13.5.1, gebundeld met esbuild. `public/vendor/three.js` is three.js r180, met alleen de onderdelen die `public/cabine.js` en `public/modellen.js` gebruiken (`export { … } from 'three'`, esbuild `--bundle --minify --format=esm`).

## Problemen, rondes, stickers en rapport

- `shared/extra.js` bevat de afhandeling voor alle drie de versies. `public/werk.js` heeft de schermen voor buiten (problemen, planning, uitgezette rondes, scannen), `public/beheer.js` die voor de beheerder (stickers, huisstijl, push, maandrapport).
- **QR-sticker:** opent `/?b=code`. Wie hem met de gewone camera scant, gaat eerst akkoord en meldt dan anoniem wat er is met alleen die asset, ook als hij is ingelogd; dat kan één keer per minuut per asset en we bewaren niet wie het was. Een medewerker scant in de app zelf: die ziet de stand en open problemen, meldt het werk klaar en kan door naar route, gegevens, aanpassen en sticker.
- **NFC-tags:** `public/nfc.js` zet dezelfde link als in de QR-code op een tag. In Chrome op Android schrijft, controleert en vergrendelt de app hem zelf (Web NFC) en leest *Scan* ook tags. Op een iPhone kan een webapp dat niet; daar kopieer je de link naar NFC Tools. `nfc` in `borden` onthoudt dat er een tag is; na *Maak nieuwe QR-code* moet de tag opnieuw.
- **3D-plaatje:** *Sticker > 3D-plaatje* maakt per asset één printbestand: 5 bij 6,5 cm, wit met daarop 0,6 mm zwart (rand met tekst en NFC-logo, en de QR-code met foutcorrectie M), een dichte holte voor een NFC-tag en vier verzonken gaten voor M3. De kleur hangt af van de hoogte: pauze voor de tag bij de laag op 2,4 mm, zwart vanaf 3,2 mm. Voor Bambu Lab-printers is dat een project met twee kleuren en een automatische pauze voor de tag (`public/bambu.js`, met alleen de namen van de profielen; getest in Bambu Studio 2.5), voor andere printers een STL. Meer assets passen samen op één printplaat (6 op de A1 mini, 12 op de A1, P1S, P2S en X1 Carbon, 24 op de H2S; als STL 6, 12 of 20), elk met de eigen QR-code. `public/plaat3d.js` rekent het model uit, `public/vendor/earcut.js` (3.3.0, ISC) verdeelt de vlakken in driehoeken.
- **Eigen adres voor de stickers:** `scripts/online.js` maakt in het Firebase-project een tweede gratis site aan (`scan-en-meld`, of met een toevoeging als die naam bezet is) en zet daar alleen `web-meld/` op: `public/meld.js` met de meldpagina, zonder inlogscherm, kaart of Firebase-login. De QR-codes wijzen daarheen. Oude stickers met het adres van de app gaan er vanzelf naartoe. De naam van een site die er al is blijft altijd dezelfde, want hij staat op de stickers; verwijder hem dus niet.
- **Gebruikers en rollen:** een beheerder voegt collega's toe, zet accounts uit en bepaalt per rol wat mag (`shared/rechten.js`): 12 rechten om te zien en 15 om te doen. Zonder `vrij` rijdt iemand alleen rondes die zijn toegewezen. *Bekijk als* laat de beheerder de app zien zoals die rol hem ziet. `zicht()` haalt uit de toestand wat iemand niet mag zien; de eigen server stuurt dat dus niet mee. Op Firebase gebeurt dat in de app: de database weigert wijzigingen zonder recht, maar laat leden van dezelfde organisatie de gegevens wel lezen. Met de app van een beheerder worden de rechten bij de gebruikers bijgewerkt als er nieuwe bij komen. De eigen server en `firestore.rules` controleren dezelfde rechten.
- **Abonnement:** pakketten, eigen limieten, onderdelen, looptijd en aanvragen staan in `shared/abonnement.js`. Na de einddatum kan een bedrijf alleen nog kijken. Betalen gaat buiten de app om.
- **Prijzen:** het hoofdaccount stelt bij *Prijzen* de formule in (`shared/prijs.js`): een vast bedrag, een prijs per asset die in stappen daalt, extra gebruikers, een minimum en korting per jaar. Daaruit volgen de pakketprijzen, en bij een bedrijf met eigen aantallen rekent het formulier mee. De bedragen in `TARIEF` zijn een begin, geen marktprijs. Klanten zien het tarief niet, alleen hun eigen prijs.
- **Demo en calculator:** op het inlogscherm staan *Bekijk de demo* en *Wat kost het?*. De demo (`/demo`, `public/demo.js`) is de echte app met verzonnen gegevens in het geheugen: niets wordt bewaard of verstuurd, en er is geen verbinding met klantgegevens. De plekken komen uit de BGT (`scripts/demo-plekken.mjs`). De calculator rekent met `openbaar/prijzen`, een kopie van het tarief zonder je eigen kosten. De demo is een rondleiding (`public/uitleg.js`): elke stap laat een echt scherm zien met uitleg, zelf bedienen kan niet, en aan het eind gaat hij terug naar het inlogscherm.
- **Eerste keer inloggen**: wie een tijdelijk wachtwoord krijgt, kiest eerst een eigen wachtwoord. Daarna volgt de rondleiding uit de demo (`demo?welkom=beheer` of `werk`) en dan pas de eigen app. Het veld `nieuw` bij de gebruiker houdt bij waar iemand is. Terugkijken kan bij Instellingen.
- **Aanvragen**: op het inlogscherm, in de calculator en na de rondleiding kan iemand een offerte of demo aanvragen of een vraag stellen. Alleen het hoofdaccount ziet die onder Meer > Aanvragen, met zoeken, mailen, bellen, een notitie, ‘Maak offerte’ en ‘Maak bedrijf aan’. Na een jaar gaan de gegevens weg.
- **Offertes**: één klik op ‘Maak offerte’ bij een aanvraag, of zelf een nieuwe onder Meer > Aanvragen > Offertes. Prijzen komen uit het eigen tarief en worden vastgelegd. De klant opent de offerte via een link die niet te raden is (`/?o=…`), kan hem als pdf downloaden en geeft daar akkoord. Daarna maakt ‘Zet bedrijf klaar’ het bedrijf met de juiste limieten en prijs. Eigen bedrijfsgegevens en afspraken stel je één keer in. Zie `shared/offerte.js`, `public/offertes.js` en `public/offertebrief.js`.
- **Tickets** (`shared/tickets.js`, `public/tickets.js`): elke gebruiker kan onder Meer > Tickets een probleem of vraag over de app sturen. Het hoofdaccount ziet alles, antwoordt, belt of mailt en zet het op opgelost. Een klant ziet alleen de eigen tickets. Opgeloste tickets gaan na een jaar weg.
- **Demo geven**: het hoofdaccount opent `/demo` zonder rondleiding. Alles werkt met verzonnen gegevens die alleen in het geheugen staan. Met de knop Demo rijd je een ronde langs volle bakken (een nagedane auto volgt de echte route, met pauze en doorspoelen), laat je een bewoner iets melden, begin je opnieuw of stop je.
- **Hoofdaccount:** niemand kan zelf een account maken. Alleen het hoofdaccount (`HOOFD` in `shared/rechten.js`, een sha256 van het e-mailadres; ook in `firestore.rules`) maakt bedrijven aan. Bestaat het nog niet, maak het dan eerst aan in de Firebase-console bij *Authentication* (op de eigen server: open één keer `/inloggen#hoofdaccount`). Een ander adres? Pas `HOOFD` aan in `shared/rechten.js`, `firestore.rules` en `storage.rules` en `VORIG` in `scripts/hoofd.js`; `npm run firebase` zet het bestaande account om voordat de regels online gaan en waarschuwt als het domein nog van niemand is.
- **Inloggen los van melden:** met een eigen adres voor de stickers is het gewone adres het inlogscherm. Staat alles op één adres (eigen server), dan toont dat alleen dat je een sticker moet scannen en staat het inlogscherm op `/inloggen` en in de app op het beginscherm. Dat houdt bewoners uit de buurt; de echte beveiliging blijft het account en de Firestore-regels.
- **Blokkeren:** een beheerder zet bij de sticker van een asset de QR-code uit (`blok` in `borden`). Elke link heeft een eigen code van 75 bits willekeur (`nieuwBord`) die niets over de asset zegt; niemand kan de codes als lijst opvragen. Een sticker blijft te fotograferen: *Maak nieuwe QR-code* laat de oude link dan voorgoed stoppen. Bij blokkeren geldt: scannen werkt dan nergens meer en de Firestore-regels weigeren meldingen, tot hij weer aan staat.
- **Foto's** staan verkleind in Firestore (hooguit 480 kB), zodat Firebase Storage niet nodig is.
- **Zonder internet** bewaart de telefoon gedaan werk, Oppakken en gemelde problemen, en verstuurt ze zodra er verbinding is. Een leging houdt de tijd waarop je tikte.

### Inlogscherm en film

De stad op het inlogscherm is getekend door `scripts/tekening.py`; `node scripts/platen.cjs` maakt er kant-en-klare plaatjes van, zodat het toestel niets hoeft uit te rekenen. `public/film.js` laat daar een karretje doorheen rijden: achter het inlogscherm het eerste deel, één keer, en na het inloggen gaat dezelfde rit verder over het hele scherm. De app wordt pas opgebouwd als de film klaar is, en houdt het toestel het niet bij, dan wordt het beeld vanzelf iets minder fijn. Wie bewegende beelden heeft uitgezet, ziet alleen de stilstaande tekening.

### Kaart met veel assets

Assets die dicht bij elkaar staan, vormen samen een bolletje met het aantal. De rand laat zien hoeveel er in orde, nieuw of aan de beurt zijn, het rode getal hoeveel er aandacht vragen. Zoom in en het bolletje valt uit elkaar; tik erop en de kaart vliegt ernaartoe. Assets op precies dezelfde plek waaieren uit. De indeling staat in `shared/trossen.js`, het tekenen in `public/map.js`. Alleen wat in beeld is wordt getekend.

Bij Firebase bewaart het toestel de assets zelf en haalt het alleen op wat veranderd is (veld `gw`, de tijd van de server). Voor iets dat is verwijderd blijft een tijdje een briefje achter in `weg`, zodat andere toestellen het ook weghalen. Eens per week wordt alles opnieuw opgehaald. Uitloggen wist de bewaarde gegevens. Een ronde heeft hooguit 80 stops: de dichtstbijzijnde.

### Planning

De beurten komen uit de assets zelf (`shared/beurt.js`, `shared/schatting.js`). `shared/plan.js` verdeelt ze over de dagen en voegt toe wat in `klussen` staat: een beurt die is verplaatst of toegewezen (zonder titel), een losse klus (met titel), of per project wie welk soort werk of welke asset altijd doet (`vast`). Een verplaatste beurt vervalt zodra het werk is gedaan; daarna telt het vaste ritme weer. Plannen mag wie het recht `ronde` heeft, afvinken iedereen met `werk`.

### Pushberichten

Hiervoor is het Blaze-abonnement van Firebase nodig, want dan draait er code op de server (`functions/`). Daarna: `npm run firebase:push`. De server maakt zelf binnen een kwartier zijn sleutels aan; daarna kan iedereen bij Instellingen meldingen aanzetten. Elke ochtend om 7 uur volgt een bericht met de bakken die waarschijnlijk vol zijn en de assets die vandaag aan de beurt zijn. `npm run firebase` blijft werken zonder Blaze.

## Later een eigen sensor

De schermen voor de eigen vulgraadsensor zijn weggehaald. De basis is blijven staan: het programma voor de sensor (`shared/bord.js`), de Firestore-regels voor `sensoren` en de ontvangst op de eigen server. Hangt er nog een sensor aan een bak die in de laatste 26 uur heeft gemeten, dan gaat die meting voor de schatting, tot iemand daarna zelf iets aantikt. De oude schermen staan in commit `cf359ab`.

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

Een grasveld met een vlak uit de BGT krijgt geen route maar een maaischerm (`public/maaien.js`, `shared/maaien.js`): het toestel houdt bij welk deel gemaaid is, en vanaf 80% wordt dat vak als gemaaid genoteerd (`vak` bij een bezoek). Het veld is klaar als alle vakken gemaaid zijn. Op de kaart staat per vak wanneer dat was.

Navigeren gebeurt in de app zelf (`shared/weg.js`, `public/navi.js`): de route komt uit het Nationaal Wegenbestand van Rijkswaterstaat via PDOK en wordt op het toestel berekend, zodat er geen locatie naar een routedienst gaat. Afslagverboden en afsluitingen staan niet in die bron. Rondes (`public/ronde.js`) gebruiken dezelfde wegen: eerst een volgorde op afstand, daarna op reistijd, beginnend bij je eigen plek en zonder terugrit. Straten zoeken (`public/zoek.js`) gaat via de PDOK Locatieserver: die krijgt de zoektekst en het midden van de kaart, afgerond op ongeveer 100 meter.

Een organisatie verdeelt haar assets over projecten: een gemeente, project, wijk, park of bedrijventerrein. Elk project heeft een eigen kaart, dashboard en meldingen. Met het filterknopje op de kaart kies je per soort wat je ziet, of alleen wat aandacht nodig heeft (`public/filter.js`). Per project stel je in hoe ver de kaart is ingezoomd bij het openen.

Assets die al in de BGT staan (de open basiskaart van alle gemeentes) hoef je niet zelf te plaatsen: kies op de kaart het lagen-knopje, kies een soort en tik de puntjes aan (`public/bgt.js`, `shared/bgt.js`). Wat al in de app staat, wordt niet nog eens getoond. Grasvelden, hagen, plantvakken, water, bruggen en hekken houden hun vorm (`shared/vorm.js`). Meerdere objecten kun je samenvoegen tot één asset, of bij een bestaande asset zetten. Niet elke gemeente levert elke soort aan. Bij een gemeente kies je de naam uit de lijst (`public/gemeenten.json`, bron PDOK) en staat de kaart meteen goed. Meldingsregels, team en abonnement gelden voor de hele organisatie. Een bestaande database krijgt bij de eerste start één project met alle apparaten. Met **Teken gebied** zet je hoeken op de kaart en kiest de app alles van die soort daarbinnen, tot 300 tegelijk.

**Veegroutes** (Meer, Veegroutes): kies wijken of teken een gebied, zet per soort weg aan of uit wat je wilt vegen, klik losse stukken weg en geef de route aan een collega. Die rijdt hem met de gps; wat schoon is kleurt groen en de planner kijkt live mee (`public/veegroutes.js`, `shared/veeg.js`). De wegen komen uit de BGT, via PDOK.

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
| `OPEN_REGISTRATION=1` | iedereen kan zelf een account maken; zonder dit kan alleen het hoofdaccount dat |
| `HOOFD` | sha256 van het e-mailadres van jouw hoofdaccount (kleine letters) |
| `RETENTION_DAYS` | bewaartermijn van metingen (400) |
| `TILE_URL` | andere kaartachtergrond; standaard PDOK, alleen Nederland |

Abonnement van een klant aanpassen: `npm run plan -- klant@bedrijf.nl team`. Limieten staan in `shared/types.js`.

## Bronnen

Kaart: PDOK, Kadaster (CC BY 4.0). Leaflet (BSD-2) en Public Sans (OFL) zijn meegeleverd in `public/`.

Op Firebase bewaart `sw.js` (gemaakt door `scripts/firebase.js` uit `scripts/sw.js`) de app en de bekeken kaart op het toestel. Zonder internet zie je de laatst bewaarde stand; wijzigen kan dan niet. `public/start/` zijn de startschermen voor iPhones.
