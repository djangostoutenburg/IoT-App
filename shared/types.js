// Eén bron voor server en browser: wat we meten en welke apparaten er zijn.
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
};

const lowBattery = { metric: 'battery', op: '<', value: 15, severity: 'warn' };
// scale: bereik van de peilschaal in beeld
export const TYPES = {
  bin: {
    label: 'Prullenbak', plural: 'Prullenbakken', primary: 'fill', scale: [0, 100],
    metrics: ['fill', 'temperature', 'battery'], bad: 'vol', visit: 'Geleegd',
    hint: 'Vulgraadsensor in het deksel, meet hoe vol de bak zit',
    rules: [{ metric: 'fill', op: '>', value: 70, severity: 'warn' }, { metric: 'fill', op: '>', value: 85, severity: 'crit' },
            { metric: 'temperature', op: '>', value: 60, severity: 'crit' }, lowBattery],
  },
  tree: {
    label: 'Boom', plural: 'Bomen', primary: 'soil', scale: [0, 60], bad: 'te droog', visit: 'Water gegeven', waters: true,
    metrics: ['soil', 'temperature', 'battery'],
    hint: 'Bodemvochtsensor bij nieuwe aanplant, eventueel met waterklep',
    rules: [{ metric: 'soil', op: '<', value: 22, severity: 'warn' }, { metric: 'soil', op: '<', value: 15, severity: 'crit' }, lowBattery],
  },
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

export const PLANS = {
  proef: { label: 'Proef', devices: 10, projects: 2 },
  team: { label: 'Team', devices: 100, projects: 25 },
  stad: { label: 'Stad', devices: 2000, projects: 500 },
};

export const KINDS = { gemeente: 'Gemeente', project: 'Project', wijk: 'Wijk', park: 'Park', terrein: 'Bedrijventerrein' };

export const ROLES = { kijker: 0, medewerker: 1, beheerder: 2 };

export const fmt = (metric, v) => v == null ? '–'
  : `${v.toLocaleString('nl-NL', { maximumFractionDigits: METRICS[metric].digits })}${METRICS[metric].unit === '%' ? '%' : ' ' + METRICS[metric].unit}`;

// Openbare waterstanden staan in cm NAP en verschillen per plek; daar zeggen algemene grenzen niets.
export const rulesFor = (rules, type, config, metric) => rules.filter(r => r.type === type && r.enabled && (!metric || r.metric === metric) && !(config?.public && type === 'water'));

export const violates = (rule, v) => rule.op === '>' ? v >= rule.value : v <= rule.value;
