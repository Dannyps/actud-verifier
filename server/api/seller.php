<?php
// Finds the name of an invoice's seller with VIES or else NIF.pt, and caches it. Must only be served behind a login.
declare(strict_types=1);

/** The European Commission's VAT number check. It needs no key. */
const VIES_URL = 'https://ec.europa.eu/taxation_customs/vies/rest-api/ms/PT/vat/';
/** Readable by the web server, and kept out of the repository and the web root. */
const KEY_FILE = '/etc/actud-verifier/nifpt.key';
// How long each answer is kept before it is asked again.
const KEEP_NAME = 180 * 86400;
const KEEP_UNKNOWN = 30 * 86400;
// Waits of up to an hour mark a temporary failure, which the app may retry.
const RETRY_FAILURE = 120;
const RETRY_LIMIT = 3600;
/** NIF.pt's free plan allows one request per minute. */
const NIFPT_SPACING = 61;

function reply(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function answer(?string $name, int $wait): never
{
    reply(200, $name === null && $wait <= RETRY_LIMIT ? ['name' => null, 'retryAfter' => max(1, $wait)] : ['name' => $name]);
}

/** @return array{0: ?array, 1: string} The decoded answer, if any, and the transport's error message. */
function fetchJson(string $url): array
{
    $request = curl_init($url);
    curl_setopt_array($request, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $body = curl_exec($request);
    $decoded = is_string($body) ? json_decode($body, true) : null;
    return [is_array($decoded) ? $decoded : null, curl_error($request)];
}

function cleanName(mixed $name): ?string
{
    if (!is_string($name)) {
        return null;
    }
    $name = trim((string) preg_replace('/\s+/', ' ', html_entity_decode($name, ENT_QUOTES | ENT_HTML5)));
    // VIES writes dashes when a name is not disclosed.
    return $name === '' || $name === '---' ? null : $name;
}

/** @return array{0: ?string, 1: bool} The name, and whether VIES gave a definitive answer. */
function askVies(string $nif): array
{
    [$answer, $error] = fetchJson(VIES_URL . $nif);
    $status = $answer['userError'] ?? null;
    $name = ($answer['isValid'] ?? false) === true ? cleanName($answer['name'] ?? null) : null;
    $settled = $status === 'VALID' || $status === 'INVALID';
    if ($name === null) {
        error_log("actud seller: VIES has no name for $nif: " . (is_string($status) ? $status : $error));
    }
    return [$name, $settled];
}

/** @return array{0: ?string, 1: ?int} The name, and the seconds to wait before asking again, or null when settled. */
function askNifPt(PDO $db, string $nif): array
{
    $key = is_readable(KEY_FILE) ? trim((string) file_get_contents(KEY_FILE)) : '';
    if ($key === '') {
        return [null, null];
    }
    // Takes the next free slot, so that concurrent requests cannot exceed the quota.
    $slot = $db->prepare('UPDATE nifpt_throttle SET next_at = now() + make_interval(secs => ?) WHERE next_at <= now()');
    $slot->execute([NIFPT_SPACING]);
    if ($slot->rowCount() === 0) {
        $wait = $db->query('SELECT ceil(extract(epoch FROM next_at - now())) FROM nifpt_throttle')->fetchColumn();
        return [null, max(1, (int) $wait)];
    }

    [$answer, $error] = fetchJson('https://www.nif.pt/?' . http_build_query(['json' => 1, 'q' => $nif, 'key' => $key]));
    $name = ($answer['result'] ?? null) === 'success' ? cleanName($answer['records'][$nif]['title'] ?? null) : null;
    if ($name !== null) {
        return [$name, null];
    }
    $message = (string) ($answer['message'] ?? $error);
    // The request's address holds the key, so it is never logged.
    error_log("actud seller: NIF.pt has no name for $nif: $message");
    // NIF.pt does not document its errors. Anything but a clear "not found" is tried again.
    if (preg_match('/no records?/i', $message)) {
        return [null, null];
    }
    if (stripos($message, 'key not valid') !== false) {
        // Retrying a rejected key soon is pointless.
        $db->exec('UPDATE nifpt_throttle SET next_at = now() + make_interval(secs => ' . RETRY_LIMIT . ')');
        return [null, RETRY_LIMIT];
    }
    return [null, RETRY_FAILURE];
}

if (($_SERVER['REMOTE_USER'] ?? '') === '') {
    reply(401, ['error' => 'Login required.']);
}
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    reply(405, ['error' => 'Only GET is supported.']);
}
// Each lookup spends outside services' quotas, so other sites must not be able to trigger them.
if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') !== 'same-origin') {
    reply(403, ['error' => 'Cross-site requests are refused.']);
}
$nif = $_GET['nif'] ?? '';
if (!is_string($nif) || !preg_match('/^\d{9}$/D', $nif)) {
    reply(400, ['error' => 'A tax number has nine digits.']);
}

try {
    $db = new PDO('pgsql:dbname=actud', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

    $query = $db->prepare(
        'SELECT name, ceil(extract(epoch FROM retry_after - now())) AS wait FROM sellers WHERE nif = ?'
    );
    $query->execute([$nif]);
    $cached = $query->fetch(PDO::FETCH_ASSOC);
    if ($cached && $cached['wait'] > 0) {
        answer($cached['name'], (int) $cached['wait']);
    }

    [$name, $viesSettled] = askVies($nif);
    $retry = null;
    if ($name === null) {
        [$name, $retry] = askNifPt($db, $nif);
        // VIES is worth asking again soon, however long NIF.pt has to be left alone.
        if ($name === null && !$viesSettled) {
            $retry = RETRY_FAILURE;
        }
    }
    $keep = $name !== null ? KEEP_NAME : ($retry ?? KEEP_UNKNOWN);
    // A name found before outlives a failed refresh.
    $name ??= $cached ? $cached['name'] : null;

    $db->prepare(
        'INSERT INTO sellers (nif, name, retry_after) VALUES (?, ?, now() + make_interval(secs => ?))
         ON CONFLICT (nif) DO UPDATE SET name = excluded.name, retry_after = excluded.retry_after'
    )->execute([$nif, $name, $keep]);
} catch (Throwable $error) {
    error_log('actud seller: ' . $error->getMessage());
    reply(500, ['error' => 'The name could not be looked up.']);
}

answer($name, $keep);
