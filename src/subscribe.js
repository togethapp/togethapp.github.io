/**
 * One tap to subscribe to a group's calendar, rather than an address to paste.
 *
 * Every calendar app reads the same feed (supabase/functions/agenda), but each
 * one is told about it its own way:
 *
 * - Apple (iPhone, iPad, Mac) opens `webcal://` itself and asks "Subscribe?";
 * - Google takes the feed in `cid`, as a `webcal://` address — an `https://`
 *   one there is read as a calendar id and refused;
 * - Outlook has a page that adds a calendar "from the web", named.
 *
 * Android has no calendar app of its own that subscribes: its calendar is
 * Google's, so the Google link is the one for Android too.
 *
 * Pure: an address in, the links out.
 */
export function subscribeLinks(feed, name = '') {
  const address = String(feed || '');
  if (!/^https?:\/\//i.test(address)) return null;
  const webcal = address.replace(/^https?:\/\//i, 'webcal://');
  return {
    feed: address,
    apple: webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(address)}&name=${encodeURIComponent(String(name || 'Together'))}`,
  };
}
