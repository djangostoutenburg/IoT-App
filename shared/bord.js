// Maakt het programma voor een zelfgebouwde sensor: LilyGO T-SIM7080G (ESP32-S3 met modem) en, bij een prullenbak, een A02YYUW.
// Aansluitingen volgen het schema van de fabrikant. Gecontroleerd met de ESP32-kern 4.0.0 voor Arduino.
export const LINKS = { sim: 'Simkaart', wifi: 'Wifi', lora: 'LoRaWAN' };
export const APN = /^[A-Za-z0-9._-]{1,63}$/, ICCID = /^\d{18,22}$/;

/** Houdt alleen geldige verbindingsgegevens over; gebruikt door de server. */
export function linkConf(c, need) {
  if (c.conn === undefined) return {};
  need(Object.hasOwn(LINKS, c.conn), 'Kies simkaart, wifi of LoRaWAN');
  if (c.conn === 'lora') return { conn: 'lora' };
  const every = Number(c.every_h ?? 4), out = { conn: c.conn, every_h: every };
  need(Number.isInteger(every) && every >= 1 && every <= 24, 'Kies een meting om de 1 tot 24 uur');
  if (c.conn === 'sim') {
    const apn = String(c.apn ?? '').trim(), sim = String(c.iccid ?? '').replace(/[\s-]/g, '');
    need(!apn || APN.test(apn), 'De APN klopt niet: alleen letters, cijfers, punten en streepjes');
    need(!sim || ICCID.test(sim), 'Een simkaartnummer bestaat uit 18 tot 22 cijfers');
    Object.assign(out, { apn, iccid: sim });
  }
  return out;
}
/** Een gemiste meting mag: pas na twee keer niets horen volgt een melding. */
export const offlineAfter = c => c.conn && c.conn !== 'lora' ? Math.max(6, (c.every_h ?? 4) * 2 + 1) : 6;

const c = s => '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?') + '"';

const BIN = `// Afstandssensor A02YYUW: stuurt steeds 4 bytes, FF hoog laag controle, in millimeters.
float meetAfstand() {
  Serial2.begin(9600, SERIAL_8N1, SENSOR_PIN, -1);
  float goed[9]; int n = 0;
  for (unsigned long start = millis(); n < 9 && millis() - start < 6000;) {
    if (Serial2.available() < 4) { delay(5); continue; }
    if (Serial2.peek() != 0xFF) { Serial2.read(); continue; }
    uint8_t b[4]; Serial2.readBytes(b, 4);
    if (((b[0] + b[1] + b[2]) & 0xFF) != b[3]) continue;
    float cm = (b[1] * 256 + b[2]) / 10.0;
    if (cm <= 450) goed[n++] = max(cm, 3.0f);   // dichterbij dan 3 cm kan hij niet meten: dan is de bak vol
  }
  Serial2.end();
  if (n < 3) return NAN;
  std::sort(goed, goed + n);
  return goed[n / 2];   // de middelste, dan telt een uitschieter niet mee
}

String meting() {
  float cm = meetAfstand();
  if (isnan(cm)) { Serial.println("Geen afstand gemeten: controleer de draden van de sensor"); return ""; }
  return "\\"distance_cm\\":" + String(cm, 1);
}`;
const OTHER = m => `// Lees hier je eigen sensor uit en geef de waarde terug. Zolang er NAN staat, wordt er geen waarde verstuurd.
float leesSensor() {
  return NAN;
}

String meting() {
  float waarde = leesSensor();
  if (isnan(waarde)) { Serial.println("Vul eerst leesSensor() in voor jouw sensor"); return ""; }
  return "\\"${m}\\":" + String(waarde, 2);
}`;

const SIM = o => `const char* APN     = ${c(o.apn)};   // krijg je van de provider van je simkaart
const char* SIM_PIN = "";   // alleen invullen als je simkaart een pincode heeft

bool verbind() {
  // De modem begint altijd uit, zodat hij na elke slaap op dezelfde manier start.
  pinMode(41, OUTPUT); pinMode(42, OUTPUT); digitalWrite(42, LOW);
  digitalWrite(41, LOW); delay(100); digitalWrite(41, HIGH); delay(1100); digitalWrite(41, LOW);
  delay(5000);
  PPP.setApn(APN);
  if (strlen(SIM_PIN)) PPP.setPin(SIM_PIN);
  PPP.setPins(5, 4);
  PPP.sendAtBurst(true);
  if (!PPP.begin(PPP_MODEM_SIM7070)) { Serial.println("Modem of simkaart reageert niet"); return false; }
  PPP.cmd("AT+CFUN=0", 10000);
  PPP.cmd("AT+CNMP=38", 5000);   // alleen LTE
  PPP.cmd("AT+CMNB=1", 5000);    // LTE-M
  PPP.cmd(String("AT+CGDCONT=1,\\"IP\\",\\"") + APN + "\\"", 5000);
  PPP.cmd("AT+CFUN=1", 10000);
  Serial.print("Zoeken naar netwerk");
  for (unsigned long start = millis(); !PPP.attached(); delay(1000)) {
    if (millis() - start > 180000) { Serial.println(" niet gevonden"); return false; }
    Serial.print(".");
  }
  Serial.printf(" gevonden, signaal %d\\n", PPP.RSSI());
  PPP.mode(ESP_MODEM_MODE_DATA);
  if (!PPP.waitStatusBits(ESP_NETIF_HAS_IP_BIT, 60000)) { Serial.println("Geen internet: klopt de APN?"); return false; }
  return true;
}

void verbreek() {
  if (PPP.started()) { PPP.mode(ESP_MODEM_MODE_COMMAND); PPP.cmd("AT+CPOWD=1", 5000); delay(2000); PPP.end(); }
}`;
const WIFI = `const char* WIFI_NAAM       = "NAAM VAN JE WIFI";
const char* WIFI_WACHTWOORD = "WACHTWOORD";

bool verbind() {
  WiFi.begin(WIFI_NAAM, WIFI_WACHTWOORD);
  for (unsigned long start = millis(); WiFi.status() != WL_CONNECTED; delay(250))
    if (millis() - start > 30000) { Serial.println("Geen wifi"); return false; }
  return true;
}

void verbreek() { WiFi.disconnect(true); }`;

/** o: { link: 'sim'|'wifi', apn, every_h, type, metric, name, key, url } */
export const sketch = o => `// BOR-IoT sensor: ${String(o.name).replace(/[\r\n\\]/g, ' ')}
// Bord: LilyGO T-SIM7080G. Bibliotheek nodig: XPowersLib.
#define XPOWERS_CHIP_AXP2101
#include <XPowersLib.h>
#include <HTTPClient.h>
#include <${o.link === 'sim' ? 'PPP' : 'WiFi'}.h>
#include <algorithm>

const char* ADRES   = ${c(o.url)};
const char* SLEUTEL = ${c(o.key)};
const int ELKE_UUR  = ${Number(o.every_h) || 4};   // om de hoeveel uur hij meet
const int SENSOR_PIN = 18;

XPowersPMU accu;

${o.link === 'sim' ? SIM(o) : WIFI}

${o.type === 'bin' ? BIN : OTHER(o.metric)}

bool verstuur(const String& tekst) {
  HTTPClient http;
  http.useBuiltinCACertBundle();   // controleert of het echt jouw server is
  http.setConnectTimeout(20000); http.setTimeout(20000);
  if (!http.begin(ADRES)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", SLEUTEL);
  int antwoord = http.POST(tekst);
  Serial.printf("Verstuurd: %s, antwoord %d\\n", tekst.c_str(), antwoord);
  http.end();
  return antwoord >= 200 && antwoord < 300;
}

void slaap(int minuten) {
  accu.disableDC5(); accu.disableDC3();   // sensor en modem uit
  Serial.printf("Slapen, %d minuten\\n", minuten); delay(200);
  esp_deep_sleep((uint64_t)minuten * 60000000ULL);
}

void setup() {
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(0);   // niet wachten als er geen computer aan hangt
#endif
  delay(2000);
  if (!accu.begin(Wire, AXP2101_SLAVE_ADDRESS, 15, 7)) {
    Serial.println("Stroomchip niet gevonden"); esp_deep_sleep(3600000000ULL);
  }
  accu.disableTSPinMeasure();                       // anders laadt de batterij niet
  accu.disableDC3(); delay(300);
  accu.setBLDO1Voltage(3300); accu.enableBLDO1();   // nodig om met de modem te praten
  accu.setDC5Voltage(3300); accu.enableDC5();       // stroom voor de sensor
  delay(1000);

  String waarde = meting();
  accu.disableDC5();
  String tekst = "{";
  if (accu.isBatteryConnect()) tekst += "\\"battery\\":" + String(accu.getBatteryPercent());
  if (waarde.length()) tekst += (tekst.length() > 1 ? "," : "") + waarde;
  tekst += "}";
  if (tekst == "{}") slaap(60);

  ${o.link === 'sim' ? 'accu.setDC3Voltage(3000); accu.enableDC3(); delay(300);   // stroom voor de modem\n  ' : ''}bool gelukt = verbind() && verstuur(tekst);
  verbreek();
  slaap(gelukt ? ELKE_UUR * 60 : min(60, ELKE_UUR * 60));   // mislukt? dan over een uur nog eens
}

void loop() {}
`;
