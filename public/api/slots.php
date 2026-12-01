<?php
// Harsh's free meeting slots: the next 3 working days, 1 hour each (India time).
//   GET https://pride.viralsakhiya.com/pride/api/slots.php        (optional: ?days=3&minutes=60)
// Passes on to the Supabase function meeting-slots. __SUPABASE_URL__ is filled in at deploy time.
header('Access-Control-Allow-Origin: *');
header('Content-Type: application/json');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') exit;

$member = '0bbc22cc-a500-468e-afbd-630756cafcf7'; // Harsh (Pride)
$days = max(1, min(14, intval($_GET['days'] ?? 3)));
$minutes = max(15, min(240, intval($_GET['minutes'] ?? 60)));
$target = '__SUPABASE_URL__/functions/v1/meeting-slots?' . http_build_query(['member' => $member, 'days' => $days, 'minutes' => $minutes]);

$ch = curl_init($target);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20]);
$res = curl_exec($ch);
if ($res === false) {
  http_response_code(502);
  echo json_encode(['error' => 'Could not reach the slots service']);
  exit;
}
http_response_code(curl_getinfo($ch, CURLINFO_RESPONSE_CODE));
curl_close($ch);
echo $res;
