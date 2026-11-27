import { ACTUD } from "../ACTUD/ACTUD";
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
  // Only when no rate has any VAT, as otherwise the tax would be counted twice.
  if (!actud.body.Vat1 && !actud.body.Vat2 && !actud.body.Vat3) {
    actud.body.Vat3 = actud.body.TaxPayable.toString();
  }
  actud.regenerateRaw();

  const invoice = describeInvoice(actud);
  const corrections = invoice.fields
    .map((field, index) => ({ label: field.label, before: original.fields[index].value, after: field.value }))
    .filter(change => change.before !== change.after);

  return { invoice, corrections, originalCode: actud.rawInput, correctedCode: actud.regeneratedInput };
}
