const CHALLENGE_MARKERS = [
  'sec-if-cpt-container',
  'Powered and protected by',
  '/akam/13/pixel_',
];

/** A challenge: an interim page served in place of the ad page. */
function isChallenge(html) {
  return CHALLENGE_MARKERS.some((marker) => html.includes(marker));
}

module.exports = { isChallenge };
