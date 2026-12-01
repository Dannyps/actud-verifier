-- Every scan received by the ACTUD Verifier. Safe to run again, in a single transaction.
CREATE TABLE IF NOT EXISTS scans (
    id          uuid        PRIMARY KEY,
    scanned_at  timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    saved_by    text        NOT NULL,
    source      text        NOT NULL CHECK (source IN ('scanner', 'camera', 'paste')),
    raw         text        NOT NULL,
    valid       boolean     NOT NULL,
    error       text,
    corrected   text
);

-- Tables made before the camera could be used do not allow it as a source.
ALTER TABLE scans
    DROP CONSTRAINT IF EXISTS scans_source_check,
    ADD CONSTRAINT scans_source_check CHECK (source IN ('scanner', 'camera', 'paste'));

-- The helpers below read one value from a code such as "A:500000000*B:*...".
-- They return NULL for anything unexpected, because an error would stop the scan from being stored.
-- The invoice columns are computed when a row is written: changing a helper does not update old rows.

CREATE OR REPLACE FUNCTION actud_text(code text, key text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    RETURN (
        SELECT nullif(split_part(part, ':', 2), '')
        FROM unnest(string_to_array(btrim(code, E' \t\r\n'), '*')) WITH ORDINALITY AS parts (part, position)
        WHERE split_part(part, ':', 1) = key
        ORDER BY position DESC
        LIMIT 1
    );

CREATE OR REPLACE FUNCTION actud_amount(code text, key text) RETURNS numeric(16, 2)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    RETURN CASE WHEN actud_text(code, key) ~ '^[0-9]{1,13}(\.[0-9]{1,6})?$'
        THEN actud_text(code, key)::numeric(16, 2) END;

CREATE OR REPLACE FUNCTION actud_date(code text, key text) RETURNS date
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE
    value text := actud_text(code, key);
BEGIN
    IF value IS NULL OR value !~ '^[0-9]{8}$' THEN
        RETURN NULL;
    END IF;
    RETURN make_date(substr(value, 1, 4)::int, substr(value, 5, 2)::int, substr(value, 7, 2)::int);
EXCEPTION WHEN datetime_field_overflow THEN
    RETURN NULL;
END
$$;

-- The invoice exactly as scanned, before any correction. All NULL for unreadable codes.
ALTER TABLE scans
    ADD COLUMN IF NOT EXISTS seller_nif            text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'A') END) STORED,
    ADD COLUMN IF NOT EXISTS buyer_nif             text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'B') END) STORED,
    ADD COLUMN IF NOT EXISTS buyer_country         text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'C') END) STORED,
    ADD COLUMN IF NOT EXISTS doc_type              text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'D') END) STORED,
    ADD COLUMN IF NOT EXISTS doc_status            text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'E') END) STORED,
    ADD COLUMN IF NOT EXISTS invoice_date          date          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_date(raw, 'F') END) STORED,
    ADD COLUMN IF NOT EXISTS invoice_no            text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'G') END) STORED,
    ADD COLUMN IF NOT EXISTS atcud                 text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'H') END) STORED,
    ADD COLUMN IF NOT EXISTS tax_region            text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'I1') END) STORED,
    ADD COLUMN IF NOT EXISTS exempt_base           numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I2') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_reduced_base      numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I3') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_reduced           numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I4') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_intermediate_base numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I5') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_intermediate      numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I6') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_normal_base       numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I7') END) STORED,
    ADD COLUMN IF NOT EXISTS vat_normal            numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'I8') END) STORED,
    ADD COLUMN IF NOT EXISTS not_taxable           numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'L') END) STORED,
    ADD COLUMN IF NOT EXISTS stamp_tax             numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'M') END) STORED,
    ADD COLUMN IF NOT EXISTS tax_total             numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'N') END) STORED,
    ADD COLUMN IF NOT EXISTS gross_total           numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'O') END) STORED,
    ADD COLUMN IF NOT EXISTS withholding           numeric(16,2) GENERATED ALWAYS AS (CASE WHEN valid THEN actud_amount(raw, 'P') END) STORED,
    ADD COLUMN IF NOT EXISTS hash                  text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'Q') END) STORED,
    ADD COLUMN IF NOT EXISTS certificate_no        text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'R') END) STORED,
    ADD COLUMN IF NOT EXISTS notes                 text          GENERATED ALWAYS AS (CASE WHEN valid THEN actud_text(raw, 'S') END) STORED;

-- Replaced by the columns above.
ALTER TABLE scans DROP COLUMN IF EXISTS fields;

CREATE INDEX IF NOT EXISTS scans_scanned_at ON scans (scanned_at);
CREATE INDEX IF NOT EXISTS scans_invoice_date ON scans (invoice_date);

-- Re-scans are not kept: one row per invoice, or per distinct unreadable code.
DROP INDEX IF EXISTS scans_invoice;
CREATE UNIQUE INDEX IF NOT EXISTS scans_invoice_once ON scans (seller_nif, invoice_no);
CREATE UNIQUE INDEX IF NOT EXISTS scans_unreadable_once ON scans (md5(btrim(raw, E' \t\r\n'))) WHERE NOT valid;

-- Whether the invoice has been marked as scanned, and when. Invoices stored before this existed count as
-- scanned, so they are marked once, when the columns are added.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = current_schema() AND table_name = 'scans' AND column_name = 'scanned') THEN
        ALTER TABLE scans
            ADD COLUMN scanned    boolean NOT NULL DEFAULT false,
            ADD COLUMN scanned_on timestamptz,
            ADD CONSTRAINT scans_scanned_on CHECK (scanned = (scanned_on IS NOT NULL));
        UPDATE scans SET scanned = true, scanned_on = now() WHERE valid;
    END IF;
END $$;

-- Seller names from VIES or NIF.pt. A name is NULL when none was found; either way, it is asked again after retry_after.
CREATE TABLE IF NOT EXISTS sellers (
    nif         text        PRIMARY KEY,
    name        text,
    retry_after timestamptz NOT NULL
);

GRANT SELECT, INSERT, UPDATE ON sellers TO "www-data";

-- A single row: the earliest time NIF.pt may be asked again, to respect its quota.
CREATE TABLE IF NOT EXISTS nifpt_throttle (
    only_row boolean     PRIMARY KEY DEFAULT true CHECK (only_row),
    next_at  timestamptz NOT NULL
);
INSERT INTO nifpt_throttle (next_at) VALUES (now()) ON CONFLICT DO NOTHING;

GRANT SELECT, UPDATE ON nifpt_throttle TO "www-data";

-- The web server may add and read scans, and mark them as scanned, but never change anything else or delete them.
GRANT SELECT, INSERT ON scans TO "www-data";
GRANT UPDATE (scanned, scanned_on) ON scans TO "www-data";

-- In case the server makes this role read-only by default, lift that in this database only.
ALTER ROLE "www-data" IN DATABASE actud SET default_transaction_read_only = off;
