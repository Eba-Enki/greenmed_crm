<?php
// HMRC monthly exchange rates, for the GBP rates of the Official portal (documents and bank transactions in
// another currency are converted to pounds with the HMRC rate of their month; the rate stays editable).
// The browser cannot read the HMRC file itself (no CORS), so the server fetches it.
// GET ?month=YYYY-MM → {month, rates: {EUR: 1.2003, USD: 1.3158, ...}}   rates are currency units per £1
// HMRC publishes a month's rates shortly before it starts and never changes them afterwards, so each month is
// fetched once and kept in `settings` as hmrc:YYYY-MM; these keys are not part of the synced app data.

require __DIR__ . '/_bootstrap.php';

require_user();

$req = (string)($_GET['month'] ?? '');
if (!preg_match('/^(\d{4})-(\d{2})$/', $req, $m) || (int)$m[2] < 1 || (int)$m[2] > 12) {
    respond(400, ['error' => 'month must be YYYY-MM']);
}
$month = $m[1] . '-' . $m[2];

// Body of the HMRC CSV for one month, null when HMRC has none for it yet (404); throws when HMRC cannot be reached.
function hmrc_fetch(string $month): ?string
{
    [$y, $mo] = explode('-', $month);
    $url = 'https://www.trade-tariff.service.gov.uk/api/v2/exchange_rates/files/monthly_csv_' . $y . '-' . (int)$mo . '.csv';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_TIMEOUT => 15, CURLOPT_USERAGENT => 'GreenMedCRM/1.0',
        ]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($body === false) throw new RuntimeException('HMRC not reachable: ' . $err);
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => 15, 'ignore_errors' => true, 'header' => "User-Agent: GreenMedCRM/1.0\r\n"]]);
        $body = @file_get_contents($url, false, $ctx);
        if ($body === false) throw new RuntimeException('HMRC not reachable');
        $code = preg_match('#^HTTP/\S+\s+(\d+)#', $http_response_header[0] ?? '', $mm) ? (int)$mm[1] : 0;
    }
    if ($code === 404) return null;
    if ($code !== 200) throw new RuntimeException('HMRC answered HTTP ' . $code);
    return $body;
}

// {EUR: 1.2003, ...} from the CSV (Country, Currency, Currency Code, Currency Units per £1, Start date, End date).
// A currency used by several countries (EUR, USD) is listed once per country with the same rate; the first is kept.
function hmrc_parse(string $csv): array
{
    $rates = [];
    $lines = preg_split('/\r\n|\n|\r/', trim($csv));
    $head = str_getcsv(array_shift($lines) ?? '');
    $ci = $ri = false;
    foreach ($head as $i => $h) {
        $h = trim($h);
        if ($h === 'Currency Code') $ci = $i;
        elseif (stripos($h, 'Currency Units per') === 0) $ri = $i; // "Currency Units per £1"
    }
    if ($ci === false || $ri === false) throw new RuntimeException('HMRC sent an unexpected file');
    foreach ($lines as $line) {
        $row = str_getcsv($line);
        $code = strtoupper(trim($row[$ci] ?? ''));
        $rate = (float)trim($row[$ri] ?? '');
        if (preg_match('/^[A-Z]{3}$/', $code) && $rate > 0 && !isset($rates[$code])) $rates[$code] = $rate;
    }
    if (!$rates) throw new RuntimeException('HMRC file has no rates');
    return $rates;
}

try {
    $pdo = db();
    $key = 'hmrc:' . $month;
    $get = $pdo->prepare('SELECT value FROM settings WHERE setting_key = ?');
    $get->execute([$key]);
    $cached = $get->fetchColumn();
    if ($cached !== false) respond(200, ['month' => $month, 'rates' => json_decode($cached, true)]);
    $csv = hmrc_fetch($month);
    // Not published yet (a future month); nothing is remembered, so it is tried again next time
    if ($csv === null) respond(404, ['error' => 'HMRC has not published rates for ' . $month . ' yet']);
    $rates = hmrc_parse($csv);
    $pdo->prepare(
        "INSERT INTO settings (setting_key, value, is_raw, updated_by) VALUES (?, ?, 1, 'hmrc')
         ON DUPLICATE KEY UPDATE value = VALUES(value)"
    )->execute([$key, json_encode($rates)]);
    respond(200, ['month' => $month, 'rates' => $rates]);
} catch (RuntimeException $e) {
    respond(502, ['error' => $e->getMessage()]);
} catch (PDOException $e) {
    error_log('GM API hmrc_rates: ' . $e->getMessage());
    respond(500, ['error' => 'Database error']);
}
