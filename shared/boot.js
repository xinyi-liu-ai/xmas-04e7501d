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
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.body.append(s); });
  }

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
      try { manifest = JSON.parse(te.decode(await dec(await get("manifest")))); }
      catch (e) { if (!(await freshBoot())) throw e; key = await deriveKey(pw); manifest = JSON.parse(te.decode(await dec(await get("manifest")))); }
      // 密码对了：解开文字和树上的小图
      const [conf, thumbs] = await Promise.all([get(manifest.files["shared/memories.js"]).then(dec), get(manifest.files["shared/photos.js"]).then(dec)]);
      msg.textContent = "正在取照片…";
      const media = (window.XMEDIA = {});
      const toBlob = async (p) => { const buf = await dec(await get(manifest.files[p])); media[p] = URL.createObjectURL(new Blob([buf], { type: /\.mp4$/i.test(p) ? "video/mp4" : /\.mp3$/i.test(p) ? "audio/mpeg" : "image/jpeg" })); };
      const pics = Object.keys(manifest.files).filter((p) => /^(photos|videos)\/.*\.jpg$/i.test(p));
      const auds = Object.keys(manifest.files).filter((p) => /\.mp3$/i.test(p));
      const vids = Object.keys(manifest.files).filter((p) => /\.mp4$/i.test(p));
      let n = 0;
      await Promise.all(auds.map((p) => toBlob(p).catch(() => {})));
      await Promise.all(pics.map((p) => toBlob(p).then(() => { msg.textContent = `正在取照片… ${++n} / ${pics.length}`; })));
      await runScript(te.decode(conf));
      await runScript(te.decode(thumbs));
      try { sessionStorage.setItem("xmas-unlocked", pw); } catch (e) {}
      lock.classList.add("gone"); setTimeout(() => lock.remove(), 1000);
      await loadScript("shared/common.js" + ver());
      await loadScript("shared/music.js" + ver());
      await loadScript("shared/models.js" + ver());
      await loadScript("shared/park.bundle.js" + ver());
      // 视频比较大，进去以后在后台慢慢解开；解开一个就换上去
      for (const p of vids) {
        await toBlob(p).catch(() => {});
        document.querySelectorAll(`video[data-p="${p}"]`).forEach((v) => { v.src = media[p]; });
      }
    } catch (err) {
      key = null; msg.textContent = "";
      if (String(err && err.name) !== "OperationError" && !/manifest/.test(String(err))) { msg.textContent = "网络不太好，再输一次试试"; }
      inner.classList.remove("xt-shake"); void inner.offsetWidth; inner.classList.add("xt-shake");
      if (navigator.vibrate) navigator.vibrate(120);
      setTimeout(() => { val = ""; paint(); busy = false; }, 420);
    }
  }
})();
