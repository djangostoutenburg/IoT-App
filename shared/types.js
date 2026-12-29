// Eén bron voor server en browser: welke assets er in de buitenruimte staan, wat eraan moet gebeuren en wat we meten.
export const METRICS = {
  fill:        { label: 'Vulgraad', unit: '%', min: 0, max: 100, digits: 0 },
  soil:        { label: 'Bodemvocht', unit: '%', min: 0, max: 100, digits: 0 },
  temperature: { label: 'Temperatuur', unit: '°C', min: -50, max: 90, digits: 1 },
  humidity:    { label: 'Luchtvochtigheid', unit: '%', min: 0, max: 100, digits: 0 },
  pm25:        { label: 'Fijnstof PM2.5', unit: 'µg/m³', min: 0, max: 1000, digits: 1 },
  co2:         { label: 'CO₂', unit: 'ppm', min: 0, max: 10000, digits: 0 },
  noise:       { label: 'Geluid', unit: 'dB', min: 0, max: 140, digits: 0 },
  level:       { label: 'Waterstand', unit: 'cm', min: -500, max: 1000, digits: 0 },
  power:       { label: 'Vermogen', unit: 'kW', min: 0, max: 5000, digits: 1 },
  battery:     { label: 'Batterij', unit: '%', min: 0, max: 100, digits: 0 },
  beurt:       { label: 'Tijd sinds de laatste beurt', unit: '%', min: 0, max: 100, digits: 0 },
};

const lowBattery = { metric: 'battery', op: '<', value: 15, severity: 'warn' };
/** Wat er aan een asset moet gebeuren: [wat er op de planning staat, wat je aantikt als het klaar is, hoe je het vraagt]. */
export const TAKEN = {
  controle: ['Controle', 'Gecontroleerd', 'Heb je hem gecontroleerd?'],
  water: ['Water geven', 'Water gegeven', 'Heb je water gegeven?'],
  legen: ['Legen', 'Geleegd', 'Heb je hem geleegd?'],
  schoon: ['Schoonmaken', 'Schoongemaakt', 'Heb je hem schoongemaakt?'],
  snoeien: ['Snoeien', 'Gesnoeid', 'Heb je gesnoeid?'],
  maaien: ['Maaien', 'Gemaaid', 'Heb je gemaaid?'],
  onderhoud: ['Onderhoud', 'Onderhoud gedaan', 'Heb je het onderhoud gedaan?'],
  vullen: ['Bijvullen', 'Bijgevuld', 'Heb je hem bijgevuld?'],
  geen: ['Alleen bijhouden', 'Bezocht', 'Ben je langs geweest?'],
};
export const GROEPEN = { afval: 'Afval', groen: 'Groen', spelen: 'Spelen en sport', rust: 'Zitten en verblijven', weg: 'Weg en verkeer', water: 'Water en riool', rest: 'Overig' };
// Een asset zonder sensor: hoe hij heet, wat er standaard aan moet gebeuren en om de hoeveel dagen. Dat is per asset aan te passen.
const asset = (groep, label, plural, taak, dagen, extra) => ({ groep, label, plural, taak, dagen, primary: 'beurt', scale: [0, 100], metrics: ['beurt'], rules: [], ...extra });
// scale: bereik van de peilschaal in beeld
export const TYPES = {
  bin: {
    groep: 'afval', label: 'Prullenbak', plural: 'Prullenbakken', primary: 'fill', scale: [0, 100],
    metrics: ['fill', 'temperature', 'battery'], bad: 'vol', visit: 'Geleegd',
    hint: 'Vulgraadsensor in het deksel, meet hoe vol de bak zit',
    rules: [{ metric: 'fill', op: '>', value: 70, severity: 'warn' }, { metric: 'fill', op: '>', value: 85, severity: 'crit' },
            { metric: 'temperature', op: '>', value: 60, severity: 'crit' }, lowBattery],
  },
  tree: {
    groep: 'groen', taak: 'water', dagen: 7, merk: 'Boomsoort', label: 'Boom', plural: 'Bomen', primary: 'soil', scale: [0, 60], bad: 'te droog', visit: 'Water gegeven', waters: true,
    metrics: ['soil', 'temperature', 'battery'],
    hint: 'Bodemvochtsensor bij nieuwe aanplant, eventueel met waterklep',
    rules: [{ metric: 'soil', op: '<', value: 22, severity: 'warn' }, { metric: 'soil', op: '<', value: 15, severity: 'crit' }, lowBattery],
  },
  container: asset('afval', 'Ondergrondse container', 'Ondergrondse containers', 'legen', 7),
  hond: asset('afval', 'Hondenpoepbak', 'Hondenpoepbakken', 'legen', 7),
  plantvak: asset('groen', 'Plantvak', 'Plantvakken', 'onderhoud', 30, { merk: 'Beplanting' }),
  haag: asset('groen', 'Haag', 'Hagen', 'snoeien', 182, { merk: 'Soort haag' }),
  gras: asset('groen', 'Grasveld', 'Grasvelden', 'maaien', 14, { merk: 'Soort gras' }),
  bloembak: asset('groen', 'Bloembak', 'Bloembakken', 'water', 3, { merk: 'Beplanting' }),
  speeltoestel: asset('spelen', 'Speeltoestel', 'Speeltoestellen', 'controle', 30),
  zandbak: asset('spelen', 'Zandbak', 'Zandbakken', 'controle', 30),
  sport: asset('spelen', 'Sporttoestel', 'Sporttoestellen', 'controle', 91),
  veld: asset('spelen', 'Sportveld', 'Sportvelden', 'controle', 30),
  bank: asset('rust', 'Bank', 'Banken', 'controle', 182),
  picknick: asset('rust', 'Picknicktafel', 'Picknicktafels', 'controle', 182),
  fontein: asset('rust', 'Watertappunt', 'Watertappunten', 'controle', 30),
  toilet: asset('rust', 'Openbaar toilet', 'Openbare toiletten', 'schoon', 1),
  kunst: asset('rust', 'Kunstwerk', 'Kunstwerken', 'controle', 365),
  info: asset('rust', 'Informatiebord', 'Informatieborden', 'controle', 182),
  licht: asset('weg', 'Lichtmast', 'Lichtmasten', 'controle', 365),
  verkeersbord: asset('weg', 'Verkeersbord', 'Verkeersborden', 'controle', 365),
  verkeerslicht: asset('weg', 'Verkeerslicht', 'Verkeerslichten', 'controle', 182),
  paal: asset('weg', 'Paal', 'Palen', 'controle', 365),
  hek: asset('weg', 'Hek', 'Hekken', 'controle', 365),
  fiets: asset('weg', 'Fietsenrek', 'Fietsenrekken', 'controle', 182),
  abri: asset('weg', 'Bushalte', 'Bushaltes', 'schoon', 14),
  laadpaal: asset('weg', 'Laadpaal', 'Laadpalen', 'controle', 91),
  pad: asset('weg', 'Pad of stoep', 'Paden en stoepen', 'controle', 182),
  strooi: asset('weg', 'Strooizoutbak', 'Strooizoutbakken', 'vullen', 182),
  put: asset('water', 'Straatkolk', 'Straatkolken', 'schoon', 365),
  brug: asset('water', 'Brug', 'Bruggen', 'controle', 365),
  vijver: asset('water', 'Vijver of sloot', 'Vijvers en sloten', 'controle', 91),
  brandkraan: asset('water', 'Brandkraan', 'Brandkranen', 'controle', 365),
  aed: asset('rest', 'AED', 'AED’s', 'controle', 30),
  overig: asset('rest', 'Iets anders', 'Overige assets', 'controle', 182),
  climate: {
    label: 'Temperatuurpunt', plural: 'Temperatuur', primary: 'temperature', scale: [-10, 40],
    metrics: ['temperature', 'humidity', 'battery'],
    hint: 'Temperatuur en luchtvochtigheid op straat, in een kas of pand',
    rules: [{ metric: 'temperature', op: '>', value: 30, severity: 'warn' }, { metric: 'temperature', op: '>', value: 35, severity: 'crit' },
            { metric: 'temperature', op: '<', value: 1, severity: 'warn' }, lowBattery],
  },
  air: {
    label: 'Luchtkwaliteit', plural: 'Lucht', primary: 'pm25', scale: [0, 60],
    metrics: ['pm25', 'co2', 'noise', 'battery'],
    hint: 'Fijnstof, CO₂ en geluid',
    rules: [{ metric: 'pm25', op: '>', value: 25, severity: 'warn' }, { metric: 'pm25', op: '>', value: 50, severity: 'crit' },
            { metric: 'co2', op: '>', value: 1200, severity: 'warn' }, lowBattery],
  },
  water: {
    label: 'Waterpeil', plural: 'Water', primary: 'level', scale: [0, 200],
    metrics: ['level', 'temperature', 'battery'],
    hint: 'Waterstand in gracht, put of kelder',
    rules: [{ metric: 'level', op: '>', value: 120, severity: 'warn' }, { metric: 'level', op: '>', value: 160, severity: 'crit' }, lowBattery],
  },
  energy: {
    label: 'Energiemeter', plural: 'Energie', primary: 'power', scale: [0, 50],
    metrics: ['power'],
    hint: 'Verbruik van een pand, laadpaal of pomp',
    rules: [{ metric: 'power', op: '>', value: 40, severity: 'warn' }],
  },
};

/** Wat iemand zelf kan plaatsen; de rest zijn meetpunten van sensoren. */
/** Krijgt deze soort een QR-sticker en NFC-tag? Een grasveld niet: daar kun je niets op plakken. */
export const heeftCode = type => isAsset(type) && type !== 'gras';
export const isAsset = type => Object.hasOwn(TYPES, type ?? '') && !!TYPES[type].groep;

export const PLANS = {
  proef: { label: 'Proef', devices: 50, projects: 2 },
  team: { label: 'Team', devices: 500, projects: 25 },
  stad: { label: 'Stad', devices: 5000, projects: 500 },
};

/** Zoom waarmee de kaart van een project opent; null is automatisch. */
export const kaartZoom = z => Number.isInteger(z) && z >= 8 && z <= 19 ? z : null;
export const KINDS = { gemeente: 'Gemeente', project: 'Project', wijk: 'Wijk', park: 'Park', terrein: 'Bedrijventerrein' };

export const ROLES = { kijker: 0, medewerker: 1, beheerder: 2 };

export const fmt = (metric, v) => v == null ? '–'
  : `${v.toLocaleString('nl-NL', { maximumFractionDigits: METRICS[metric].digits })}${METRICS[metric].unit === '%' ? '%' : ' ' + METRICS[metric].unit}`;

// Openbare waterstanden staan in cm NAP en verschillen per plek; daar zeggen algemene grenzen niets.
export const rulesFor = (rules, type, config, metric) => rules.filter(r => r.type === type && r.enabled && (!metric || r.metric === metric) && !(config?.public && type === 'water'));

export const violates = (rule, v) => rule.op === '>' ? v >= rule.value : v <= rule.value;
