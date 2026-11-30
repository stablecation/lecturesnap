(() => {
  if (window.__lectureSnapLoaded) return;
  window.__lectureSnapLoaded = true;

  const TICK_MS = 800;
  const SW = 256;
  const INK_DIST = 55;
  const S = { running: false, pages: 0, occlusion: 0, blocked: 0, state: 'idle', method: 'person', message: '', fails: 0 };
  let SH = 144, N = SW * SH;
  let small, sctx, big, bctx, comp, cctx, tmp, tctx, maskC, mctx, best, bestCtx;
  let timer = null, busy = false, page = null, prevLum = null, hold = null, lastEmitted = null, curVideo = null;

  const qs = (s) => document.querySelector(s);
  const getVideo = () => qs('video.html5-main-video') || qs('video');
  const videoId = () => new URLSearchParams(location.search).get('v');
  const title = () => (qs('h1.ytd-watch-metadata yt-formatted-string')?.textContent || document.title.replace(/ - YouTube$/, '')).trim();
  const channel = () => (qs('ytd-watch-metadata ytd-channel-name a')?.textContent || qs('#owner #channel-name a')?.textContent || '').trim();
  const send = (msg) => new Promise((res) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? null : r));
    } catch { res(null); }
  });
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function setupCanvases(v) {
    const vw = v.videoWidth || 1280, vh = v.videoHeight || 720;
    SH = Math.max(32, Math.round(SW * vh / vw));
    N = SW * SH;
    const bw = Math.min(vw, 1920), bh = Math.round(bw * vh / vw);
    small = mk(SW, SH); sctx = small.getContext('2d', { willReadFrequently: true });
    maskC = mk(SW, SH); mctx = maskC.getContext('2d');
    big = mk(bw, bh); bctx = big.getContext('2d');
    comp = mk(bw, bh); cctx = comp.getContext('2d');
    tmp = mk(bw, bh); tctx = tmp.getContext('2d');
    best = mk(bw, bh); bestCtx = best.getContext('2d');
    prevLum = null; hold = new Uint8Array(N);
  }

  function dilate(m, r) {
    const t = new Uint8Array(N), o = new Uint8Array(N);
    for (let y = 0; y < SH; y++) {
      let run = 0;
      for (let x = -r; x < SW; x++) {
        if (x + r < SW && m[y * SW + x + r]) run++;
        if (x - r - 1 >= 0 && m[y * SW + x - r - 1]) run--;
        if (x >= 0) t[y * SW + x] = run > 0 ? 1 : 0;
      }
    }
    for (let x = 0; x < SW; x++) {
      let run = 0;
      for (let y = -r; y < SH; y++) {
        if (y + r < SH && t[(y + r) * SW + x]) run++;
        if (y - r - 1 >= 0 && t[(y - r - 1) * SW + x]) run--;
        if (y >= 0) o[y * SW + x] = run > 0 ? 1 : 0;
      }
    }
    return o;
  }

  function motionMask(lum) {
    const m = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (prevLum && Math.abs(lum[i] - prevLum[i]) > 22) hold[i] = 4;
      else if (hold[i] > 0) hold[i]--;
      m[i] = hold[i] > 0 ? 1 : 0;
    }
    prevLum = lum;
    return dilate(m, 6);
  }

  function boardColor(px, person) {
    const hist = new Uint32Array(32);
    for (let i = 0; i < N; i++) if (!person[i]) hist[px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11 >> 3]++;
    let mode = 0;
    for (let b = 1; b < 32; b++) if (hist[b] > hist[mode]) mode = b;
    let r = 0, g = 0, bl = 0, n = 0;
    for (let i = 0; i < N; i++) {
      if (person[i]) continue;
      const l = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11 >> 3;
      if (l === mode) { r += px[i * 4]; g += px[i * 4 + 1]; bl += px[i * 4 + 2]; n++; }
    }
    return n ? [r / n, g / n, bl / n] : [255, 255, 255];
  }

  function newPage(v) {
    page = {
      start: v.currentTime, last: v.currentTime, ink: new Uint8Array(N), seen: new Uint8Array(N),
      pix: null, inkCount: 0, bestScore: -1, bestTime: v.currentTime, bestOcc: 1, suspect: 0,
    };
    cctx.drawImage(big, 0, 0);
    bestCtx.drawImage(big, 0, 0);
  }

  function iou(a, b) {
    let inter = 0, uni = 0;
    for (let i = 0; i < N; i++) { if (a[i] && b[i]) inter++; if (a[i] || b[i]) uni++; }
    return uni ? inter / uni : 0;
  }

  async function emitPage(trigger) {
    if (!page || !curVideo) return false;
    const manual = trigger === 'manual';
    if (!manual && (page.inkCount < N * 0.004 || page.last - page.start < 5)) return false;
    if (!manual && lastEmitted && lastEmitted.vid === videoId() && iou(lastEmitted.ink, page.ink) > 0.85
      && page.inkCount <= lastEmitted.count * 1.05) return false;
    lastEmitted = { vid: videoId(), ink: page.ink.slice(), count: page.inkCount };
    const occ = manual ? (S.blocked || 0) : page.bestOcc;
    const payload = {
      type: 'upload', videoId: videoId(), title: title(), channel: channel(),
      timestamp: manual ? curVideo.currentTime : page.bestTime, occlusion: occ, trigger, method: S.method,
      frame: best.toDataURL('image/jpeg', 0.92),
      composite: occ > 0.02 ? comp.toDataURL('image/jpeg', 0.92) : null,
    };
    if (manual) {
      payload.frame = big.toDataURL('image/jpeg', 0.92);
      payload.composite = comp.toDataURL('image/jpeg', 0.92);
    }
    flash('Saving page…');
    const r = await send(payload);
    if (r && r.ok) { S.pages++; flash(`Page ${S.pages} saved`); }
    else flash(`Upload failed: ${(r && r.error) || 'extension not reachable'}`, true);
    render();
    return true;
  }

  function processFrame(v, px, person) {
    const lum = new Float32Array(N);
    let personCount = 0;
    for (let i = 0; i < N; i++) { lum[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11; personCount += person[i]; }
    S.occlusion = personCount / N;
    const bg = boardColor(px, person);
    const ink = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (person[i]) continue;
      const dr = px[i * 4] - bg[0], dg = px[i * 4 + 1] - bg[1], db = px[i * 4 + 2] - bg[2];
      ink[i] = Math.sqrt(dr * dr + dg * dg + db * db) > INK_DIST ? 1 : 0;
    }
    if (!page) { newPage(v); page.pix = px.slice(); }

    let visible = 0, prevInk = 0, vanished = 0, changed = 0;
    for (let i = 0; i < N; i++) {
      if (person[i]) continue;
      visible++;
      if (page.ink[i]) { prevInk++; if (!ink[i]) vanished++; }
      const j = i * 4;
      if (Math.abs(px[j] - page.pix[j]) + Math.abs(px[j + 1] - page.pix[j + 1]) + Math.abs(px[j + 2] - page.pix[j + 2]) > 120) changed++;
    }
    const vanishRatio = prevInk ? vanished / prevInk : 0;
    const changeRatio = visible ? changed / visible : 0;
    const transition = (page.inkCount > N * 0.004 && prevInk > N * 0.002 && vanishRatio > 0.55) || changeRatio > 0.5;

    if (transition) {
      page.suspect++;
      S.state = 'page-turn';
      if (page.suspect >= 2) {
        emitPage('page');
        newPage(v);
        page.pix = px.slice();
        for (let i = 0; i < N; i++) if (!person[i]) { page.ink[i] = ink[i]; page.seen[i] = 1; }
      }
      return;
    }
    page.suspect = 0;
    let score = 0, inkCount = 0;
    for (let i = 0; i < N; i++) {
      if (!person[i]) {
        const j = i * 4;
        page.pix[j] = px[j]; page.pix[j + 1] = px[j + 1]; page.pix[j + 2] = px[j + 2];
        page.ink[i] = ink[i]; page.seen[i] = 1;
        score += ink[i];
      }
      inkCount += page.ink[i];
    }
    page.inkCount = inkCount;
    page.last = v.currentTime;

    const md = mctx.createImageData(SW, SH);
    for (let i = 0; i < N; i++) { md.data[i * 4 + 3] = person[i] ? 0 : 255; }
    mctx.putImageData(md, 0, 0);
    tctx.globalCompositeOperation = 'source-over';
    tctx.clearRect(0, 0, tmp.width, tmp.height);
    tctx.drawImage(big, 0, 0);
    tctx.globalCompositeOperation = 'destination-in';
    tctx.drawImage(maskC, 0, 0, tmp.width, tmp.height);
    tctx.globalCompositeOperation = 'source-over';
    cctx.drawImage(tmp, 0, 0);

    let hiddenInk = 0;
    for (let i = 0; i < N; i++) if (person[i] && page.ink[i]) hiddenInk++;
    S.blocked = inkCount ? hiddenInk / inkCount : 0;
    if (score >= page.bestScore * 0.98) {
      page.bestScore = Math.max(score, page.bestScore);
      page.bestTime = v.currentTime;
      page.bestOcc = S.blocked;
      bestCtx.drawImage(big, 0, 0);
    }
    S.state = S.occlusion > 0.08 ? 'blocked' : 'watching';
  }

  async function tick() {
    const v = getVideo();
    if (busy || !S.running) return;
    if (!v || v.readyState < 2 || v.paused || v.ended) { S.state = v && v.paused ? 'paused' : 'waiting'; render(); return; }
    busy = true;
    try {
      if (v !== curVideo || !big || big.width !== Math.min(v.videoWidth, 1920)) { curVideo = v; setupCanvases(v); page = null; }
      sctx.drawImage(v, 0, 0, SW, SH);
      bctx.drawImage(v, 0, 0, big.width, big.height);
      const px = sctx.getImageData(0, 0, SW, SH).data;
      let person = null;
      if (S.method === 'person') {
        const r = await send({ target: 'offscreen', type: 'segment', dataUrl: small.toDataURL('image/jpeg', 0.85) });
        if (r && r.mask && r.w === SW && r.h === SH) {
          const raw = atob(r.mask);
          person = new Uint8Array(N);
          for (let i = 0; i < N; i++) person[i] = raw.charCodeAt(i) > 115 ? 1 : 0;
          person = dilate(person, 4);
          S.fails = 0;
        } else if (++S.fails > 4) {
          S.method = 'motion';
          flash('Person detector unavailable — using motion tracking');
        }
      }
      if (!person) {
        const lum = new Float32Array(N);
        for (let i = 0; i < N; i++) lum[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
        person = motionMask(lum);
      }
      processFrame(v, px, person);
    } catch (e) {
      S.state = 'error';
      flash(String(e.message || e), true);
    } finally {
      busy = false;
      render();
    }
  }

  async function start() {
    if (S.running) return;
    if (!videoId()) { flash('Open a YouTube video first', true); return; }
    const cfg = await send({ type: 'config' });
    if (!cfg || !cfg.connected) { flash('Not connected — paste your connection code in the extension popup', true); }
    await send({ type: 'ensureOffscreen' });
    S.running = true; S.method = 'person'; S.fails = 0; page = null; lastEmitted = null;
    timer = setInterval(tick, TICK_MS);
    flash('Capturing — finished pages save automatically');
    render();
  }

  async function stop(save = true) {
    if (!S.running) return;
    S.running = false;
    clearInterval(timer);
    if (save) await emitPage('end');
    page = null;
    S.state = 'idle';
    render();
  }

  async function snapNow() {
    if (!curVideo || !page) {
      const v = getVideo();
      if (!v) return;
      curVideo = v; setupCanvases(v);
      bctx.drawImage(v, 0, 0, big.width, big.height);
      newPage(v);
    }
    await emitPage('manual');
  }

  // ---------- on-page overlay ----------
  let host, root, flashTimer;
  function ensureOverlay() {
    if (host && document.body.contains(host)) return;
    host = document.createElement('div');
    host.id = 'lecturesnap-overlay';
    host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      .w{font:500 12px/1.3 ui-sans-serif,system-ui,sans-serif;color:#e2e8f0;background:rgba(11,15,25,.88);backdrop-filter:blur(14px);
         border:1px solid rgba(99,102,241,.35);border-radius:14px;padding:10px 12px;min-width:230px;box-shadow:0 12px 32px rgba(0,0,0,.45)}
      .r{display:flex;align-items:center;gap:8px}.t{font-weight:700;letter-spacing:.02em}.sp{flex:1}
      .d{width:8px;height:8px;border-radius:9px;background:#64748b}.d.on{background:#34d399;box-shadow:0 0 0 4px rgba(52,211,153,.18)}
      .d.blk{background:#fbbf24;box-shadow:0 0 0 4px rgba(251,191,36,.18)}
      .m{font-family:ui-monospace,monospace;color:#94a3b8;font-size:11px;margin-top:6px}
      .bar{height:4px;background:#1e293b;border-radius:4px;margin-top:6px;overflow:hidden}.bar i{display:block;height:100%;background:#fbbf24;transition:width .3s}
      button{font:600 11px ui-sans-serif,system-ui;border:0;border-radius:999px;padding:5px 10px;cursor:pointer;color:#fff;background:#4f46e5}
      button.g{background:#1e293b;color:#cbd5e1;border:1px solid #334155}button:hover{filter:brightness(1.12)}
      .f{margin-top:6px;color:#a5b4fc;font-size:11px}.f.e{color:#fca5a5}.x{background:none;color:#64748b;padding:0 4px}
    </style><div class="w"><div class="r"><span class="d" id="dot"></span><span class="t">LectureSnap</span><span class="sp"></span>
      <button class="g" id="snap" title="Save this frame now">Snap</button><button id="tog">Start</button><button class="x" id="hide" title="Hide">×</button></div>
      <div class="m" id="meta"></div><div class="bar"><i id="occ" style="width:0"></i></div><div class="f" id="flash"></div></div>`;
    root.getElementById('tog').onclick = () => (S.running ? stop() : start());
    root.getElementById('snap').onclick = snapNow;
    root.getElementById('hide').onclick = () => { host.style.display = 'none'; };
    document.body.appendChild(host);
  }

  const STATE_TEXT = {
    idle: 'Ready', watching: 'Board clear — tracking page', blocked: 'Teacher blocking — waiting for clear view',
    'page-turn': 'Page turn detected', paused: 'Video paused', waiting: 'Waiting for video', error: 'Error',
  };

  function render() {
    if (!videoId()) { if (host) host.style.display = 'none'; return; }
    ensureOverlay();
    if (!S.running && S.pages === 0 && host.dataset.hidden === '1') return;
    root.getElementById('dot').className = 'd' + (S.running ? (S.state === 'blocked' ? ' blk' : ' on') : '');
    root.getElementById('tog').textContent = S.running ? 'Stop' : 'Start';
    const occ = Math.round(S.occlusion * 100);
    root.getElementById('meta').textContent = `${STATE_TEXT[S.state] || S.state} · ${S.pages} pages · teacher ${occ}%${S.running ? ` · hiding ${Math.round((S.blocked || 0) * 100)}% of writing` : ''}${S.method === 'motion' ? ' · motion' : ''}`;
    root.getElementById('occ').style.width = `${Math.min(100, occ)}%`;
  }

  function flash(text, err) {
    S.message = text;
    ensureOverlay();
    const el = root.getElementById('flash');
    el.textContent = text;
    el.className = 'f' + (err ? ' e' : '');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { el.textContent = ''; }, 4000);
  }

  document.addEventListener('seeking', (e) => {
    if (S.running && e.target === curVideo && page) { emitPage('seek'); page = null; }
  }, true);
  window.addEventListener('yt-navigate-start', () => { if (S.running) stop(true); });
  window.addEventListener('yt-navigate-finish', () => { S.pages = 0; lastEmitted = null; render(); });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.target !== 'content') return;
    const status = () => ({ ...S, videoId: videoId(), title: title() });
    if (msg.type === 'start') start().then(() => reply(status()));
    else if (msg.type === 'stop') stop().then(() => reply(status()));
    else if (msg.type === 'snap') snapNow().then(() => reply(status()));
    else { if (host) host.style.display = ''; render(); reply(status()); }
    return true;
  });

  render();
})();
