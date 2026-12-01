import Mustache from "mustache";
import { ACTUD } from "../ACTUD";
import type { ScanResult } from "../../scan/processScan";

// Format the price the locale, style, and currency.
const eur = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'EUR',
});

export type Field = { label: string, value: string };

export type InvoiceViewModel = {
    number: string,
    type: string,
    status: string,
    date: string,
    sellerVatNumber: string,
    buyerVatNumber: string,
    total: string,
    tax: string,
    vatLines: { rate: string, base: string, vat: string }[],
    /** Every field, always in the same order. */
    fields: Field[]
};

const emptyValue = "(empty)";

function money(value: number | undefined): string {
    return eur.format(value || 0);
}

/**
 * Takes a formatted snapshot of an invoice, which is unaffected by later changes to it.
 */
export function describeInvoice(actud: ACTUD): InvoiceViewModel {
    const b = actud.body;
    const date = isNaN(b.InvoiceDate.getTime()) ? "Unknown" : b.InvoiceDate.toISOString().slice(0, 10);

    const vatLines = [
        { rate: "Isenta (0%)", base: b.VatExtemptTaxableBase, vat: 0 },
        { rate: "Reduzida (6%)", base: b.Vat1Base, vat: b.Vat1 },
        { rate: "Intermédia (13%)", base: b.Vat2Base, vat: b.Vat2 },
        { rate: "Normal (23%)", base: b.Vat3Base, vat: b.Vat3 },
    ]
        .filter(line => line.base || line.vat)
        .map(line => ({ rate: line.rate, base: money(line.base), vat: money(line.vat) }));

    const field = (label: string, value: string | undefined): Field => ({ label, value: value || emptyValue });

    return {
        number: b.InvoiceNo,
        type: b.InvoiceType,
        status: b.InvoiceStatus,
        date,
        sellerVatNumber: b.SellerVatNumber,
        buyerVatNumber: b.BuyerVatNumber || emptyValue,
        total: money(b.GrossTotal),
        tax: money(b.TaxPayable),
        vatLines,
        fields: [
            field("NIF do Emitente", b.SellerVatNumber),
            field("NIF do Adquirente", b.BuyerVatNumber),
            field("País do Adquirente", b.BuyerCountry),
            field("Tipo de Documento", b.InvoiceType),
            field("Estado do Documento", b.InvoiceStatus),
            field("Data do Documento", date),
            field("Identificação Única do Documento", b.InvoiceNo),
            field("ACTUD", b.ACTUD),
            field("Espaço Fiscal", b.TaxCountryRegion),
            field("Base Tributável Isenta de IVA (0%)", money(b.VatExtemptTaxableBase)),
            field("Base Tributável à Taxa Reduzida (6%)", money(b.Vat1Base)),
            field("Total de IVA à Taxa Reduzida (6%)", money(b.Vat1)),
            field("Base Tributável à Taxa Intermédia (13%)", money(b.Vat2Base)),
            field("Total de IVA à Taxa Intermédia (13%)", money(b.Vat2)),
            field("Base Tributável à Taxa Normal (23%)", money(b.Vat3Base)),
            field("Total de IVA à Taxa Normal (23%)", money(b.Vat3)),
            field("Valor não tributável", money(b.NotTaxable)),
            field("Imposto do Selo", money(b.StampTax)),
            field("Total de Imposto", money(b.TaxPayable)),
            field("Total do Documento", money(b.GrossTotal)),
            field("Retenções na fonte", money(b.WithholdingTaxAmount)),
            field("Hash", b.Hash),
            field("Número do Certificado", b.CertificateNumber),
            field("Outras Informações", b.Comment),
        ]
    };
}

export function scanResultToHTML(result: ScanResult): string {
    const template: string = require('../templates/main.mustache');
    return Mustache.render(template, {
        ...result,
        hasVatLines: result.invoice.vatLines.length > 0,
        hasCorrections: result.corrections.length > 0
    });
}
