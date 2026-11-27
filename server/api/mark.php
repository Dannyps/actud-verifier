<?php
// Marks one stored invoice as scanned. Must only be served behind a login.
declare(strict_types=1);

function reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($body);
    exit;
}

if (($_SERVER['REMOTE_USER'] ?? '') === '') {
    reply(401, ['error' => 'Login required.']);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    reply(405, ['error' => 'Only POST is supported.']);
}
// Other sites cannot send this content type with the session cookie, which prevents forged requests.
if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
    reply(415, ['error' => 'Expected JSON.']);
}
if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') !== 'same-origin') {
    reply(403, ['error' => 'Cross-site requests are refused.']);
}

$invoice = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
$sellerNif = $invoice['sellerVatNumber'] ?? null;
$number = $invoice['number'] ?? null;
foreach ([$sellerNif, $number] as $value) {
    if (!is_string($value) || $value === '' || str_contains($value, "\0") || preg_match('//u', $value) !== 1) {
        reply(400, ['error' => 'The invoice is not identified.']);
    }
}

try {
    $db = new PDO('pgsql:dbname=actud', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    // An invoice marked before keeps its first date.
    $query = $db->prepare(
        "UPDATE scans SET scanned = true, scanned_on = coalesce(scanned_on, now())
         WHERE seller_nif = ? AND invoice_no = ?
         RETURNING to_char(scanned_on AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')"
    );
    $query->execute([$sellerNif, $number]);
    $scannedOn = $query->fetchColumn();
} catch (Throwable $error) {
    error_log('actud mark: ' . $error->getMessage());
    reply(500, ['error' => 'The invoice could not be marked.']);
}

if ($scannedOn === false) {
    reply(404, ['error' => 'This invoice is not saved yet.']);
}
reply(200, ['scannedOn' => $scannedOn]);
