export function consumeFreshStart(url) {
  if (url.searchParams.get('fresh') !== '1') return false;
  url.searchParams.delete('fresh');
  history.replaceState(history.state, '', url);
  return true;
}

export function buildInviteUrl(page, galaxy, system, room) {
  const invite = new URL(page);
  invite.search = '';
  invite.hash = '';
  if (galaxy) invite.searchParams.set('galaxy', galaxy);
  if (system) invite.searchParams.set('system', system);
  if (room) invite.searchParams.set('room', room);
  return invite.href;
}

export async function copyInvite(link) {
  try {
    await navigator.clipboard.writeText(link);
    return { link, copied: true };
  } catch {
    // Clipboard access can be unavailable on mobile or denied by the user.
    return { link, copied: false };
  }
}

export function resetSession(customRoom, clearSave) {
  const prompt = customRoom
    ? 'Restart this room session? Unsaved progress in this room will be lost. Your local save is safe.'
    : 'Erase your local game and start over? This removes your ship, cargo and exploration progress.';
  if (!window.confirm(prompt)) return;
  if (!customRoom && !clearSave()) return false;
  const url = new URL(location.href);
  for (const key of ['galaxy', 'system', 'fresh']) url.searchParams.delete(key);
  location.replace(url);
  return true;
}
