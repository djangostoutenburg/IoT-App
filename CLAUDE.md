# MijnBOR

App om alles in de buitenruimte te beheren (bakken, bomen, speeltoestellen). Live op mijn-bor.web.app (het oude bor-iot.web.app blijft ernaast werken; de gegevens staan in het project `bor-iot`). De eigenaar is geen programmeur.

## Antwoorden
- Nederlands, gewone taal, kort: wat er nieuw is, waar je het vindt, wat opvalt, hoe het live gaat. Geen code of bestandsnamen.
- Eerlijk over wat niet getest is (de eigen Firebase, een echte iPhone, echte pushberichten).
- Live zetten doet de eigenaar in Cloud Shell: `cd ~/iot-app && git pull && npm run firebase`. Alleen als `functions/` of iets dat functions gebruikt is gewijzigd ook `npm run firebase:push`.

## Zuinig werken
- Lees niet het hele project. Zoek met Grep in het bestand uit de kaart hieronder en lees alleen die regels. Regels zijn lang: gebruik `cut -c1-400`.
- Lees `styles.css`, `demo-plekken.js` en `vendor/` nooit helemaal. Nieuwe css komt onderaan `styles.css`.
- Doe samenhangende wijzigingen in één keer, test daarna in één keer. Test alleen de schermen die geraakt zijn, en `npm test` altijd.
- Bekijk hooguit een paar schermafdrukken, samengevoegd en verkleind (`convert ... +append`).
- Geen agents. Kleine dingen (tekst, kleur) niet uitgebreid plannen.

## Kaart
Node 22, geen npm-pakketten, losse ES-modules, Leaflet in `public/vendor`. Drie manieren van draaien met dezelfde schermen:
eigen server (`server/api.js`, `server/db.js`), Firebase (`public/cloud.js`, `firestore.rules`) en demo (`public/preview.js`, `public/demo.js`).
Wat overal geldt staat in `shared/`; routes zijn daar `[methode, regex, recht, functie]` en krijgen een opslag `k`.

| Onderwerp | Scherm | Regels en routes |
|---|---|---|
| Menu, routes, inloggen, kaartpagina's | `app.js` | `server/api.js`, `cloud.js` |
| Zelf verversen bij een nieuwe versie (niet tijdens rijden of invullen) | `vers.js` | `scripts/sw.js` |
| Verder rijden nadat de telefoon de app sloot | `hervat.js` (in `navi.js`, `veegroutes.js`, `app.js`) | |
| Telefoon / computer | `mobiel.js`, `mobiel.css` / `pc.js`, `pc.css` | |
| Kaart en route tekenen | `map.js`, `kaart.js`, `thuis.js` (kaartje omlaag schuiven: `schuif.js`); `kantel.js`: schuine kaart van achter de wagen (vegen en navigatie, `veegwagen.webp` is het plaatje van de wagen) | |
| Rollen, gebruikers, bedrijven | `gebruikers.js` | `rechten.js`, `team.js` |
| Gebieden (wie beheert welk deel) | `gebieden.js` | `gebied.js` (ook de vakjes voor `firestore.rules`) |
| Veegroutes (wegen kiezen, geven, vegen op gps) | `veegroutes.js` | `veeg.js` (soorten weg, rekenen, routes), `straten.js` (stukken op de lijnen van de navigatie, één straat is één lijn), `hartlijn.js` (zelf een lijn als het wegenbestand de weg niet kent), `spoor.js` (gps: welke kant van de straat is schoon: alleen de goot rechts van de wagen, te snel telt niet; chauffeur en kantoor rekenen met hetzelfde spoor uit `veegsporen`, 90 dagen bewaard); onderweg kijk je van achter de wagen op de schuine kaart (`kantel.js`) met de echte straat eronder en stippellijnen in de goten (`goten.js`, rekent en tekent in de werker `veeggrond.js`; een goot wordt alleen groen waar de borstel echt langs kwam, `borstel` in `stoeplijn.js`, nooit vooruit en nooit een hele straat ineens omdat hij bij 80% klaar is; `stoeplijn.js`: de lijn langs de stoeprand, `wegvorm.js`: het midden van smalle paden, `rijvlak.js`: de BGT als vlakken, ook om de voorbeeldrit van gras en stoep te houden). Een 3D-stand is er bewust niet meer; voorbeeld in `demo-veeg.js` en `demo-spoor.js` (maken `scripts/demo-veeg.mjs` en `scripts/demo-spoor.mjs`); de voorbeeldrit zelf (volgorde, omkeren, over de weg naar de volgende straat) in `veegrit.js`, ook voor het voorbeeldspoor |
| Soort beheer (gazon, extensief, bloemrijk), vinkjes, niveau, uitvoerder, bestek, kleur op de kaart | `kenmerken.js` | `kenmerk.js` (ook per deel in `config.delen`) |
| Met een getekend gebied veranderen van soort of verwijderen | `wissen.js` | `wissen.js` |
| Rondes: weekbord / samenstellen / navigeren | `rittenbord.js` / `ronde.js` / `navi.js` | `extra.js`, `route.js`, `weg.js` |
| Inzoomen bij snelheid (auto, veegwagen en maaier elk eigen stappen) en de snelheidsmeter | `navi.js`, `maaien.js`, `veegroutes.js`, `kantel.js` | `rijden.js` (`HOOGTE`, `hoogtemeter`) |
| Over welke wegen de veegwagen (50 of 80) en de maaier (fietspad) mogen, bij Instellingen | `voertuig.js` | `voertuig.js` (`instel/voertuig`), `liever` in `weg.js` |
| Planning en klussen | `planning.js` | `plan.js`, `beurt.js` |
| Problemen, scannen, eigen rondes | `werk.js` | `extra.js` |
| Prijzen, calculator | `prijzen.js`, `kosten.js` | `prijs.js`, `abonnement.js` |
| Aanvragen, offertes, pdf | `interesse.js`, `offertes.js`, `offertebrief.js` | `interesse.js`, `offerte.js` |
| Facturen (elke maand of elk jaar vanzelf) | `facturen.js`, `factuurbrief.js` | `factuur.js` (regels), `factuurwerk.js` (maken, mailen), `factuurpdf.js`; opslag in `functions/factuur.js` en `server/factuur.js` |
| E-factuur (UBL, Peppol BIS 3.0), vanzelf herinneren | `facturen.js`, `gebruikers.js` (`factuurVak`) | `efactuur.js`, `herinner…` in `factuur.js` |
| 3D-plaatjes bestellen, printen, op de rekening | `plaatjes.js`, `printBestelling` in `beheer.js` | `bestel.js`, taak `bestel` in `factuurwerk.js` |
| Klanten die afhaken | `gebruikers.js` (`haaktAf`) | `gebruik.js`, `functions/gebruik.js` (één keer per dag; ruimt ook oude foto's op) |
| Foto's voor en na | `fotos.js` | `foto.js` (`<bezoek of klus>v` en `…n` in `fotos`); op Firebase in de bestandsopslag via `public/fotokast.js` en `storage.rules`, met de database als vangnet |
| Speeltoestellen keuren (lijst, logboek, pdf) | `keuringen.js` | `keuring.js` (punten, stand, routes), `keurpdf.js`. Een keuring is nooit te wijzigen |
| Maandrapport (zelf maken, elke maand per mail) | `beheer.js` (`rapportPdf`, `rapportVak`) | `maandrapport.js`, `rapport.js` (vormgeving pdf), `functions/rapport.js` (mailen) |
| Slimme rondes (welke bak kan wachten) | `ronde.js`, `rittenbord.js` | `slim.js`, `schatting.js` |
| Resultaat: besparing, cijfer per wijk, kaart toen en nu | `resultaat.js` | `resultaat.js` (stand per dag, cijfer, legingen per maand in `instel/resultaat`) |
| Kosten per asset | `assetkosten.js` | `assetkosten.js` |
| Groot scherm voor een tv, verkoopblad | `grootscherm.js`, `verkoopblad.js` | |
| Mail van het hoofdaccount | `mail.js` | `mail.js` |
| Tickets, belafspraken | `tickets.js`, `agenda.js` | `tickets.js` |
| Meekijken bij een klant | `tickets.js`, `app.js` (`HULP`) | `hulp.js` |
| QR, NFC, 3D-plaatje, huisstijl | `beheer.js`, `nfc.js`, `plaat3d.js`, `bambu.js` | `bord.js` |
| Assets uit een bestand | `inlezen.js` | `bestand.js` (lezen), `pdflezen.js`, `inlees.js` (kolommen, soorten, plek) |
| BGT (ook per wijk, buurt of getekend gebied), maaien per vak (gekanteld van achter de maaier `maaier.webp`, banen, dichtstbijzijnde vak, over de weg van veld naar veld; starten, afmelden bij 80% en doorrijden gaan vanzelf), één deel van een samengevoegde asset aanpassen | `bgt.js`, `maaien.js`, `thuis.js` (`deelkaart`) | `bgt.js`, `maaien.js`, `vorm.js` |
| Demo en rondleiding | `demo.js`, `demogeven.js`, `uitleg.js`, `demorit.js`, `besparing.js` (calculator: minder dagen rijden) | `besparing.js` |
| Pushberichten (welke, naar wie, stille uren) | `pushberichten.js` | `pushkeus.js` (soorten en keuzes), `functions/index.js`, `functions/push.js`. Nieuw bericht? Geef het een `soort` uit `pushkeus.js` |

- `html` maakt tekst vanzelf veilig; `put` tekent, `renew` alleen wat veranderde. Knoppen: `data-act` → `act`, formulieren: `data-form` → `form(f, el)`. `data-sure` vraagt een tweede klik.
- Een module krijgt van `app.js` een `x` met alleen wat daar is doorgegeven: mist er iets, voeg het daar toe.
- Nieuw veld in Firestore? Pas ook `hasOnly([...])` in `firestore.rules` aan en zet een controle in `scripts/firebase-regels.js`.
- Nieuwe route voor een asset? Controleer het gebied: `inPerk`/`device(user, id)` op de server, `L.devices` in `cloud.js`, `k.perk` in `shared/`, `binnen()` in de regels. `L.alle` is alles, ook buiten het gebied.
- Nieuw recht? `shared/rechten.js`, `firestore.rules` en `app.js` (`ZIEN`).

## Vaste afspraken
- Geen nepgegevens in de app; alleen in de demo, met "(voorbeeld)" erbij. In de demo is niets te downloaden of blijvend te wijzigen.
- Geen interne nummers van assets op stickers, plaatjes of aan bewoners tonen. Meldingen van bewoners zijn anoniem.
- Alleen het hoofdaccount maakt bedrijven aan. Medewerkers zien standaard weinig en rijden alleen toegewezen rondes.
- Grafisch en eigen, niet standaard. Vlot: geen haperingen op de telefoon. Op de telefoon voelt het als een echte app.
- De repository is openbaar: geen e-mailadressen of sleutels erin.
- Meekijken: het hoofdaccount vraagt, de klant accepteert, allebei kunnen stoppen. Nooit zonder akkoord, tijdelijk, met logboek, en nooit met meer rechten dan die klant. Nieuwe route? Zet hem alleen bewust in `shared/hulp.js`.
- Het hoofdaccount wordt herkend aan de sha256 van het e-mailadres. Wijzigen? Altijd via `scripts/hoofd.js`: eerst het account om, dan pas de regels. Bestaat het domein nog niet, dan waarschuwt het (keuze van de eigenaar).
- Facturen: alleen de server schrijft ze, nooit verwijderen maar crediteren, nooit twee voor dezelfde periode. De klant maakt over met het factuurnummer als betaalkenmerk, het hoofdaccount vinkt af; geen betaaldienst. Het wachtwoord van de mail staat in `geheim/` en is voor niemand leesbaar.
- Sluiten of klaar? Gebruik `sluitNaar`, `terugNaar` of `vervang` uit `ui.js`, niet `location.hash =`: anders opent de terugknop het gesloten scherm weer.
- De navigatie heeft bewust geen stem meer.
- Een `//` midden op een lange regel zet de rest uit: controleer met `node --check`.
- Een iPhone heeft maar 256 tot 384 MB voor alle canvassen samen en tekent daarboven niets (fout). Nieuwe kaartlaag? Klein houden en `width = 0` bij het weghalen; `map.js` doet dat voor Leaflet. Is het vol, dan start de app midden in de rit opnieuw op: op de schuine kaart dus alleen bewaren wat je ziet (`alleenZicht` en `kijkvak` in `kantel.js`), en nooit verversen tijdens een rit (`straksVers` in `vers.js`, niet zelf `location.reload`).

## Testen
```
npm test                                      # alle regels, 10 seconden
scripts/scherm.sh rondes-pc rondes-tel        # schermen, tegelijk, alleen fouten; ALLES=1 toont alles
npm run test:firebase                         # alleen als firestore.rules is gewijzigd
node scripts/firebase.js && npm run preview   # maakt web/ en preview/, nodig voor uitleg-pc
```
Schermtests: `rollen`, `rondes`, `offerte`, `tickets`, `hulp`, `inlezen`, `mail`, `wissen`, `facturen` (ook groot scherm), `klanten` (plaatjes, kosten, foto's, afhaken), `keuren` (ook maandrapport en slimme ronde), `resultaat`, `pushberichten`, `bgt`, `bgtwijk`, `vak` (deel van een asset), `grasronde` (ronde voor bepaalde soorten gras), `maaien` (met nagebootste gps), `hervat` (app sluit midden in een rit, en het geheugen), `gebied` en `veeg` (echte PDOK), `veegrit` (met nagebootste gps), `veegterug` (terugknop), `veegdemo` (het voorbeeld in de demo, eerst `npm run preview`) met `-pc` of `-tel`, en `uitleg-pc` (doet beide). Afdrukken staan in `/tmp/bor-scherm`.
