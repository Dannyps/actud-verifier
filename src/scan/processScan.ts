import { ACTUD } from "../ACTUD/ACTUD";
import { ACTUDBody } from "../ACTUD/ACTUDBody";
import { describeInvoice, InvoiceViewModel } from "../ACTUD/view/ACTUD.view";

export type Correction = {
  label: string,
  before: string,
  after: string
};

export type ScanResult = {
  invoice: InvoiceViewModel,
  corrections: Correction[],
  originalCode: string,
  correctedCode: string
};

const portugueseRegions = ["PT", "PT-AC", "PT-MA", "0"];

/** Whether the document has VAT, and all of it is charged at the rates of mainland Portugal. */
function hasOnlyMainlandVat(b: ACTUDBody): boolean {
  const rates = [
    { base: b.Vat1Base, vat: b.Vat1, rate: 0.06 },
    { base: b.Vat2Base, vat: b.Vat2, rate: 0.13 },
    { base: b.Vat3Base, vat: b.Vat3, rate: 0.23 }
  ].map(line => ({ base: line.base || 0, vat: line.vat || 0, rate: line.rate }));
  // The margin allows for rounding, while still telling 23% apart from 22%.
  return rates.some(line => line.vat > 0)
    && rates.every(line => Math.abs(line.vat - line.base * line.rate) <= 0.01 + line.base * 0.001);
}

/**
 * Parses a scanned code and re-encodes it, filling in the values which are commonly missing.
 *
 * @throws if the input is not a valid ACTUD.
 */
export function processScan(input: string): ScanResult {
  const actud = new ACTUD(input.replace("\x00", "").trim(), {
    ignoreErrors: false
  });
  const original = describeInvoice(actud);

  if (!actud.body.BuyerVatNumber) {
    actud.body.BuyerVatNumber = "999999990";
  }
  const otherRegions = Object.keys(actud.otherRegions);
  // Some software names a foreign tax region on domestic invoices, which are then rejected.
  if (otherRegions.length === 0
    && portugueseRegions.indexOf(actud.body.TaxCountryRegionCode) < 0
    && hasOnlyMainlandVat(actud.body)) {
    actud.body.TaxCountryRegion = "PT";
  }
  // Only when no rate in any region has any VAT, as otherwise the tax would be counted twice.
  const otherVat = otherRegions.some(key => /[468]$/.test(key) && parseFloat(actud.otherRegions[key]) > 0);
  if (!otherVat && !actud.body.Vat1 && !actud.body.Vat2 && !actud.body.Vat3) {
    actud.body.Vat3 = actud.body.TaxPayable.toString();
  }
  actud.regenerateRaw();

  const invoice = describeInvoice(actud);
  const corrections = invoice.fields
    .map((field, index) => ({ label: field.label, before: original.fields[index].value, after: field.value }))
    .filter(change => change.before !== change.after);

  return { invoice, corrections, originalCode: actud.rawInput, correctedCode: actud.regeneratedInput };
}
