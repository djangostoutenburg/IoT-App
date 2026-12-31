// De MijnBOR vulgraadsensor: LilyGO T-SIM7080G-S3 met een M5Stack ToF (VL53L0X) op het witte klikstekkertje.
// Eén programma voor alle sensoren. Elke sensor maakt bij de eerste start zelf een code, en die koppel je in de app.
// Beginwaarden. De afstanden (cm) horen bij de bak van 50 liter uit het 3D-ontwerp, de APN bij een simkaart van 1NCE.
export const BEGIN = { depth_cm: 66.5, full_cm: 13.5, every_h: 4, night: false, night_from: 22, night_to: 6, fast: false, fast_at: 70, fast_h: 1,
  apn: 'iot.1nce.net', net: 'auto', samples: 9, retry_min: 60 };
export const RITME = { 0.25: 'kwartier', 0.5: 'half uur', 1: 'uur', 2: '2 uur', 3: '3 uur', 4: '4 uur', 6: '6 uur', 8: '8 uur', 12: '12 uur', 24: '24 uur' };
export const NETTEN = { auto: 'Automatisch', lte: 'Alleen LTE-M', nb: 'Alleen NB-IoT' };
export const OPNIEUW = { 15: 'een kwartier', 30: 'een half uur', 60: 'een uur', 120: 'twee uur' };

const getal = (v, min, max, heel) => Number.isFinite(v) && v >= min && v <= max && (!heel || Number.isInteger(v));
/** Wanneer de sensor meet. Dit stuurt de server mee, dus het kan altijd nog anders. */
export function ritme(c, need) {
  const r = { every_h: c.every_h, night: !!c.night, night_from: c.night_from ?? BEGIN.night_from, night_to: c.night_to ?? BEGIN.night_to, fast: !!c.fast, fast_at: c.fast_at ?? BEGIN.fast_at, fast_h: c.fast_h ?? BEGIN.fast_h };
  need(typeof r.every_h === 'number' && Object.hasOwn(RITME, r.every_h) && typeof r.fast_h === 'number' && Object.hasOwn(RITME, r.fast_h), 'Kies hoe vaak de sensor meet');
  need(getal(r.night_from, 0, 23, true) && getal(r.night_to, 0, 23, true), 'Kies hele uren voor de nachtpauze');
  need(!r.night || r.night_from !== r.night_to, 'Begin en einde van de nachtpauze zijn gelijk');
  need(getal(r.fast_at, 1, 99), 'Vul bij vaker meten een vulgraad van 1 tot 99% in');
  need(!r.fast || r.fast_h < r.every_h, 'Bij een volle bak moet de sensor vaker meten dan normaal');
  return r;
}
/** Nauwkeurigheid en opnieuw proberen. Staat in het programma en kan daarna vanuit de app veranderen. */
export function meetwijze(c, need) {
  const r = { samples: c.samples ?? BEGIN.samples, retry_min: c.retry_min ?? BEGIN.retry_min };
  need(getal(r.samples, 3, 15, true), 'Kies 3 tot 15 metingen per keer');
  need(Object.hasOwn(OPNIEUW, r.retry_min), 'Kies wanneer hij het opnieuw probeert');
  return r;
}
/** Wat vast in het programma komt: zonder dit kan de sensor geen verbinding maken. */
export function vast(c, need) {
  const r = { apn: String(c.apn ?? BEGIN.apn).trim(), net: c.net ?? BEGIN.net, ...meetwijze(c, need) };
  need(/^[A-Za-z0-9._-]{1,63}$/.test(r.apn), 'De APN klopt niet: alleen letters, cijfers, punten en streepjes');
  need(Object.hasOwn(NETTEN, r.net), 'Kies een netwerk');
  return r;
}
export function afstanden(c, need) {
  const r = { depth_cm: c.depth_cm, full_cm: c.full_cm };
  need(getal(r.depth_cm, 5, 1000) && getal(r.full_cm, 0, 1000), 'Vul de afstanden bij een lege en een volle bak in');
  need(r.depth_cm - r.full_cm >= 5, 'De afstand bij een lege bak moet minstens 5 cm groter zijn dan bij een volle bak');
  return r;
}
const nacht = c => c.night ? (c.night_to - c.night_from + 24) % 24 : 0;
/** Uren zonder bericht voor er een melding komt. Eén gemiste meting mag, en de nachtpauze telt niet mee. */
export const offlineAfter = (c, wens) => wens > c.every_h + nacht(c) ? wens : Math.max(6, Math.ceil(c.every_h * 2 + 1 + nacht(c)));

const klok = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
/** Hoeveel minuten de sensor nu mag slapen, met Nederlandse tijd. */
export function slaapMinuten(c, fill, now = Date.now()) {
  const min = (c.fast && fill >= c.fast_at ? Math.min(c.fast_h, c.every_h) : c.every_h) * 60;
  if (!c.night) return min;
  const deel = Object.fromEntries(klok.formatToParts(now + min * 60e3).map(p => [p.type, +p.value])), dan = deel.hour * 60 + deel.minute;
  const inNacht = (dan - c.night_from * 60 + 1440) % 1440 < nacht(c) * 60;
  return inNacht ? min + (c.night_to * 60 - dan + 1440) % 1440 : min;
}

const TEKENS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // zonder I, L, O en U, die lijken te veel op iets anders
const controle = c => TEKENS[[...c].reduce((s, t, i) => s + (2 * i + 1) * TEKENS.indexOf(t), 0) % 32];
/** Maakt van wat iemand intypt de code zoals de sensor hem stuurt, of null bij een typefout. */
export function leesCode(v) {
  const c = String(v ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === 16 && [...c].every(t => TEKENS.includes(t)) && controle(c.slice(0, 15)) === c[15] ? c : null;
}
export const maakCode = willekeurig => { const c = [...willekeurig].slice(0, 15).map(b => TEKENS[b % 32]).join(''); return c + controle(c); };

/** De instellingen die de sensor bij Firebase ophaalt, als één regel getallen (minuten, % en mm). */
export const ritmeRegel = c => [c.every_h * 60, +!!c.fast, Math.round(c.fast_at ?? BEGIN.fast_at), (c.fast_h ?? BEGIN.fast_h) * 60, +!!c.night, c.night_from ?? BEGIN.night_from, c.night_to ?? BEGIN.night_to,
  Math.round((c.depth_cm ?? BEGIN.depth_cm) * 10), Math.round((c.full_cm ?? BEGIN.full_cm) * 10), c.samples ?? BEGIN.samples, c.retry_min ?? BEGIN.retry_min].join(',');
/** Eén meting voor Firestore. De tijd zet Google erbij. */
export const bericht = (project, code, id, velden, namen) => {
  const plek = `projects/${project}/databases/(default)/documents/sensoren/${code}`, tijd = f => `"updateTransforms":[{"fieldPath":"${f}","setToServerValue":"REQUEST_TIME"}]`;
  return `{"writes":[{"update":{"name":"${plek}/metingen/${id}","fields":{${velden}}},${tijd('t')},"currentDocument":{"exists":false}},` +
    `{"update":{"name":"${plek}","fields":{${velden}${velden && ','}"laatste":{"stringValue":"${id}"}}},"updateMask":{"fieldPaths":[${namen}"laatste"]},${tijd('gezien')},"currentDocument":{"exists":true}}]}`;
};

const viaServer = url => ({ adres: `const char* ADRES = ${JSON.stringify(url)};`, code: `int verstuur(float mm, int lading) {
  String tekst = "{";
  if (lading >= 0) tekst += "\\"battery\\":" + String(lading);
  if (!isnan(mm)) tekst += String(tekst.length() > 1 ? "," : "") + "\\"distance_mm\\":" + String(mm, 0);
  tekst += "}";
  HTTPClient http;
  http.useBuiltinCACertBundle();   // controleert of het echt MijnBOR is
  http.setConnectTimeout(30000); http.setTimeout(30000);
  if (!http.begin(ADRES)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", code);
  int antwoord = http.POST(tekst);
  if (antwoord == 200) {
    String t = http.getString(); int i = t.indexOf("\\"sleep_min\\":");
    if (i >= 0) slaapMin = constrain(t.substring(i + 12).toInt(), 10, 2880);
  }
  http.end();
  return antwoord;
}` });
const viaFirebase = project => ({ adres: `const char* FIRESTORE = "https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents";`, code: `// Hoeveel minuten slapen, uit de instellingen van de app en de Nederlandse tijd.
int slaapUit(const char* ritme, float mm, time_t nu) {
  int elke, vaker, vanaf, dan, nacht, van, tot, leeg, vol, keren, opnieuw;
  int n = sscanf(ritme, "%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d", &elke, &vaker, &vanaf, &dan, &nacht, &van, &tot, &leeg, &vol, &keren, &opnieuw);
  if (n < 9) return 0;
  if (n >= 11) { METINGEN = constrain(keren, 3, 15); OPNIEUW = constrain(opnieuw, 15, 240); }   // vanuit de app
  int minuten = elke;
  if (vaker && !isnan(mm) && leeg > vol && (leeg - mm) / (leeg - vol) * 100 >= vanaf - 0.05 && dan < elke) minuten = dan;
  if (!nacht) return minuten;
  setenv("TZ", "CET-1CEST,M3.5.0,M10.5.0/3", 1); tzset();
  time_t straks = nu + minuten * 60; struct tm t; localtime_r(&straks, &t);
  int klok = t.tm_hour * 60 + t.tm_min;
  if ((klok - van * 60 + 1440) % 1440 < ((tot - van + 24) % 24) * 60) minuten += (tot * 60 - klok + 1440) % 1440;
  return minuten;
}
// "2026-01-31T12:34:56.789Z" naar seconden sinds 1970
time_t leesTijd(const char* s) {
  int j, m, d, u, n, sec;
  if (sscanf(s, "%d-%d-%dT%d:%d:%d", &j, &m, &d, &u, &n, &sec) != 6) return 0;
  j -= m <= 2; int e = j / 400, r = j - e * 400, dag = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  return ((time_t)(e * 146097 + r * 365 + r / 4 - r / 100 + dag - 719468)) * 86400 + u * 3600 + n * 60 + sec;
}
// Haalt de tekst achter een naam uit het antwoord.
String zoek(const String& t, const char* naam) {
  int i = t.indexOf(String("\\"") + naam + "\\""); if (i < 0) return "";
  i = t.indexOf('"', t.indexOf(':', i)) + 1;
  return t.substring(i, t.indexOf('"', i));
}
int verstuur(float mm, int lading) {
  HTTPClient http;
  http.useBuiltinCACertBundle();   // controleert of het echt Google is
  http.setConnectTimeout(30000); http.setTimeout(30000);
  // 1. Is deze code gekoppeld, en hoe vaak moet ik meten?
  if (!http.begin(String(FIRESTORE) + "/sensoren/" + code + "?mask.fieldPaths=ritme")) return -1;
  int antwoord = http.GET();
  String ritme = antwoord == 200 ? zoek(http.getString(), "stringValue") : "";
  http.end();
  if (antwoord == 404 || (antwoord == 200 && ritme == "")) return 401;   // niet of niet meer gekoppeld
  if (antwoord != 200) return antwoord;
  // 2. De meting versturen.
  char id[17]; snprintf(id, sizeof id, "%08x%08x", (unsigned)esp_random(), (unsigned)esp_random());
  String velden;
  if (!isnan(mm)) velden = "\\"mm\\":{\\"integerValue\\":\\"" + String(mm, 0) + "\\"}";
  if (lading >= 0) velden += String(velden.length() ? "," : "") + "\\"accu\\":{\\"integerValue\\":\\"" + String(lading) + "\\"}";
  if (signaal >= 0) velden += String(velden.length() ? "," : "") + "\\"signaal\\":{\\"integerValue\\":\\"" + String(signaal) + "\\"}";
  String tekst = velden.length() ? R"B(${bericht(project, 'CODE', 'NUMMER', 'VELDEN', '"mm","accu","signaal",')})B"
    : R"B(${bericht(project, 'CODE', 'NUMMER', '', '"mm","accu","signaal",')})B";
  tekst.replace("CODE", code); tekst.replace("NUMMER", id); tekst.replace("VELDEN", velden);
  if (!http.begin(String(FIRESTORE) + ":commit")) return -1;
  http.addHeader("Content-Type", "application/json");
  antwoord = http.POST(tekst);
  if (antwoord == 200) {
    int m = slaapUit(ritme.c_str(), mm, leesTijd(zoek(http.getString(), "commitTime").c_str()));
    if (m) slaapMin = constrain(m, 10, 2880);
  }
  http.end();
  return antwoord;
}` });

/** doel: het adres van een eigen server, of { firebase: projectnaam }. s: de instellingen uit de app, plus eventueel pin (simkaart) en test (slaaptest). Die twee worden nergens bewaard. */
export function sketch(doel, s = BEGIN) {
  const weg = doel.firebase ? viaFirebase(doel.firebase) : viaServer(doel);
  return `// MijnBOR vulgraadsensor. De instellingen hieronder heb je in de app gekozen.
// Je kunt dit programma op al je sensoren zetten.
// Bibliotheken: XPowersLib en VL53L0X (van Pololu)
#define XPOWERS_CHIP_AXP2101
#include <XPowersLib.h>
#include <VL53L0X.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <PPP.h>
#include <algorithm>
#include <bootloader_random.h>

${weg.adres}
const char* APN   = ${JSON.stringify(s.apn)};
const char* PIN   = ${JSON.stringify(s.pin ?? '')};      // pincode van de simkaart, leeg als er geen is
const int NETWERK  = ${{ auto: 0, lte: 1, nb: 2 }[s.net]};     // 0 = automatisch, 1 = alleen LTE-M, 2 = alleen NB-IoT
RTC_DATA_ATTR int METINGEN = ${s.samples};     // per keer, de middelste telt. De app kan dit later aanpassen
RTC_DATA_ATTR int OPNIEUW  = ${s.retry_min};    // minuten wachten als versturen mislukt. Ook aan te passen in de app
const bool SLAAPTEST = ${!!s.test};  // true: radio uit en meteen slapen, om het stroomverbruik te meten

XPowersPMU accu;
VL53L0X oog;
String code;
RTC_DATA_ATTR int slaapMin = ${s.every_h * 60};   // de app past dit na elke meting aan
RTC_DATA_ATTR int netwerk = 1;       // 1 = LTE-M, 2 = NB-IoT
RTC_DATA_ATTR int mislukt = 0;
int signaal = -1;                    // 0 (slecht) tot 31 (goed)

// ---------- sensorcode ----------
void laadCode() {
  Preferences geheugen; geheugen.begin("bor-iot", false);
  code = geheugen.getString("code", "");
  if (code.length() != 16) {
    const char* T = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    uint8_t r[15]; bootloader_random_enable(); esp_fill_random(r, 15); bootloader_random_disable();
    int som = 0; code = "";
    for (int i = 0; i < 15; i++) { code += T[r[i] % 32]; som += (2 * i + 1) * (r[i] % 32); }
    code += T[som % 32];
    geheugen.putString("code", code);
  }
  geheugen.end();
}
void toonCode() {
  Serial.printf("\\n=== SENSORCODE: %s-%s-%s-%s ===\\n\\n", code.substring(0, 4).c_str(), code.substring(4, 8).c_str(), code.substring(8, 12).c_str(), code.substring(12).c_str());
}

// ---------- afstand ----------
bool zoekOog() {
  // De maker noemt niet op welke pinnen het klikstekkertje zit, dus we proberen ze. Eerst de lijn van de stroomchip.
  static const int8_t PINNEN[][2] = {{15, 7}, {13, 21}, {2, 1}, {1, 2}, {43, 44}, {44, 43}, {17, 18}, {18, 17}, {3, 2}};
  for (auto& p : PINNEN) {
    TwoWire& lijn = p[0] == 15 ? Wire : Wire1;
    if (&lijn == &Wire1) { Wire1.end(); if (!Wire1.begin(p[0], p[1], 100000)) continue; }
    lijn.setTimeOut(50);
    lijn.beginTransmission(0x29);
    if (lijn.endTransmission() != 0) continue;
    oog.setBus(&lijn); oog.setTimeout(500);
    if (!oog.init()) continue;
    Serial.printf("Afstandssensor gevonden op pin %d en %d\\n", p[0], p[1]);
    // Instelling voor grotere afstand: in een dichte bak is het donker.
    oog.setSignalRateLimit(0.1);
    oog.setVcselPulsePeriod(VL53L0X::VcselPeriodPreRange, 18);
    oog.setVcselPulsePeriod(VL53L0X::VcselPeriodFinalRange, 14);
    oog.setMeasurementTimingBudget(200000);
    return true;
  }
  return false;
}
float meetMm() {   // de middelste, zodat een uitschieter niet meetelt
  int goed[15], n = 0;
  for (int i = 0; i < METINGEN + 6 && n < METINGEN; i++) {
    int mm = oog.readRangeSingleMillimeters();
    if (!oog.timeoutOccurred() && mm > 0 && mm < 2000) goed[n++] = mm;
  }
  if (n < min(3, METINGEN)) return NAN;
  std::sort(goed, goed + n);
  return goed[n / 2];
}

// ---------- simkaart ----------
bool zoekNetwerk(int soort, unsigned long wacht) {
  Serial.printf("Zoeken via %s", soort == 1 ? "LTE-M" : "NB-IoT");
  PPP.cmd("AT+CFUN=0", 10000);
  PPP.cmd("AT+CNMP=38", 5000);
  PPP.cmd(soort == 1 ? "AT+CMNB=1" : "AT+CMNB=2", 5000);
  PPP.cmd(String("AT+CGDCONT=1,\\"IP\\",\\"") + APN + "\\"", 5000);
  PPP.cmd("AT+CFUN=1", 10000);
  for (unsigned long start = millis(); millis() - start < wacht; delay(1000)) {
    if (PPP.attached()) { signaal = PPP.RSSI(); if (signaal > 31) signaal = -1; Serial.printf(" gevonden, signaal %d\\n", signaal); netwerk = soort; return true; }
    Serial.print(".");
  }
  Serial.println(" niet gevonden");
  return false;
}
bool verbind(bool eersteKeer) {
  accu.setDC3Voltage(3000); accu.enableDC3(); delay(300);
  pinMode(41, OUTPUT); pinMode(42, OUTPUT); digitalWrite(42, LOW);
  digitalWrite(41, LOW); delay(100); digitalWrite(41, HIGH); delay(1100); digitalWrite(41, LOW);
  delay(5000);
  PPP.setApn(APN);
  if (strlen(PIN)) PPP.setPin(PIN);
  PPP.setPins(5, 4);
  PPP.sendAtBurst(true);
  if (!PPP.begin(PPP_MODEM_SIM7070)) { Serial.println("Simkaart of radio reageert niet. Zit de kaart er goed in?"); return false; }
  unsigned long wacht = eersteKeer ? 300000 : 120000;   // de allereerste keer kan lang duren
  int eerst = NETWERK ? NETWERK : netwerk;
  if (!zoekNetwerk(eerst, wacht) && (NETWERK || !zoekNetwerk(3 - eerst, wacht))) return false;
  PPP.mode(ESP_MODEM_MODE_DATA);
  if (!PPP.waitStatusBits(ESP_NETIF_HAS_IP_BIT, 60000)) { Serial.println("Wel netwerk, geen internet. Staat de simkaart aan bij 1NCE?"); return false; }
  return true;
}
void verbreek() {
  if (PPP.started()) { PPP.mode(ESP_MODEM_MODE_COMMAND); PPP.cmd("AT+CPOWD=1", 5000); delay(2000); PPP.end(); }
  accu.disableDC3();
}
${weg.code}

void slaap(int minuten) {
  Serial.printf("Slapen, %d minuten\\n", minuten); Serial.flush(); delay(200);
  accu.disableDC3(); accu.disableDC5();
  accu.disableALDO1(); accu.disableALDO2(); accu.disableALDO3(); accu.disableALDO4(); accu.disableBLDO2();
  esp_deep_sleep((uint64_t)minuten * 60000000ULL);
}

void setup() {
  bool wakker = esp_reset_reason() == ESP_RST_DEEPSLEEP;   // false: net aangezet of op RST gedrukt
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(0);   // niet wachten als er geen computer aan hangt
#endif
  delay(wakker ? 100 : 4000);
  laadCode();
  if (!wakker) toonCode();
  if (!accu.begin(Wire, AXP2101_SLAVE_ADDRESS, 15, 7)) { Serial.println("Stroomchip niet gevonden"); esp_deep_sleep(3600000000ULL); }
  accu.disableTSPinMeasure();                       // anders laadt de batterij niet
  accu.disableDC3();
  accu.setBLDO1Voltage(3300); accu.enableBLDO1();   // nodig om met de radio te praten
  accu.setDC5Voltage(3300); accu.enableDC5();
  accu.enableBattDetection(); accu.enableBattVoltageMeasure();
  delay(500);

  bool ziet = zoekOog();
  if (!ziet) Serial.println("Geen afstandssensor gevonden. Zet uit en duw beide stekkertjes opnieuw vast.");
  if (SLAAPTEST) slaap(60);
  if (ziet && !wakker) for (int i = 0; i < 20; i++) { Serial.printf("Afstand: %.0f mm\\n", meetMm()); }   // houd je hand ervoor
  float mm = ziet ? meetMm() : NAN;

  int lading = accu.isBatteryConnect() ? accu.getBatteryPercent() : -1;

  int antwoord = -1;
  if (verbind(!wakker)) {
    antwoord = verstuur(mm, lading);
    // Nog niet gekoppeld: tien minuten wachten tot iemand de code in de app invult.
    for (unsigned long start = millis(); !wakker && antwoord != 200 && millis() - start < 600000; ) {
      if (antwoord == 401) { toonCode(); Serial.println("Vul deze code in bij MijnBOR. Ik probeer het over 20 seconden opnieuw."); }
      else Serial.printf("Versturen mislukt (%d), ik probeer het opnieuw\\n", antwoord);
      delay(20000);
      antwoord = verstuur(mm, lading);
    }
  }
  verbreek();
  if (antwoord == 200) { mislukt = 0; Serial.println("Gelukt: de meting staat in MijnBOR"); slaap(slaapMin); }
  slaap(++mislukt <= 12 ? OPNIEUW : max(OPNIEUW, 240));   // na twaalf keer spaarzamer
}

void loop() {}
`;
}
