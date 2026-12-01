<?php
// Stores one scan. Must only be served behind a login: it refuses requests without a user.
declare(strict_types=1);

const MAX_BYTES = 65536;

function reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($body);
    exit;
}

function fail(int $status, string $message): never
{
    reply($status, ['saved' => false, 'error' => $message]);
}

/** Postgres text cannot hold NUL characters, which some scanners send. */
function text(mixed $value): ?string
{
    return is_string($value) ? str_replace("\0", '', $value) : null;
}

$user = $_SERVER['REMOTE_USER'] ?? '';
if ($user === '') {
    fail(401, 'Login required.');
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    fail(405, 'Only POST is supported.');
}
// Other sites cannot send this content type with the session cookie, which prevents forged requests.
if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
    fail(415, 'Expected JSON.');
}
if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') !== 'same-origin') {
    fail(403, 'Cross-site requests are refused.');
}

$body = file_get_contents('php://input', false, null, 0, MAX_BYTES + 1);
if (strlen($body) > MAX_BYTES) {
    fail(413, 'The scan is too large.');
}

$scan = json_decode($body, true);
$id = $scan['id'] ?? null;
$scannedAt = $scan['scannedAt'] ?? null;
$source = $scan['source'] ?? null;
$raw = text($scan['raw'] ?? null);
$valid = $scan['valid'] ?? null;

if (
    !is_string($id) || !preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i', $id)
    || !is_string($scannedAt) || !preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/', $scannedAt) || strtotime($scannedAt) === false
    || !in_array($source, ['scanner', 'camera', 'paste'], true)
    || $raw === null || !is_bool($valid)
) {
    fail(400, 'The scan is malformed.');
}

try {
    // Connects over the local socket, authenticated as the web server's own user.
    $db = new PDO('pgsql:dbname=actud', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    // Re-scans of an invoice, and scans sent twice because a confirmation got lost, are not stored again.
    $insert = $db->prepare(
        'INSERT INTO scans (id, scanned_at, saved_by, source, raw, valid, error, corrected)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'
    );
    $insert->execute([
        $id,
        $scannedAt,
        $user,
        $source,
        $raw,
        $valid ? 't' : 'f',
        text($scan['error'] ?? null),
        text($scan['corrected'] ?? null),
    ]);

    // When nothing was stored, finds the earlier scan, so that the user can be warned.
    // A scan sent twice finds none, as the stored row has its own id.
    $earlier = null;
    if ($insert->rowCount() === 0) {
        $same = $valid
            ? "seller_nif = actud_text(:raw, 'A') AND invoice_no = actud_text(:raw, 'G')"
            : "NOT valid AND md5(btrim(raw, E' \t\r\n')) = md5(btrim(:raw, E' \t\r\n'))";
        // Emulation allows the same named parameter to appear more than once.
        $db->setAttribute(PDO::ATTR_EMULATE_PREPARES, true);
        $query = $db->prepare(
            "SELECT to_char(scanned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')
             FROM scans
             WHERE $same AND NOT EXISTS (SELECT 1 FROM scans WHERE id = :id)
             LIMIT 1"
        );
        $query->execute(['raw' => $raw, 'id' => $id]);
        $first = $query->fetchColumn();
        $earlier = $first === false ? null : ['firstScannedAt' => $first];
    }
} catch (Throwable $error) {
    error_log('actud scans: ' . $error->getMessage());
    fail(500, 'The scan could not be stored.');
}

reply(200, ['saved' => true, 'earlier' => $earlier]);
