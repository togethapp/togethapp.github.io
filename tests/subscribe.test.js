import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subscribeLinks } from '../src/subscribe.js';

const feed = 'https://abc.supabase.co/functions/v1/agenda/0123456789abcdef0123456789abcdef.ics';

test('Apple gets the same address as webcal', () => {
  assert.equal(subscribeLinks(feed).apple, 'webcal://abc.supabase.co/functions/v1/agenda/0123456789abcdef0123456789abcdef.ics');
});

test('Google gets the webcal address in cid, encoded', () => {
  const google = new URL(subscribeLinks(feed).google);
  assert.equal(google.origin, 'https://calendar.google.com');
  assert.equal(google.searchParams.get('cid'), subscribeLinks(feed).apple);
});

test('Outlook gets the https address and the group name', () => {
  const outlook = new URL(subscribeLinks(feed, 'Les Skitcheurs & co').outlook);
  assert.equal(outlook.searchParams.get('url'), feed);
  assert.equal(outlook.searchParams.get('name'), 'Les Skitcheurs & co');
});

test('the plain address is kept for any other calendar', () => {
  assert.equal(subscribeLinks(feed).feed, feed);
});

test('no address, no links', () => {
  assert.equal(subscribeLinks(''), null);
  assert.equal(subscribeLinks('javascript:alert(1)'), null);
});
