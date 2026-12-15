<?php
// Zoom "recording ready" messages for a Zoom account connected with keys (its own Zoom app), on the client's own domain:
// https://<client site>/api/zoom-webhook.php?account=<connection>. Passes each call on unchanged (body, Zoom's signature
// headers and the query string) to BizDock's zoom-webhook function and returns its answer to Zoom.
// __SUPABASE_URL__ is filled in at deploy time (scripts/deploy.sh).
$target = '__SUPABASE_URL__/functions/v1/zoom-webhook';
$account = isset($_GET['account']) ? preg_replace('/[^a-f0-9-]/i', '', $_GET['account']) : '';
if ($account !== '') $target .= '?account=' . $account;

$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'POST';
$body = file_get_contents('php://input');
$headers = array();
if (!empty($_SERVER['CONTENT_TYPE'])) $headers[] = 'Content-Type: ' . $_SERVER['CONTENT_TYPE'];
if (!empty($_SERVER['HTTP_X_ZM_SIGNATURE'])) $headers[] = 'x-zm-signature: ' . $_SERVER['HTTP_X_ZM_SIGNATURE'];
if (!empty($_SERVER['HTTP_X_ZM_REQUEST_TIMESTAMP'])) $headers[] = 'x-zm-request-timestamp: ' . $_SERVER['HTTP_X_ZM_REQUEST_TIMESTAMP'];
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
  http_response_code(502);
  header('Content-Type: application/json');
  echo json_encode(array('error' => 'Could not reach BizDock right now.'));
  exit;
}
http_response_code(curl_getinfo($ch, CURLINFO_RESPONSE_CODE));
header('Content-Type: ' . ($contentType !== '' ? $contentType : 'application/json'));
echo $out;
