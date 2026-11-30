import { DEFAULT_API } from './config.js';

const $ = (id) => document.getElementById(id);
let tab = null;

function decodeCode(code) {
  const raw = code.trim();
  try {
    const obj = JSON.parse(atob(raw));
    if (obj.key) return { api: (obj.api || DEFAULT_API).replace(/\/$/, ''), token: obj.key };
  } catch {}
  if (raw.startsWith('ls_')) return { api: DEFAULT_API, token: raw };
  return null;
}

async function showConnected() {
  const { api } = await chrome.storage.local.get('api');
  $('connect').classList.add('hidden');
  $('main').classList.remove('hidden');
  $('dash').href = (api || DEFAULT_API).replace(/\/$/, '');
  const r = await chrome.runtime.sendMessage({ type: 'ping' });
  const pill = $('conn');
  if (r && r.ok) { pill.textContent = 'Connected'; pill.className = 'pill ok'; }
  else { pill.textContent = 'Key invalid'; pill.className = 'pill warn'; }
  await refreshTab();
}

function showConnect() {
  $('main').classList.add('hidden');
  $('connect').classList.remove('hidden');
  $('conn').textContent = 'Offline';
  $('conn').className = 'pill warn';
}

async function sendToTab(type) {
  if (!tab) return null;
  try {
    return await chrome.tabs.sendMessage(tab.id, { target: 'content', type });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    return chrome.tabs.sendMessage(tab.id, { target: 'content', type });
  }
}

function paint(s) {
  const isWatch = tab && /youtube\.com\/watch/.test(tab.url || '');
  $('toggle').disabled = !isWatch;
  $('snap').disabled = !isWatch;
  if (!isWatch || !s) {
    $('tabState').textContent = isWatch ? 'Ready' : 'Not a video';
    $('tabState').className = 'pill';
    $('vtitle').textContent = isWatch ? (tab.title || '').replace(/ - YouTube$/, '') : 'Open a YouTube lecture';
    return;
  }
  $('vtitle').textContent = s.title || tab.title;
  $('tabState').textContent = s.running ? (s.state === 'blocked' ? 'Waiting' : 'Capturing') : 'Ready';
  $('tabState').className = 'pill ' + (s.running ? (s.state === 'blocked' ? 'warn' : 'live') : '');
  const occ = Math.round((s.occlusion || 0) * 100);
  $('occBar').style.width = `${occ}%`;
  $('occTxt').textContent = `Teacher in frame: ${s.running ? occ + '%' : '—'}`;
  $('pages').textContent = `${s.pages} page${s.pages === 1 ? '' : 's'}`;
  $('toggle').textContent = s.running ? 'Stop & save' : 'Start capture';
}

async function refreshTab() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isWatch = tab && /youtube\.com\/watch/.test(tab.url || '');
  paint(isWatch ? await sendToTab('status').catch(() => null) : null);
}

$('save').onclick = async () => {
  const parsed = decodeCode($('code').value);
  if (!parsed) { $('connErr').textContent = 'That code does not look right — copy it again from the web app.'; return; }
  await chrome.storage.local.set(parsed);
  const r = await chrome.runtime.sendMessage({ type: 'ping' });
  if (!r || !r.ok) { $('connErr').textContent = `Could not connect: ${(r && r.error) || 'unknown error'}`; return; }
  showConnected();
};

$('toggle').onclick = async () => {
  const s = await sendToTab('status');
  paint(await sendToTab(s && s.running ? 'stop' : 'start'));
};
$('snap').onclick = async () => paint(await sendToTab('snap'));
$('disconnect').onclick = async () => { await chrome.storage.local.remove(['token', 'api']); showConnect(); };

(async () => {
  const { token } = await chrome.storage.local.get('token');
  if (token) showConnected(); else showConnect();
  setInterval(() => { if (!$('main').classList.contains('hidden')) refreshTab(); }, 1500);
})();
