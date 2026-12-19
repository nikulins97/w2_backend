/**
 * How the pages a site serves in place of an ad page are told apart.
 * The markers come from pages captured on suchen.mobile.de (Akamai).
 */
const CHALLENGE_MARKERS = [
  'sec-if-cpt-container',
  'Powered and protected by',
  '/akam/13/pixel_',
];

// Looked for in the title only: an ad may well say "access denied" in its text.
const ACCESS_DENIED_TITLE = /<title>[^<]*(Zugriff verweigert|Access denied)[^<]*<\/title>/i;

const ERROR_REFERENCE = /Error Reference:\s*([\w.]+)/;

/** A challenge: an interim page served in place of the ad page. */
function isChallenge(html) {
  return CHALLENGE_MARKERS.some((marker) => html.includes(marker));
}

/** The page a site serves when it refuses to serve the ad page. */
function isAccessDenied(html) {
  return ACCESS_DENIED_TITLE.test(html);
}

/** The number a block page carries for the site's support, if it has one. */
function errorReference(html) {
  const match = ERROR_REFERENCE.exec(html);
  return match ? match[1] : undefined;
}

module.exports = { errorReference, isAccessDenied, isChallenge };
