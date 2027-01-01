import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInviteUrl } from '../../src/ui/sessionActions.js';

test('room invites keep the Pages path and share only the selected destination', () => {
  const current = 'https://game.example/ManifestDestiny/?fresh=1&callsign=Tom&room=old&galaxy=old&system=old#data';
  assert.equal(buildInviteUrl(current), 'https://game.example/ManifestDestiny/');
  const invite = new URL(buildInviteUrl(current, 'gal-1', 'star:14', 'friends'));
  assert.deepEqual(Object.fromEntries(invite.searchParams), {
    galaxy: 'gal-1', system: 'star:14', room: 'friends'
  });
  assert.equal(invite.hash, '');
});
