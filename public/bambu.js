// Maakt van het 3D-plaatje een project voor Bambu Studio: twee kleuren en een pauze voor de NFC-tag. Een STL kan dat niet, daar zit alleen de vorm in.
// Bambu Studio neemt een pauze alleen over uit een project met een printer erin. Van elke instelling staat hier alleen de naam: de waarden pakt Bambu Studio uit de eigen, actuele instellingen.
import { MAAT } from './plaat3d.js';

const X = 'X1C', NA = ' 0.4 nozzle';
/** Per printer: de naam, het bed in mm, de plek van het afveegtorentje, hoeveel plaatjes er naast en achter elkaar passen, de naam van het printprofiel en de filamenten zoals Bambu Studio ze noemt. */
export const PRINTERS = {
  a1mini: { naam: 'A1 mini', bed: [180, 180], toren: [15, 141], raster: [3, 2], profiel: 'A1M', pla: 'A1M', petg: 'A1M' + NA },
  a1: { naam: 'A1', bed: [256, 256], toren: [15, 217], raster: [4, 3], profiel: 'A1', pla: 'A1', petg: 'A1' },
  p1s: { naam: 'P1S', bed: [256, 256], toren: [165, 217], raster: [4, 3], profiel: X, pla: 'P1S' + NA, petg: X, asa: X + NA },
  p2s: { naam: 'P2S', bed: [256, 256], toren: [165, 217], raster: [4, 3], profiel: 'P2S', pla: 'P2S', petg: 'P2S' + NA, asa: 'P2S' + NA },
  x1c: { naam: 'X1 Carbon', bed: [256, 256], toren: [165, 217], raster: [4, 3], profiel: X, pla: X, petg: X, asa: X + NA },
  h2s: { naam: 'H2S', bed: [340, 320], toren: [165, 281], raster: [6, 4], profiel: 'H2S', pla: 'H2S', petg: 'H2S', asa: 'H2S' },
};
/** Voor andere printers (STL): alleen de maat van de printplaat telt. */
export const PLATEN = { klein: { naam: '18 bij 18 cm', bed: [180, 180], raster: [3, 2] }, gewoon: { naam: '22 bij 22 cm of groter', bed: [220, 220], raster: [4, 3] }, groot: { naam: '30 bij 30 cm of groter', bed: [300, 300], raster: [5, 4] } };
const bedVan = k => PRINTERS[k] ?? PLATEN[k];
export const STOF = { petg: 'PETG', asa: 'ASA', pla: 'PLA' };
const FILAMENT = { petg: 'Bambu PETG Basic', asa: 'Bambu ASA', pla: 'Bambu PLA Basic' }, KLEUR = ['#FFFFFF', '#161616'], LAAG = .2;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function pers(b) { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; } } // een oude telefoon: dan zonder inpakken
async function zip(bestanden) {
  const uit = [], lijst = []; let plek = 0;
  for (const [naam, tekst] of bestanden) {
    const n = new TextEncoder().encode(naam), b = new TextEncoder().encode(tekst), klein = await pers(b), d = klein ?? b, k = new DataView(new ArrayBuffer(26));
    [[0, 20], [4, klein ? 8 : 0], [8, 33], [22, n.length]].forEach(([o, v]) => k.setUint16(o, v, true)); [[10, crc(b)], [14, d.length], [18, b.length]].forEach(([o, v]) => k.setUint32(o, v, true)); const kop = new Uint8Array(k.buffer);
    const eind = new DataView(new ArrayBuffer(14)); eind.setUint32(10, plek, true); lijst.push(Uint8Array.of(80, 75, 1, 2, 20, 0), kop, new Uint8Array(eind.buffer), n);
    uit.push(Uint8Array.of(80, 75, 3, 4), kop, n, d); plek += 30 + n.length + d.length;
  }
  const lang = lijst.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, bestanden.length, true); e.setUint16(10, bestanden.length, true); e.setUint32(12, lang, true); e.setUint32(16, plek, true);
  return new Blob([...uit, ...lijst, new Uint8Array(e.buffer)], { type: 'model/3mf' });
}
/** De instellingen: welke printer, welk profiel en welke filamenten. Een lege lijst bij different_settings_to_system betekent: alles zoals het standaard is. */
export function instellingen(printer, stof, ams) {
  const p = PRINTERS[printer], n = ams ? 2 : 1, elk = f => Array.from({ length: n }, (_, i) => f(i)); if (!p?.[stof]) throw new Error('Dit materiaal kan niet op deze printer');
  return { name: 'project_settings', from: 'project', version: '02.05.00.66', printer_technology: 'FFF', printer_model: `Bambu Lab ${p.naam}`, printer_settings_id: `Bambu Lab ${p.naam}${NA}`, print_settings_id: `0.20mm Standard @BBL ${p.profiel}`,
    filament_settings_id: elk(() => `${FILAMENT[stof]} @BBL ${p[stof]}`), filament_colour: elk(i => KLEUR[i]), filament_type: elk(() => STOF[stof]), filament_diameter: elk(() => '1.75'), filament_self_index: elk(i => `${i + 1}`), filament_extruder_variant: elk(() => 'Direct Drive Standard'), filament_map: elk(() => '1'), filament_map_mode: 'Auto For Flush',
    nozzle_diameter: ['0.4'], curr_bed_type: 'Textured PEI Plate', layer_height: '0.2', flush_multiplier: ['1'], flush_volumes_matrix: Array.from({ length: n * n }, (_, i) => i % (n + 1) ? '280' : '0'), flush_volumes_vector: elk(() => 0).flatMap(() => ['140', '140']), wipe_tower_x: [`${p.toren[0]}`], wipe_tower_y: [`${p.toren[1]}`],
    inherits_group: Array(n + 2).fill(''), different_settings_to_system: Array(n + 2).fill('') };
}
const TUSSEN = 4, xml = t => String(t).replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** Zoveel plaatjes passen er op één printplaat. */
export const past = printer => { const [k, r] = bedVan(printer).raster; return k * r; };
/** De hoek linksvoor van elk plaatje, het midden van het bed eerst. Achterop blijft plek voor het afveegtorentje. Eén plaatje ligt precies in het midden. */
export function plekken(printer, n) {
  const { bed: [b, h], raster: [k, r] } = bedVan(printer), x0 = (b - k * MAAT.b - (k - 1) * TUSSEN) / 2; if (n > k * r) throw new Error(`Er passen ${k * r} plaatjes op deze printer`); if (n === 1) return [[(b - MAAT.b) / 2, (h - MAAT.h) / 2]];
  const ver = ([x, y]) => Math.hypot(x + MAAT.b / 2 - b / 2, y + MAAT.h / 2 - h / 2); return Array.from({ length: k * r }, (_, i) => [x0 + i % k * (MAAT.b + TUSSEN), 4 + Math.floor(i / k) * (MAAT.h + TUSSEN)]).sort((p, q) => ver(p) - ver(q)).slice(0, n);
}
/** Het project, met een lijst van plaatjes en de naam van hun asset. Met AMS wisselt de printer zelf van kleur en stopt hij één keer, voor de tag. Zonder AMS stopt hij nog een keer, voor het zwart. */
export function bambu(lijst, { printer, stof, ams }) {
  const inst = instellingen(printer, stof, ams), plek = plekken(printer, lijst.length), { stop, wissel } = lijst[0], delen = lijst.map((p, i) => ({ ...p, w: i * 3 + 1, z: i * 3 + 2, id: i * 3 + 3, naam: xml(p.naam ?? 'Plaatje') })), kop = '<?xml version="1.0" encoding="UTF-8"?>\n', hoog = z => (z + LAAG).toFixed(1);
  const net = (id, m) => `<object id="${id}" type="model"><mesh><vertices>${m.p.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles>${m.d.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object>`;
  const meta = (k, v) => `<metadata key="${k}" value="${v}"/>`, deel = (id, naam, nr) => `<part id="${id}" subtype="normal_part">${meta('name', naam)}${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}${meta('extruder', nr)}</part>`;
  const pauze = (z, tekst) => `<layer top_z="${hoog(z)}" type="1" extruder="1" color="" extra="${tekst}" gcode="M400 U1"/>`; // 1 is een pauze. Hij komt voor het begin van de laag met deze bovenkant
  return zip([['[Content_Types].xml', `${kop}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`],
    ['_rels/.rels', `${kop}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`],
    ['3D/3dmodel.model', `${kop}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="Application">BambuStudio-${inst.version}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${delen.map(d => `${net(d.w, d.wit)}${net(d.z, d.zwart)}<object id="${d.id}" type="model"><components><component objectid="${d.w}"/><component objectid="${d.z}"/></components></object>`).join('')}</resources><build>${delen.map((d, i) => `<item objectid="${d.id}" transform="1 0 0 0 1 0 0 0 1 ${plek[i].join(' ')} 0"/>`).join('')}</build></model>`],
    ['Metadata/project_settings.config', JSON.stringify(inst, null, 1)],
    ['Metadata/model_settings.config', `${kop}<config>${delen.map(d => `<object id="${d.id}">${meta('name', d.naam)}${meta('extruder', 1)}${deel(d.w, 'Wit', 1)}${deel(d.z, 'Zwart', ams ? 2 : 1)}</object>`).join('')}<plate>${meta('plater_id', 1)}${meta('plater_name', '')}${meta('locked', 'false')}${delen.map((d, i) => `<model_instance>${meta('object_id', d.id)}${meta('instance_id', 0)}${meta('identify_id', i + 1)}</model_instance>`).join('')}</plate></config>`],
    ['Metadata/custom_gcode_per_layer.xml', `${kop}<custom_gcodes_per_layer><plate><plate_info id="1"/>${pauze(stop, 'NFC-tag erin')}${ams ? '' : pauze(wissel, 'Wissel naar zwart')}<mode value="${ams ? 'MultiExtruder' : 'SingleExtruder'}"/></plate></custom_gcodes_per_layer>`]]);
}
