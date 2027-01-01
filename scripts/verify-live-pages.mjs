// Production smoke verifier for live GitHub Pages deployment.
const BASE_URL = process.env.PAGES_URL || 'https://ubernaut.github.io/ManifestDestiny/';

async function checkUrl(url, expectNonEmpty = true) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const text = await res.text();
  if (expectNonEmpty && text.trim().length === 0) {
    throw new Error(`Empty response body for ${url}`);
  }
  return text;
}

async function main() {
  const html = await checkUrl(BASE_URL);
  const assets = [];
  for (const m of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) {
    assets.push(m[1].replace(/^\.\//, ''));
  }
  if (assets.length === 0) {
    throw new Error('No ./assets/* references found in live index.html');
  }
  const checked = new Set();
  const queue = [...assets];
  while (queue.length > 0) {
    const rel = queue.shift();
    if (checked.has(rel)) continue;
    checked.add(rel);
    const body = await checkUrl(`${BASE_URL}${rel}`);
    console.log(`[verify-live-pages] OK ${rel} (${(body.length / 1024).toFixed(1)} KiB)`);
    if (rel.endsWith('.js')) {
      for (const m of body.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g)) {
        const chunkRel = `assets/${m[1].replace(/^\.\//, '')}`;
        if (!checked.has(chunkRel)) queue.push(chunkRel);
      }
    }
  }
  const relayJson = await checkUrl(`${BASE_URL}relay-config.json`);
  const parsed = JSON.parse(relayJson);
  if (!Array.isArray(parsed.bootstrapPeers) || parsed.bootstrapPeers.length === 0) {
    throw new Error('relay-config.json missing bootstrapPeers');
  }
  console.log(`[verify-live-pages] OK relay-config.json (${parsed.bootstrapPeers.length} peer)`);
  const faviconSvg = await checkUrl(`${BASE_URL}favicon.svg`);
  if (!faviconSvg.includes('<svg')) {
    throw new Error('favicon.svg did not return valid SVG content');
  }
  console.log(`[verify-live-pages] OK favicon.svg (${faviconSvg.length} B)`);
  console.log(`[verify-live-pages] ALL LIVE ASSETS OK — ${BASE_URL}`);
}

main().catch((err) => {
  console.error('[verify-live-pages] FAIL:', err?.message || err);
  process.exit(1);
});
