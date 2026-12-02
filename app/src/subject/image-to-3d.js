// Photo -> 3D model. Sends an image to a self-hosted TRELLIS server (a
// pre-trained image-to-3D model, not our code) and gets back a textured .glb,
// which then goes through the normal mesh-subject path.
//
// The API key is NOT in the repo: this site is public. It comes from
// ?trellisKey=... once (then remembered in localStorage) or the key field in
// the panel.

const ENDPOINT = 'https://ollama.madebypranav.dev/upstream/trellis/generate';
const PARAMS = 'seed=42&simplify=0.95&texture_size=1024';
const KEY_STORE = 'snowcase.trellisKey';
const TIMEOUT_MS = 15 * 60 * 1000;   // generation can take several minutes

export function getKey() {
  const q = new URLSearchParams(location.search).get('trellisKey');
  if (q) setKey(q);
  try { return q || localStorage.getItem(KEY_STORE) || ''; } catch { return q || ''; }
}

export function setKey(key) {
  try { localStorage.setItem(KEY_STORE, key.trim()); } catch { /* private mode */ }
}

// Returns a Blob containing the generated .glb.
export async function imageToGlb(file, key) {
  const body = new FormData();
  body.append('image', file, file.name || 'image.png');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ENDPOINT}?${PARAMS}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 200);
      throw new Error(`server said ${res.status}${text ? `: ${text}` : ''}`);
    }
    return await res.blob();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('timed out after 15 minutes');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
