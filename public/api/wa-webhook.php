<?php
// WhatsApp (WATI / Interakt) webhook for one WhatsApp account, on the client's own domain:
// https://<client site>/api/wa-webhook.php?key=<the account's key>. Passes each call on unchanged (body and key)
// to BizDock's wati-webhook function and returns its answer.
// __SUPABASE_URL__ is filled in at deploy time (scripts/deploy.sh).
$target = '__SUPABASE_URL__/functions/v1/wati-webhook';
$key = isset($_GET['key']) ? preg_replace('/[^a-f0-9]/i', '', $_GET['key']) : '';
if ($key !== '') $target .= '?key=' . $key;

$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'POST';
$body = file_get_contents('php://input');
$headers = array();
if (!empty($_SERVER['CONTENT_TYPE'])) $headers[] = 'Content-Type: ' . $_SERVER['CONTENT_TYPE'];
if (!empty($_SERVER['HTTP_USER_AGENT'])) $headers[] = 'User-Agent: ' . $_SERVER['HTTP_USER_AGENT'];

$contentType = '';
$ch = curl_init($target);
curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
if ($method !== 'GET' && $method !== 'HEAD') curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
curl_setopt($ch, CURLOPT_TIMEOUT, 25);
curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($c, $line) use (&$contentType) {
  if (stripos($line, 'content-type:') === 0) $contentType = trim(substr($line, 13));
  return strlen($line);
});
$out = curl_exec($ch);
header('Cache-Control: no-store');
if ($out === false) {
  // WATI retries on an error: answer 200 so it doesn't pile up while BizDock is unreachable
  http_response_code(200);
  header('Content-Type: application/json');
  echo json_encode(array('ok' => false, 'error' => 'Could not reach BizDock right now.'));
  exit;
}
http_response_code(curl_getinfo($ch, CURLINFO_RESPONSE_CODE));
header('Content-Type: ' . ($contentType !== '' ? $contentType : 'application/json'));
echo $out;
