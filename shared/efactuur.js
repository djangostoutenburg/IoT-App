// De e-factuur: dezelfde factuur als bestand dat de computer van de klant inleest. Vorm: UBL 2.1 volgens Peppol BIS Billing 3.0, zoals gemeentes en het Rijk vragen.
// Dit bestand maakt alleen het bestand. Versturen via het Peppol-netwerk loopt via een aansluiting (access point) en zit er niet in.
import { totaal } from './factuur.js';
import { KOR } from './factuurpdf.js';

/** Waaraan de computer een organisatie herkent. De codes komen uit de vaste lijst van Peppol. */
export const NUMMERS = { '0190': ['OIN', 20, 'Overheid: 20 cijfers'], '0106': ['KvK-nummer', 8, 'Bedrijf: 8 cijfers'] };
const need = (goed, msg) => { if (!goed) throw new Error(msg); };
const BTWNR = /^[A-Z]{2}[0-9A-Z]{2,12}$/, kaal = v => String(v ?? '').replace(/[\s.-]/g, '').toUpperCase();
/** Splitst '1234 AB Plaats'. */
export const postcode = v => { const m = /^\s*(\d{4})\s?([a-z]{2})[\s,]+(\S.*)$/i.exec(v ?? ''); return m && { code: `${m[1]} ${m[2].toUpperCase()}`, plaats: m[3].trim() }; };
/** Wat er bij een bedrijf is ingevuld voor de e-factuur, of null als die uit staat. */
export function eVan(b, { kenmerk, plaats }) {
  if (b?.aan !== true) return null; const soort = Object.hasOwn(NUMMERS, b.soort ?? '') ? b.soort : '0190', nr = kaal(b.nr), btwnr = kaal(b.btwnr), [naam, lang] = NUMMERS[soort];
  need(/^\d+$/.test(nr) && nr.length === lang, `Voor een e-factuur is het ${naam} van de klant nodig: ${lang} cijfers`); need(!btwnr || BTWNR.test(btwnr), 'Het btw-nummer van de klant klopt niet');
  need(String(kenmerk ?? '').trim(), 'Vul bij een e-factuur ook het kenmerk in. Dat is het inkoop- of ordernummer dat de klant je geeft.'); need(postcode(plaats), 'Schrijf de plaats bij een e-factuur als 1234 AB Plaats'); return { soort, nr, btwnr };
}
/** Wat er bij jouw eigen gegevens nog mist voor een e-factuur. */
export const eMist = g => [[/^\d{8}$/.test(kaal(g.kvk)), 'je KvK-nummer van 8 cijfers'], [BTWNR.test(kaal(g.btwnr)), 'je btw-nummer'], [!!postcode(g.plaats), 'je plaats als 1234 AB Plaats']].filter(([ja]) => !ja).map(([, n]) => n);
export const kanE = f => !!f.aan.e && !!f.kenmerk && !eMist(f.van).length && !!postcode(f.aan.plaats);

const veilig = v => String(v).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** t('cbc:ID', 'x', { schemeID }) of met een lijst stukken erin. Wat leeg is, valt weg: een leeg vak is in dit bestand fout. */
const t = (n, in_, at = {}) => { const s = Array.isArray(in_) ? in_.filter(Boolean).join('') : in_ === '' || in_ == null ? '' : veilig(in_); return s && `<${n}${Object.entries(at).map(([k, v]) => ` ${k}="${veilig(v)}"`).join('')}>${s}</${n}>`; };
const geld = (n, c) => t(n, (c / 100).toFixed(2), { currencyID: 'EUR' });
const btwBij = (n, f, reden) => t(n, [t('cbc:ID', f.btw ? 'S' : 'E'), t('cbc:Percent', String(f.btw)), reden && !f.btw && t('cbc:TaxExemptionReason', KOR), t('cac:TaxScheme', [t('cbc:ID', 'VAT')])]);
function partij(n, { schema, nr, naam, adres, plaats, btwnr, contact }) {
  const p = postcode(plaats);
  return t(n, [t('cac:Party', [t('cbc:EndpointID', nr, { schemeID: schema }), t('cac:PartyName', [t('cbc:Name', naam)]), t('cac:PostalAddress', [t('cbc:StreetName', adres), t('cbc:CityName', p.plaats), t('cbc:PostalZone', p.code), t('cac:Country', [t('cbc:IdentificationCode', 'NL')])]),
    btwnr && t('cac:PartyTaxScheme', [t('cbc:CompanyID', btwnr), t('cac:TaxScheme', [t('cbc:ID', 'VAT')])]), t('cac:PartyLegalEntity', [t('cbc:RegistrationName', naam), t('cbc:CompanyID', nr, { schemeID: schema })]), contact])]);
}
/** Het bestand zelf. Bij een creditfactuur staan de bedragen als gewone getallen: dat het geld terugkomt, zit al in de soort. */
export function efactuur(f) {
  need(kanE(f), 'Voor een e-factuur missen nog gegevens'); const credit = f.soort === 'credit', keer = credit ? -1 : 1, som = totaal(f), ex = som.ex * keer, btw = som.btw * keer, tot = som.in * keer, v = f.van, a = f.aan, wortel = credit ? 'CreditNote' : 'Invoice';
  const regel = (r, i) => { const c = r.bedrag * keer; return t(`cac:${wortel}Line`, [t('cbc:ID', String(i + 1)), t(credit ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity', c < 0 ? '-1' : '1', { unitCode: 'C62' }), geld('cbc:LineExtensionAmount', c), t('cac:Item', [t('cbc:Name', r.tekst), btwBij('cac:ClassifiedTaxCategory', f)]), t('cac:Price', [geld('cbc:PriceAmount', Math.abs(c))])]); };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${wortel} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${wortel}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">` + [
    t('cbc:CustomizationID', 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0'), t('cbc:ProfileID', 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0'), t('cbc:ID', f.nr), t('cbc:IssueDate', f.dag), !credit && t('cbc:DueDate', f.verval),
    t(credit ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', credit ? '381' : '380'), t('cbc:DocumentCurrencyCode', 'EUR'), t('cbc:BuyerReference', f.kenmerk), !f.los && t('cac:InvoicePeriod', [t('cbc:StartDate', f.periode.van), t('cbc:EndDate', f.periode.tot)]), credit && t('cac:BillingReference', [t('cac:InvoiceDocumentReference', [t('cbc:ID', f.bij)])]),
    partij('cac:AccountingSupplierParty', { ...v, schema: '0106', nr: kaal(v.kvk), btwnr: kaal(v.btwnr), contact: (v.tel || v.email) && t('cac:Contact', [t('cbc:Telephone', v.tel), t('cbc:ElectronicMail', v.email)]) }),
    partij('cac:AccountingCustomerParty', { ...a, schema: a.e.soort, nr: a.e.nr, btwnr: a.e.btwnr, contact: a.tav && t('cac:Contact', [t('cbc:Name', a.tav)]) }),
    t('cac:PaymentMeans', [t('cbc:PaymentMeansCode', '58'), t('cbc:PaymentID', f.nr), t('cac:PayeeFinancialAccount', [t('cbc:ID', v.iban), t('cbc:Name', v.naam)])]),
    t('cac:TaxTotal', [geld('cbc:TaxAmount', btw), t('cac:TaxSubtotal', [geld('cbc:TaxableAmount', ex), geld('cbc:TaxAmount', btw), btwBij('cac:TaxCategory', f, true)])]),
    t('cac:LegalMonetaryTotal', [geld('cbc:LineExtensionAmount', ex), geld('cbc:TaxExclusiveAmount', ex), geld('cbc:TaxInclusiveAmount', tot), geld('cbc:PayableAmount', tot)]), ...f.regels.map(regel)].filter(Boolean).join('') + `</${wortel}>\n`;
}
export const eNaam = f => `e-factuur-${f.nr}.xml`;
