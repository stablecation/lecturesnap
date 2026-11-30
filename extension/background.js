import { DEFAULT_API } from './config.js';

const lectureCache = {};

async function getConfig() {
  const c = await chrome.storage.local.get(['api', 'token']);
  return { api: (c.api || DEFAULT_API).replace(/\/$/, ''), token: c.token || '' };
}

async function ensureOffscreen() {
  if (chrome.offscreen.hasDocument && await chrome.offscreen.hasDocument()) return;
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Runs on-device person segmentation to find when the teacher is not blocking the board.',
    });
  } catch (e) {
    if (!String(e).includes('single offscreen')) throw e;
  }
}

async function apiFetch(path, opts = {}) {
  const { api, token } = await getConfig();
  if (!token) throw new Error('Not connected — open the LectureSnap popup and paste your connection code.');
  const res = await fetch(`${api}/api${path}`, { ...opts, headers: { ...(opts.headers || {}), 'X-Extension-Token': token } });
  if (!res.ok) {
    const err = new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function lectureId(msg, fresh) {
  if (!fresh && lectureCache[msg.videoId]) return lectureCache[msg.videoId];
  const r = await apiFetch('/lectures/upsert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ video_id: msg.videoId, title: msg.title, channel: msg.channel }),
  });
  lectureCache[msg.videoId] = r.id;
  return r.id;
}

async function upload(msg, retry = true) {
  const id = await lectureId(msg, !retry);
  const fd = new FormData();
  fd.append('frame', await (await fetch(msg.frame)).blob(), 'frame.jpg');
  if (msg.composite) fd.append('composite', await (await fetch(msg.composite)).blob(), 'composite.jpg');
  fd.append('timestamp', String(msg.timestamp));
  fd.append('occlusion', String(msg.occlusion));
  fd.append('trigger', msg.trigger);
  fd.append('method', msg.method);
  try {
    const snap = await apiFetch(`/lectures/${id}/snapshots`, { method: 'POST', body: fd });
    const { totalSaved = 0 } = await chrome.storage.local.get('totalSaved');
    await chrome.storage.local.set({ totalSaved: totalSaved + 1 });
    return { ok: true, snap, lectureId: id };
  } catch (e) {
    if (e.status === 404 && retry) return upload(msg, false);
    throw e;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  if (msg.target === 'offscreen') return;
  const run = (p) => { p.then(send).catch((e) => send({ ok: false, error: String(e.message || e) })); return true; };
  if (msg.type === 'ensureOffscreen') return run(ensureOffscreen().then(() => ({ ok: true })));
  if (msg.type === 'upload') return run(upload(msg));
  if (msg.type === 'ping') return run(apiFetch('/extension/ping'));
  if (msg.type === 'config') return run(getConfig().then((c) => ({ api: c.api, connected: !!c.token })));
});
