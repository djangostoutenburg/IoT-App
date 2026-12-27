// De BOR-IoT vulgraadsensor: LilyGO T-SIM7080G-S3 met een M5Stack ToF (VL53L0X) op het witte klikstekkertje.
// Eén programma voor alle sensoren. Elke sensor maakt bij de eerste start zelf een code, en die koppel je in de app.
export const LEEG = 66.5, VOL = 13.5, ELKE = 4;   // cm en uur; de afstanden horen bij de bak van 50 liter uit het 3D-ontwerp

const TEKENS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // zonder I, L, O en U, die lijken te veel op iets anders
const controle = c => TEKENS[[...c].reduce((s, t, i) => s + (2 * i + 1) * TEKENS.indexOf(t), 0) % 32];
/** Maakt van wat iemand intypt de code zoals de sensor hem stuurt, of null bij een typefout. */
export function leesCode(v) {
  const c = String(v ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === 16 && [...c].every(t => TEKENS.includes(t)) && controle(c.slice(0, 15)) === c[15] ? c : null;
}
export const maakCode = willekeurig => { const c = [...willekeurig].slice(0, 15).map(b => TEKENS[b % 32]).join(''); return c + controle(c); };
/** Eén gemiste meting mag: pas na twee keer niets horen volgt een melding. */
export const offlineAfter = every => Math.max(6, every * 2 + 1);

export const sketch = url => `// BOR-IoT vulgraadsensor. Zet dit programma op elke sensor, je hoeft niets aan te passen.
// Bibliotheken: XPowersLib en VL53L0X (van Pololu)
#define XPOWERS_CHIP_AXP2101
#include <XPowersLib.h>
#include <VL53L0X.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <PPP.h>
#include <algorithm>
#include <bootloader_random.h>

const char* ADRES = ${JSON.stringify(url)};
const char* APN   = "iot.1nce.net";   // simkaart van 1NCE
const bool SLAAPTEST = false;         // true: radio uit en meteen slapen, om het stroomverbruik te meten

XPowersPMU accu;
VL53L0X oog;
String code;
RTC_DATA_ATTR int elkeUur = ${ELKE};      // stel je in de app in
RTC_DATA_ATTR int netwerk = 1;       // 1 = LTE-M, 2 = NB-IoT
RTC_DATA_ATTR int mislukt = 0;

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
float meetMm() {   // de middelste van hooguit 9 metingen, zodat een uitschieter niet meetelt
  int goed[9], n = 0;
  for (int i = 0; i < 15 && n < 9; i++) {
    int mm = oog.readRangeSingleMillimeters();
    if (!oog.timeoutOccurred() && mm > 0 && mm < 2000) goed[n++] = mm;
  }
  if (n < 3) return NAN;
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
    if (PPP.attached()) { Serial.printf(" gevonden, signaal %d\\n", PPP.RSSI()); netwerk = soort; return true; }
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
  PPP.setPins(5, 4);
  PPP.sendAtBurst(true);
  if (!PPP.begin(PPP_MODEM_SIM7070)) { Serial.println("Simkaart of radio reageert niet. Zit de kaart er goed in?"); return false; }
  unsigned long wacht = eersteKeer ? 300000 : 120000;   // de allereerste keer kan lang duren
  int eerst = netwerk;
  if (!zoekNetwerk(eerst, wacht) && !zoekNetwerk(3 - eerst, wacht)) return false;
  PPP.mode(ESP_MODEM_MODE_DATA);
  if (!PPP.waitStatusBits(ESP_NETIF_HAS_IP_BIT, 60000)) { Serial.println("Wel netwerk, geen internet. Staat de simkaart aan bij 1NCE?"); return false; }
  return true;
}
void verbreek() {
  if (PPP.started()) { PPP.mode(ESP_MODEM_MODE_COMMAND); PPP.cmd("AT+CPOWD=1", 5000); delay(2000); PPP.end(); }
  accu.disableDC3();
}
int verstuur(const String& tekst) {
  HTTPClient http;
  http.useBuiltinCACertBundle();   // controleert of het echt BOR-IoT is
  http.setConnectTimeout(30000); http.setTimeout(30000);
  if (!http.begin(ADRES)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", code);
  int antwoord = http.POST(tekst);
  if (antwoord == 200) {
    String t = http.getString(); int i = t.indexOf("\\"every_h\\":");
    if (i >= 0) elkeUur = constrain(t.substring(i + 10).toInt(), 1, 24);
  }
  http.end();
  return antwoord;
}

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

  String tekst = "{";
  if (accu.isBatteryConnect() && accu.getBatteryPercent() >= 0) tekst += "\\"battery\\":" + String(accu.getBatteryPercent());
  if (!isnan(mm)) tekst += String(tekst.length() > 1 ? "," : "") + "\\"distance_mm\\":" + String(mm, 0);
  tekst += "}";

  int antwoord = -1;
  if (verbind(!wakker)) {
    antwoord = verstuur(tekst);
    // Nog niet gekoppeld: tien minuten wachten tot iemand de code in de app invult.
    for (unsigned long start = millis(); !wakker && antwoord != 200 && millis() - start < 600000; ) {
      if (antwoord == 401) { toonCode(); Serial.println("Vul deze code in bij BOR-IoT. Ik probeer het over 20 seconden opnieuw."); }
      else Serial.printf("Versturen mislukt (%d), ik probeer het opnieuw\\n", antwoord);
      delay(20000);
      antwoord = verstuur(tekst);
    }
  }
  verbreek();
  if (antwoord == 200) { mislukt = 0; Serial.println("Gelukt: de meting staat in BOR-IoT"); slaap(elkeUur * 60); }
  slaap(++mislukt <= 12 ? 60 : 240);   // mislukt: elk uur, na een halve dag spaarzamer
}

void loop() {}
`;
