<?php
// Lists stored scans, filtered by invoice year, a search text and whether they were marked as scanned, or finds one
// invoice by its seller and number. Must only be served behind a login.
declare(strict_types=1);

const PAGE_SIZE = 100;
const SEARCHABLE = ['seller_nif', 'buyer_nif', 'invoice_no', 'atcud', 'notes'];

function reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

if (($_SERVER['REMOTE_USER'] ?? '') === '') {
    reply(401, ['error' => 'Login required.']);
}
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    reply(405, ['error' => 'Only GET is supported.']);
}

$param = fn (string $name): string => is_string($_GET[$name] ?? null) ? trim($_GET[$name]) : '';
$year = $param('year');
$field = $param('field');
$search = str_replace("\0", '', $param('q'));
$offset = $param('offset');
$scanned = $param('scanned');
// Matched exactly, so they are not trimmed.
$nif = is_string($_GET['nif'] ?? null) ? $_GET['nif'] : '';
$number = is_string($_GET['number'] ?? null) ? $_GET['number'] : '';

if (
    ($year !== '' && !preg_match('/^[1-9]\d{3}$/', $year))
    || ($field !== '' && !in_array($field, SEARCHABLE, true))
    || ($offset !== '' && !preg_match('/^\d{1,9}$/', $offset))
    || !in_array($scanned, ['', 'yes', 'no'], true)
    || strlen($search) > 200 || preg_match('//u', $search) !== 1
    || ($nif === '') !== ($number === '')
    || preg_match('/^[^\x00]{0,200}$/Du', $nif) !== 1 || preg_match('/^[^\x00]{0,200}$/Du', $number) !== 1
) {
    reply(400, ['error' => 'The filter is not valid.']);
}

$conditions = [];
$values = [];
if ($nif !== '') {
    $conditions[] = 'seller_nif = ? AND invoice_no = ?';
    array_push($values, $nif, $number);
}
if ($year !== '') {
    $conditions[] = 'invoice_date >= make_date(?, 1, 1) AND invoice_date <= make_date(?, 12, 31)';
    array_push($values, (int) $year, (int) $year);
}
if ($search !== '') {
    // Without a chosen field, every searchable one is tried, and the text of unreadable codes too.
    $columns = $field !== '' ? [$field] : [...SEARCHABLE, 'CASE WHEN NOT valid THEN raw END'];
    $conditions[] = '(' . implode(' OR ', array_map(fn ($column) => "$column ILIKE ?", $columns)) . ')';
    // The search is literal: its wildcard characters are escaped.
    $pattern = '%' . addcslashes($search, '\\%_') . '%';
    array_push($values, ...array_fill(0, count($columns), $pattern));
}
if ($scanned !== '') {
    // Unreadable codes cannot be marked, so they are not listed as waiting to be.
    $conditions[] = $scanned === 'yes' ? 'scanned' : 'valid AND NOT scanned';
}
$where = $conditions ? 'WHERE ' . implode(' AND ', $conditions) : '';

try {
    $db = new PDO('pgsql:dbname=actud', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $select = function (string $sql, array $values) use ($db): array {
        $query = $db->prepare($sql);
        $query->execute($values);
        return $query->fetchAll();
    };

    $years = $select(
        'SELECT DISTINCT extract(year FROM invoice_date)::int AS year FROM scans
         WHERE invoice_date IS NOT NULL ORDER BY year DESC',
        []
    );
    // Cancelled documents (status A) do not count, and credit notes (type NC) are subtracted.
    $totals = $select(
        "SELECT count(*) AS count,
                coalesce(sum(CASE WHEN doc_type = 'NC' THEN -gross_total ELSE gross_total END)
                    FILTER (WHERE doc_status <> 'A'), 0) AS gross,
                coalesce(sum(CASE WHEN doc_type = 'NC' THEN -tax_total ELSE tax_total END)
                    FILTER (WHERE doc_status <> 'A'), 0) AS tax
         FROM scans $where",
        $values
    )[0];
    $rows = $select(
        "SELECT to_char(scanned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS \"scannedAt\",
                to_char(scanned_on AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS \"scannedOn\",
                valid, raw, error, invoice_date AS \"invoiceDate\", seller_nif AS \"sellerNif\",
                buyer_nif AS \"buyerNif\", invoice_no AS \"invoiceNo\", doc_type AS \"docType\",
                doc_status AS \"docStatus\", tax_total AS \"taxTotal\", gross_total AS \"grossTotal\",
                (SELECT name FROM sellers WHERE nif = seller_nif) AS \"sellerName\"
         FROM scans $where
         ORDER BY invoice_date DESC NULLS LAST, scanned_at DESC, id
         LIMIT " . PAGE_SIZE . ' OFFSET ' . (int) $offset,
        $values
    );
} catch (Throwable $error) {
    error_log('actud history: ' . $error->getMessage());
    reply(500, ['error' => 'The history could not be read.']);
}

reply(200, [
    'years' => array_column($years, 'year'),
    'totals' => $totals,
    'rows' => $rows,
]);
