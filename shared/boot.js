/* ============ 线上加密版的开门程序 ============
   照片、视频、文字都是加密后放在 data/ 里的，输对密码才能解开；GitHub 上只看得到乱码。
   这个文件由 tools/deploy.cjs 复制到 dist/shared/boot.js，并在最前面写好 BOOT 参数。 */
(function () {
  const B = window.BOOT;   // { salt, iter, to, hint, len }
  const te = new TextDecoder();
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  let key = null;

  async function deriveKey(pw) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(B.salt), iterations: B.iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  }
  async function dec(buf) {
    const u = new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, key, u.slice(12));
  }
  // 每次部署盐都会换，但 GitHub Pages 让浏览器缓存 10 分钟：一律先跟服务器核对一下，别拿到上一版的旧文件
  const get = (id) => fetch("data/" + id + ".bin", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(id); return r.arrayBuffer(); });
  // 页面本身也可能是缓存里的旧版（盐对不上），这时去服务器拿最新的 BOOT 参数
  async function freshBoot() {
    try {
      const html = await (await fetch(location.pathname + "?b=" + Date.now(), { cache: "no-store" })).text();
      const m = html.match(/window\.BOOT = (\{.*?\});/); if (!m) return false;
      const nb = JSON.parse(m[1]); if (nb.salt === B.salt) return false;
      Object.assign(B, nb); return true;
    } catch (e) { return false; }
  }
  const ver = () => "?v=" + encodeURIComponent(B.salt.slice(0, 10));
  function runScript(text) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = URL.createObjectURL(new Blob([text], { type: "text/javascript" })); s.onload = res; s.onerror = rej; document.body.append(s); });
  }
  // 几个页面脚本同时下载、按顺序执行（async=false）
  function loadScripts(list) {
    return Promise.all(list.map((src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = false; s.onload = res; s.onerror = rej; document.body.append(s); })));
  }
  const PAGE = ["shared/common.js", "shared/music.js", "shared/models.js", "shared/park.bundle.js"];

  /* ---------- 锁屏（样式沿用 common.css） ---------- */
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  const lock = document.createElement("div");
  lock.className = "xt-lock"; lock.setAttribute("role", "dialog");
  lock.innerHTML = `<div class="xt-lock-inner"><div class="xt-lock-script">For you</div>
    <h1>给${B.to}的圣诞礼物</h1><p>${B.hint}</p><div class="xt-dots">${"<i></i>".repeat(B.len)}</div>
    <div class="xt-pad">${keys.map((k) => k === "" ? "<span></span>" : `<button type="button" class="${k === "⌫" ? "ghost" : ""}" data-k="${k}">${k}</button>`).join("")}</div>
    <p class="xt-demo boot-msg"></p></div>`;
  document.body.append(lock);
  const dots = [...lock.querySelectorAll(".xt-dots i")], inner = lock.querySelector(".xt-lock-inner"), msg = lock.querySelector(".boot-msg");
  let val = "", busy = false;
  const paint = () => dots.forEach((d, i) => d.classList.toggle("on", i < val.length));

  /* ---------- 趁输密码的工夫先下载：页面脚本（不含内容）、加密的目录和文字、树上小图（都是乱码） ---------- */
  PAGE.forEach((f) => { const l = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = f + ver(); document.head.append(l); });
  const pre = {};
  ["manifest", ...(B.pre || [])].forEach((id) => { const p = get(id); p.catch(() => {}); pre[id] = p; });
  const take = (id) => { const p = pre[id]; delete pre[id]; return p ? p.catch(() => get(id)) : get(id); };

  /* ---------- 照片、视频、音频：进门以后在后台按顺序解密，解开一个就能用一个 ----------
     window.XMEDIA[p]        已经解开的 blob 地址（没解开时是 undefined）
     window.XMEDIA_READY(p)  返回 Promise<地址>：解开了马上给；还没解开就插到最前面先解；不在加密清单里给 null
     后台同时解 4 个；有人点名要的（XMEDIA_READY）另走 3 个快速通道，这时后台让到只剩 1 个 */
  const media = {}, wait = {}, hi = [], lo = [];
  let files = {}, runHi = 0, runLo = 0;
  const typeOf = (p) => /\.mp4$/i.test(p) ? "video/mp4" : /\.mp3$/i.test(p) ? "audio/mpeg" : /\.m4a$/i.test(p) ? "audio/mp4" : /\.png$/i.test(p) ? "image/png" : "image/jpeg";
  const entry = (p) => wait[p] || (wait[p] = (() => { let res; const pr = new Promise((r) => (res = r)); return { pr, res, started: false }; })());
  function fetchMedia(p, fast) {
    const w = wait[p]; w.started = true; fast ? runHi++ : runLo++;
    const attempt = (n) => get(files[p]).then(dec).catch((e) => { if (n <= 0) throw e; return new Promise((r) => setTimeout(r, 1000)).then(() => attempt(n - 1)); });
    attempt(2).then((buf) => { media[p] = URL.createObjectURL(new Blob([buf], { type: typeOf(p) })); delete wait[p]; w.res(media[p]); },
      () => { delete wait[p]; w.res(null); })   // 网断了：先给 null，下次再要时重新取
      .then(() => { fast ? runHi-- : runLo--; pump(); });
  }
  function pump() {
    while (runHi < 3 && hi.length) { const p = hi.shift(); if (wait[p] && !wait[p].started) fetchMedia(p, true); }
    const cap = hi.length || runHi ? 1 : 4;
    while (runLo < cap && lo.length) { const p = lo.shift(); if (wait[p] && !wait[p].started) fetchMedia(p, false); }
  }
  function ready(p) {
    if (media[p]) return Promise.resolve(media[p]);
    if (!files[p]) return Promise.resolve(null);
    const w = entry(p);
    if (!w.started) { const k = hi.indexOf(p); if (k >= 0) hi.splice(k, 1); hi.unshift(p); soon(); }
    return w.pr;
  }
  // 同一刻连着点名好几张时，等它们排好队再开始（不然先叫到的几张会抢先开工）
  let queued = false;
  const soon = () => { if (!queued) { queued = true; Promise.resolve().then(() => { queued = false; pump(); }); } };
  // 后台顺序：音频（背景音乐最先）→ 每段回忆的第一张 → 其余照片和视频封面 → 视频
  function queueAll() {
    const all = Object.keys(files).filter((p) => /^(photos|videos|sfx|voice|music)\//.test(p));
    const covers = new Set();
    ((window.XMAS_CONFIG || {}).memories || []).forEach((m) => { const p = (m.photos && m.photos[0]) || m.photo; if (p) covers.add(p.replace(/\.mp4$/i, ".jpg")); });
    const rank = (p) => p === "music/bg.mp3" ? 0 : /\.(mp3|m4a)$/i.test(p) ? 1 : covers.has(p) ? 2 : /\.jpg$/i.test(p) ? 3 : 4;
    all.map((p, i) => [rank(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, , p]) => { if (!media[p]) { entry(p); lo.push(p); } });
    pump();
  }
  lock.querySelector(".xt-pad").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || busy) return;
    // 第一次按键时就把声音通道建好（手机浏览器只允许在点击里开声音）
    if (!window.__xctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { window.__xctx = new AC(); window.__xctx.resume(); } }
    const k = b.dataset.k;
    if (k === "⌫") val = val.slice(0, -1); else if (val.length < B.len) val += k;
    paint();
    if (val.length === B.len) { busy = true; tryOpen(val); }
  });

  async function tryOpen(pw) {
    msg.textContent = "正在打开…";
    try {
      key = await deriveKey(pw);
      let manifest;
      try { manifest = JSON.parse(te.decode(await dec(await take("manifest")))); }
      catch (e) { if (!(await freshBoot())) throw e; key = await deriveKey(pw); manifest = JSON.parse(te.decode(await dec(await get("manifest")))); }
      // 密码对了：只等文字和树上的小图，照片视频音频都放到后台
      const [conf, thumbs] = await Promise.all([take(manifest.files["shared/memories.js"]).then(dec), take(manifest.files["shared/photos.js"]).then(dec)]);
      files = manifest.files; window.XMEDIA = media; window.XMEDIA_READY = ready;
      await runScript(te.decode(conf));
      await runScript(te.decode(thumbs));
      try { sessionStorage.setItem("xmas-unlocked", pw); } catch (e) {}
      await loadScripts(PAGE.map((f) => f + ver()));
      lock.classList.add("gone"); setTimeout(() => lock.remove(), 1000);
      queueAll();
    } catch (err) {
      key = null; msg.textContent = "";
      if (String(err && err.name) !== "OperationError" && !/manifest/.test(String(err))) { msg.textContent = "网络不太好，再输一次试试"; }
      inner.classList.remove("xt-shake"); void inner.offsetWidth; inner.classList.add("xt-shake");
      if (navigator.vibrate) navigator.vibrate(120);
      setTimeout(() => { val = ""; paint(); busy = false; }, 420);
    }
  }
})();
