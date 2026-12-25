/* ============ 三个版本共用的脚本：下雪、计数、密码锁、回忆卡、信、提示 ============ */
(function () {
  const C = window.XMAS_CONFIG;
  const N = C.memories.length;
  // 每段回忆可以放一张（photo）或几张（photos），第一张挂在树上
  C.memories.forEach((m) => { m.photos = (m.photos && m.photos.length) ? m.photos : (m.photo ? [m.photo] : []); m.photo = m.photos[0] || ""; });

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function h(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  const PH = [["#f7a9b8", "#c9617a"], ["#ffd59a", "#e0864a"], ["#a8d8f0", "#4f86c6"], ["#c6b6f2", "#7a5fc0"],
              ["#b5e3c4", "#3f9a6c"], ["#ffc2a8", "#d0574f"], ["#f5e1a4", "#c49a3a"], ["#bcd3f7", "#6c7fd6"]];

  function fmtDate(s, short) {
    const [y, m, d] = s.split("-").map(Number);
    return short ? `${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")}` : `${y} 年 ${m} 月 ${d} 日`;
  }
  // 线上加密版：照片进门后在后台解密，解开的 blob 地址放在 window.XMEDIA（没解开时为空）；
  // XMEDIA_READY(p) 返回 Promise<地址>，没解开就插队先解。本地预览没有加密，直接用原路径
  const media = (p) => (window.XMEDIA ? window.XMEDIA[p] || "" : p);
  const mediaReady = (p) => (window.XMEDIA_READY ? window.XMEDIA_READY(p) : Promise.resolve(p));
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  function photoHTML(i) {
    const m = C.memories[i];
    // .mp4 会变成能点开播放的视频，封面用同名 .jpg；还没解开的先空着、加 xt-ld（奶白底 + 呼吸光），由 hydrate() 换上
    const one = (p) => {
      const vid = /\.mp4$/i.test(p), cover = vid ? p.replace(/\.mp4$/i, ".jpg") : p, u = media(cover), ld = u ? "" : "xt-ld";
      return vid
        ? `<video class="${ld}" data-p="${esc(p)}" data-c="${esc(cover)}"${media(p) ? ` src="${esc(media(p))}"` : ""}${u ? ` poster="${esc(u)}"` : ""}${media(p) ? " controls" : ""} playsinline preload="none"></video>`   // 视频本体解开前不显示播放条（点了也播不了，还会盖一层深灰）
        : `<img class="${ld}" data-c="${esc(p)}" src="${u ? esc(u) : BLANK}" alt="${u ? esc(m.title) : ""}">`;   // 空着时放一张透明小图，不然浏览器会画一圈灰边
    };
    if (m.photos.length > 1) return `<div class="xt-strip">${m.photos.map(one).join("")}</div>` +
      `<button type="button" class="xt-parr prev" aria-label="上一张" hidden>‹</button><button type="button" class="xt-parr next" aria-label="下一张">›</button>` +
      `<div class="xt-pidx">1 / ${m.photos.length}</div>`;
    if (m.photo) return one(m.photo);
    const g = PH[i % PH.length];
    return `<div class="xt-ph" style="background:linear-gradient(135deg,${g[0]},${g[1]})"><span>${m.emoji || "📷"}</span><small>照片待放</small></div>`;
  }
  // 线上版：把卡里还没解开的照片/视频排队，正在看的那张最先（视频本体排在所有封面后面），解开一张淡入一张
  function hydrate(ph, k, title) {
    if (!window.XMEDIA_READY) return;
    ph.classList.add("xt-enc");
    const els = [...ph.querySelectorAll("[data-c]")], jobs = [];
    const add = (el, isVid) => {
      if (isVid ? el.getAttribute("src") : !el.classList.contains("xt-ld")) return;
      jobs.push([isVid ? el.dataset.p : el.dataset.c, (u) => {
        if (!u) return;
        if (isVid) { el.src = u; el.controls = true; return; }
        el.classList.remove("xt-ld");
        if (el.tagName === "VIDEO") { el.poster = u; return; }
        el.onload = () => el.classList.add("xt-in"); el.alt = title; el.src = u;
      }]);
    };
    const cur = els[k] || els[0];
    if (cur) { add(cur, false); if (cur.tagName === "VIDEO") add(cur, true); }
    els.forEach((el) => el !== cur && add(el, false));
    els.forEach((el) => el !== cur && el.tagName === "VIDEO" && add(el, true));
    // XMEDIA_READY 每次都插到队伍最前面，所以倒着叫：最后叫的最先解
    jobs.reverse().forEach(([p, apply]) => mediaReady(p).then(apply));
  }
  // 滑到某一张时，它要是还没解开就让它插队
  function bump(el) {
    if (!el || !window.XMEDIA_READY || !el.dataset || !el.dataset.c) return;
    if (el.tagName === "VIDEO" && !el.getAttribute("src")) window.XMEDIA_READY(el.dataset.p);
    if (el.classList.contains("xt-ld")) window.XMEDIA_READY(el.dataset.c);
  }

  /* ---------- 看过哪些回忆（刷新后也记得；网址加 ?reset 可清空） ---------- */
  const key = "xmas-viewed-" + (document.body.dataset.page || "x");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  if (/[?&]reset/.test(location.search)) store.del(key);
  let viewed = new Set();
  try { viewed = new Set(JSON.parse(store.get(key) || "[]")); } catch (e) {}
  function markViewed(i) { viewed.add(i); store.set(key, JSON.stringify([...viewed])); }
  const isViewed = (i) => viewed.has(i);
  const viewedCount = () => viewed.size;
  const allViewed = () => viewed.size >= N;

  /* ---------- 下雪 ---------- */
  function initSnow(opts = {}) {
    const cv = document.createElement("canvas");
    cv.className = "xt-snow";
    if (opts.z != null) cv.style.zIndex = opts.z;
    document.body.append(cv);
    const ctx = cv.getContext("2d");
    let w = 0, hgt = 0, flakes = [];
    const mk = (init) => ({ x: Math.random() * w, y: init ? Math.random() * hgt : -8, r: Math.random() * 2.1 + 0.6,
      s: Math.random() * 0.5 + 0.35, a: Math.random() * 6.28, o: Math.random() * 0.5 + 0.35 });
    function size() {
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = innerWidth; hgt = innerHeight;
      cv.width = w * d; cv.height = hgt * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.round(Math.min(130, (w * hgt) / 5200) * (opts.density || 1));
      while (flakes.length < n) flakes.push(mk(true));
      flakes.length = n;
    }
    let last = performance.now();
    function tick(t) {
      const dt = Math.min(50, t - last) / 16.7; last = t;
      ctx.clearRect(0, 0, w, hgt); ctx.fillStyle = "#fff";
      for (const f of flakes) {
        f.y += f.s * dt * (f.r * 0.45 + 0.6); f.a += 0.012 * dt; f.x += Math.sin(f.a) * 0.35 * dt;
        if (f.y > hgt + 6) Object.assign(f, mk(false));
        ctx.globalAlpha = f.o; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(tick);
    }
    addEventListener("resize", size); size(); requestAnimationFrame(tick);
  }

  /* ---------- 在一起计数 ---------- */
  function initCounter(el) {
    if (!el) return;
    const since = new Date(C.togetherSince).getTime();
    function up() {
      let s = Math.max(0, Math.floor((Date.now() - since) / 1000));
      const d = Math.floor(s / 86400); s %= 86400;
      const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
      el.innerHTML = `我们已经在一起 <b>${d}</b> 天 <b>${hh}</b> 时 <b>${mm}</b> 分 <b>${String(ss).padStart(2, "0")}</b> 秒`;
    }
    up(); setInterval(up, 1000);
  }

  /* ---------- 开场密码锁 ---------- */
  function initLock(onDone) {
    const done = () => { onDone && onDone(); };
    const pw = String(C.password || "");
    if (!pw) return done();
    try { if (sessionStorage.getItem("xmas-unlocked") === pw) return done(); } catch (e) {}
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
    const lock = h(`<div class="xt-lock" role="dialog" aria-label="输入密码">
      <div class="xt-lock-inner">
        <div class="xt-lock-script">For you</div>
        <h1>给${esc(C.to)}的圣诞礼物</h1>
        <p>${esc(C.passwordHint || "输入密码")}</p>
        <div class="xt-dots">${"<i></i>".repeat(pw.length)}</div>
        <div class="xt-pad">${keys.map((k) => k === "" ? "<span></span>" :
          `<button type="button" class="${k === "⌫" ? "ghost" : ""}" data-k="${k}" aria-label="${k === "⌫" ? "删除" : k}">${k}</button>`).join("")}</div>
        ${C.demo ? `<p class="xt-demo">预览版 · 示例密码 ${esc(pw)}</p>` : ""}
      </div></div>`);
    document.body.append(lock);
    const root = document.documentElement, prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";            // 锁着的时候背后的页面不能滑
    scrollTo(0, 0);
    const dots = [...lock.querySelectorAll(".xt-dots i")];
    const inner = lock.querySelector(".xt-lock-inner");
    let val = "", busy = false;
    const paint = () => dots.forEach((d, i) => d.classList.toggle("on", i < val.length));
    lock.querySelector(".xt-pad").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || busy) return;
      const k = b.dataset.k;
      if (k === "⌫") val = val.slice(0, -1); else if (val.length < pw.length) val += k;
      paint();
      if (val.length === pw.length) {
        busy = true;
        setTimeout(() => {
          if (val === pw) {
            try { sessionStorage.setItem("xmas-unlocked", pw); } catch (e) {}
            lock.classList.add("gone"); root.style.overflow = prevOverflow; done();
            setTimeout(() => lock.remove(), 1000);
          } else {
            inner.classList.remove("xt-shake"); void inner.offsetWidth; inner.classList.add("xt-shake");
            if (navigator.vibrate) navigator.vibrate(120);
            setTimeout(() => { val = ""; paint(); busy = false; }, 420);
          }
        }, 160);
      }
    });
  }

  /* ---------- 回忆卡片 ---------- */
  let modal, cur = -1, closeCb = null, viewCb = null;
  function ensureModal() {
    if (modal) return modal;
    modal = h(`<div class="xt-modal" role="dialog" aria-modal="true">
      <div class="xt-backdrop"></div>
      <div class="xt-stack"><div class="xt-tl"></div>
      <div class="xt-polaroid">
        <button class="xt-close" type="button" aria-label="关闭">×</button>
        <div class="xt-photo"></div>
        <div class="xt-caption"><div class="xt-date"></div><h3></h3><p></p></div>
        <div class="xt-nav"><button class="prev" type="button" aria-label="上一段">‹</button><span class="idx"></span><button class="next" type="button" aria-label="下一段">›</button></div>
      </div></div></div>`);
    document.body.append(modal);
    modal.querySelector(".xt-backdrop").onclick = closeMemory;
    modal.querySelector(".xt-close").onclick = closeMemory;
    modal.querySelector(".prev").onclick = () => go(-1);
    modal.querySelector(".next").onclick = () => go(1);
    const pol = modal.querySelector(".xt-polaroid");
    let sx = null;
    pol.addEventListener("touchstart", (e) => { sx = e.target.closest(".xt-strip") ? null : e.touches[0].clientX; }, { passive: true });
    pol.addEventListener("touchend", (e) => {
      if (sx == null || modal.querySelector(".xt-nav").classList.contains("hidden")) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    });
    addEventListener("keydown", (e) => {
      if (!modal.classList.contains("show")) return;
      if (e.key === "Escape") closeMemory();
      const strip = modal.querySelector(".xt-strip");
      if (strip && (e.key === "ArrowLeft" || e.key === "ArrowRight")) strip.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * strip.clientWidth, behavior: "smooth" });
    });
    return modal;
  }
  function fill(i, k0) {
    const m = C.memories[i]; cur = i;
    const ph = modal.querySelector(".xt-photo"); ph.innerHTML = photoHTML(i);
    hydrate(ph, k0 || 0, m.title);
    const strip = ph.querySelector(".xt-strip");
    ph.classList.toggle("multi", !!strip);
    if (strip) {
      // 照片左右箭头（笔记本上用鼠标点），手机上照样可以滑
      const step = (d) => strip.scrollBy({ left: d * strip.clientWidth, behavior: "smooth" });
      ph.querySelector(".xt-parr.prev").onclick = (e) => { e.stopPropagation(); step(-1); };
      ph.querySelector(".xt-parr.next").onclick = (e) => { e.stopPropagation(); step(1); };
    }
    if (strip) strip.addEventListener("scroll", () => {
      const k = Math.round(strip.scrollLeft / strip.clientWidth), n = m.photos.length;
      ph.querySelector(".xt-pidx").textContent = `${k + 1} / ${n}`;
      ph.querySelector(".xt-parr.prev").hidden = k <= 0;
      ph.querySelector(".xt-parr.next").hidden = k >= n - 1;
      bump(strip.children[k]);
      ph.querySelectorAll("video").forEach((v, j) => { if (strip.children[k] !== v && !v.paused) v.pause(); });
    }, { passive: true });
    modal.querySelector(".xt-date").textContent = fmtDate(m.date);
    modal.querySelector("h3").textContent = m.title;
    modal.querySelector(".xt-caption p").textContent = m.text;
    modal.querySelector(".idx").textContent = `${i + 1} / ${N}`;
    modal.querySelector(".prev").disabled = i === 0;
    modal.querySelector(".next").disabled = i === N - 1;
    markViewed(i);
    modal.querySelector(".xt-tl").innerHTML = C.memories.map((mm, j) =>
      `<i class="${j === i ? "cur" : viewed.has(j) ? "seen" : ""}"></i>`).join("") + `<span>${m.date.slice(0, 4)}</span>`;
    viewCb && viewCb(i);
  }
  function go(d) {
    const j = cur + d; if (j < 0 || j >= N) return;
    const pol = modal.querySelector(".xt-polaroid");
    pol.classList.remove("swap"); void pol.offsetWidth; pol.classList.add("swap");
    fill(j);
  }
  function openMemory(i, opts = {}) {
    ensureModal();
    closeCb = opts.onClose || null; viewCb = opts.onView || null;
    modal.querySelector(".xt-nav").classList.toggle("hidden", opts.nav === false);
    fill(i, opts.photo);
    const strip = modal.querySelector(".xt-strip");
    if (strip && opts.photo) strip.scrollLeft = opts.photo * strip.clientWidth;
    requestAnimationFrame(() => modal.classList.add("show"));
  }
  function closeMemory() {
    if (!modal) return;
    modal.querySelectorAll("video").forEach((v) => v.pause());
    modal.classList.remove("show");
    const cb = closeCb; closeCb = null;
    cb && setTimeout(() => cb(cur), 250);
  }

  /* ---------- 圣诞信 ---------- */
  function openLetter(opts = {}) {
    const L = C.letter;
    const lines = [`${esc(C.to)}：`, ...L.paragraphs.map(esc)];
    const el = h(`<div class="xt-modal" role="dialog" aria-modal="true">
      <div class="xt-backdrop"></div>
      <div class="xt-letter">
        <button class="xt-close" type="button" aria-label="关闭">×</button>
        <div class="xt-letter-top">Merry Christmas</div>
        <h2>${esc(L.title)}</h2>
        ${lines.map((p) => `<p class="ln">${p}</p>`).join("")}
        <p class="ln sign">${esc(L.sign)}</p>
        ${opts.after || ""}
      </div></div>`);
    document.body.append(el);
    const close = () => { el.classList.remove("show"); setTimeout(() => el.remove(), 500); opts.onClose && opts.onClose(); };
    el.querySelector(".xt-backdrop").onclick = close;
    el.querySelector(".xt-close").onclick = close;
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("show")));
    const ps = [...el.querySelectorAll(".ln")];
    ps.forEach((p, i) => setTimeout(() => p.classList.add("in"), 500 + i * 650));
    const extra = el.querySelector(".xt-coupons");
    if (extra) setTimeout(() => extra.classList.add("in"), 500 + ps.length * 650);
    window.SFX && SFX.sfx("paper", { vol: 0.7 });   // 拆信的纸声（真录音）
    voiceBtn(el);
    opts.onOpen && opts.onOpen(el);
    return el;
  }
  /* 心怡的语音：她用 iPhone 语音备忘录录一段，放进 voice/ 文件夹，叫 xinyi.m4a 或 xinyi.mp3（线上版 deploy.cjs 会加密，boot.js 解开）。
     有这段语音，信纸最上面就出现一个“▶ 听心怡说”的小胶囊按钮：点一下播放，再点暂停；播放时背景音乐压低（XMusic.duck），播完、暂停、关信都会恢复。
     没有文件就不出按钮。用 Web Audio 解码播放（m4a 在 iPhone 和电脑上都能解；不用 <audio>，免得 blob 地址没写类型时 Safari 不认） */
  let voiceBuf = null, voiceTry = null, vCtx = null;
  const voiceCtx = () => { const AC = window.AudioContext || window.webkitAudioContext; return window.__xctx || window.__xtraCtx || vCtx || (AC ? (vCtx = new AC()) : null); };
  function voiceLoad() {
    if (voiceBuf) return Promise.resolve(voiceBuf);
    if (voiceTry) return voiceTry;
    const ctx = voiceCtx(); if (!ctx) return Promise.resolve(null);
    const names = ["voice/xinyi.m4a", "voice/xinyi.mp3"];
    const grab = (u) => fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const pick = window.XMEDIA_READY   // 线上版：不在加密清单里会给 null，就是没有这段语音
      ? Promise.all(names.map((p) => window.XMEDIA_READY(p))).then((us) => { const u = us.find(Boolean); return u ? grab(u) : null; })
      : grab(names[0]).then((ab) => ab || grab(names[1]));
    voiceTry = pick.then((ab) => (ab ? new Promise((res) => ctx.decodeAudioData(ab, res, () => res(null))) : null))
      .then((b) => { voiceBuf = b; voiceTry = b ? voiceTry : null; return b; }).catch(() => (voiceTry = null));
    return voiceTry;
  }
  function voiceBtn(el) {
    const box = el.querySelector(".xt-letter"); if (!box) return;
    voiceLoad().then((buf) => {
      if (!buf || !el.isConnected) return;
      const ctx = voiceCtx(), mm = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
      // 外面套一层整宽的行，按钮绝对定位居中（右上角的 × 是浮动的，直接 margin:auto 会被它挤得偏左）
      const row = document.createElement("div"); row.style.cssText = "position:relative;height:36px;margin:0 0 8px";
      const b = document.createElement("button"); b.type = "button";
      b.style.cssText = "position:absolute;left:50%;top:0;white-space:nowrap;padding:7px 18px;border-radius:999px;border:1px solid rgba(200,145,63,.45);background:#fffaf0;color:#c8913f;font:600 14px/1.4 var(--serif,serif);letter-spacing:.08em;box-shadow:0 3px 10px rgba(200,145,63,.18);cursor:pointer;opacity:0;transform:translate(-50%,-4px);transition:opacity .6s,transform .6s,background .3s";
      row.append(b); box.insertBefore(row, box.querySelector(".xt-letter-top"));
      requestAnimationFrame(() => { b.style.opacity = 1; b.style.transform = "translate(-50%,0)"; });
      let src = null, t0 = 0, at = 0, tick = 0;
      const label = () => { b.textContent = src ? `❚❚ 心怡在说… ${mm(at + ctx.currentTime - t0)}` : at > 0 ? `▶ 接着听 · ${mm(buf.duration - at)}` : `▶ 听心怡说 · ${mm(buf.duration)}`; b.style.background = src ? "#fdf1dc" : "#fffaf0"; };
      const stop = (done) => {
        if (!src) return; const s = src; src = null; s.onended = null; try { s.stop(); } catch (e) {}
        at = done ? 0 : Math.min(buf.duration, at + ctx.currentTime - t0); clearInterval(tick);
        window.XMusic && XMusic.duck(false); label();
      };
      b.onclick = (e) => {
        e.stopPropagation();
        if (src) return stop(false);
        if (ctx.state === "suspended") ctx.resume();
        src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
        src.onended = () => stop(true); t0 = ctx.currentTime; src.start(0, at);
        window.XMusic && XMusic.duck(true); tick = setInterval(label, 250); label();
      };
      label();
      const q = el.querySelector(".xt-close"), bd = el.querySelector(".xt-backdrop");   // 关信时停掉语音、恢复音乐
      [q, bd].forEach((x) => x && x.addEventListener("click", () => stop(true)));
    });
  }
  function couponsHTML() {
    const icons = ["🤗", "🕊️", "👑", "🎮", "💆", "🍜", "🎬"];
    return `<div class="xt-coupons"><h4>附赠：爱情兑换券</h4><p class="tip">点一下收下，截图发给我就能兑换 ✨</p>
      ${C.coupons.map((c, i) => `<button type="button" class="xt-coupon"><span class="ic">${icons[i % icons.length]}</span>
        <span><b>${esc(c.title)}</b><small>${esc(c.note)}</small></span><span class="stamp">已收下</span></button>`).join("")}</div>`;
  }
  function bindCoupons(root) {
    root.querySelectorAll(".xt-coupon").forEach((b) => b.addEventListener("click", () => b.classList.toggle("kept")));
  }

  /* ---------- 提示条 ---------- */
  function toast(msg, ms = 2600) {
    let t = document.querySelector(".xt-toast");
    if (!t) { t = h(`<div class="xt-toast" role="status"></div>`); document.body.append(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
  }

  /* ---------- 共用的 SVG 圣诞树（B、C 用） ---------- */
  function treeSVG() {
    const garlands = [[[76, 70], [100, 82], [126, 64], 3], [[58, 110], [100, 126], [144, 100], 5],
                      [[42, 158], [100, 176], [162, 146], 6], [[26, 208], [100, 228], [178, 196], 8]];
    const cols = ["#ffd56b", "#ff6b6b", "#7fd3ff", "#ffa6d6", "#b8ff9e"];
    let g = "", lights = "", n = 0;
    for (const [[x0, y0], [qx, qy], [x1, y1], k] of garlands) {
      g += `<path class="garland" d="M${x0} ${y0} Q${qx} ${qy} ${x1} ${y1}" fill="none" stroke="#f6cf7a" stroke-width="1.6"/>`;
      for (let j = 1; j <= k; j++) {
        const t = j / (k + 1), u = 1 - t;
        const x = u * u * x0 + 2 * u * t * qx + t * t * x1, y = u * u * y0 + 2 * u * t * qy + t * t * y1;
        const c = cols[n % cols.length];
        lights += `<circle class="lt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${c}" style="--d:${(n * 0.07).toFixed(2)}s;filter:drop-shadow(0 0 3px ${c})"/>`;
        n++;
      }
    }
    let star = "";
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 6 : 14, a = -Math.PI / 2 + (i * Math.PI) / 5;
      star += `${(100 + r * Math.cos(a)).toFixed(1)},${(22 + r * Math.sin(a)).toFixed(1)} `;
    }
    return `<svg class="xt-tree" viewBox="0 0 200 252" aria-hidden="true">
      <defs><linearGradient id="xtg" x1="0" x2="1"><stop offset="0" stop-color="#0b3325"/><stop offset=".5" stop-color="#22744f"/><stop offset="1" stop-color="#0a2e21"/></linearGradient>
      <radialGradient id="xtglow"><stop offset="0" stop-color="rgba(255,205,120,.28)"/><stop offset="1" stop-color="rgba(255,205,120,0)"/></radialGradient></defs>
      <ellipse cx="100" cy="130" rx="120" ry="130" fill="url(#xtglow)"/>
      <ellipse cx="100" cy="244" rx="86" ry="8" fill="rgba(255,255,255,.16)"/>
      <rect x="90" y="222" width="20" height="22" rx="2" fill="#4a2c1d"/>
      <path d="M100 125 L186 222 Q100 242 14 222 Z" fill="url(#xtg)"/>
      <path d="M100 85 L168 170 Q100 188 32 170 Z" fill="url(#xtg)"/>
      <path d="M100 50 L148 120 Q100 134 52 120 Z" fill="url(#xtg)"/>
      <path d="M100 28 L130 78 Q100 88 70 78 Z" fill="url(#xtg)"/>
      <path d="M14 222 Q100 242 186 222 M32 170 Q100 188 168 170 M52 120 Q100 134 148 120 M70 78 Q100 88 130 78" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="2"/>
      ${g}${lights}
      <polygon class="star" points="${star.trim()}"/>
    </svg>`;
  }

  window.XT = { C, N, PH, esc, h, fmtDate, photoHTML, initSnow, initCounter, initLock, openMemory, closeMemory,
    openLetter, couponsHTML, bindCoupons, toast, treeSVG, markViewed, isViewed, viewedCount, allViewed };
})();
