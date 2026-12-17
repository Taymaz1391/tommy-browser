/* Tommy Browser 1.2 core layer (system ES module, resource://tommy/).
 * - TommyNet: built-in tunnel (Tor + Snowflake/obfs4/meek, Xray for v2ray links,
 *   or a local proxy app), smart split routing (Iranian sites direct), smart DNS.
 * - Data saver, Lite mode switch, offline save, reader, translation shortcuts.
 * - Tommy start page with Jalali calendar and connection status.
 * Loaded by tommy.cfg (autoconfig). Everything is wrapped so a failure here
 * never stops the browser from starting.
 */
  const { setTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
  const imp = (url) => ChromeUtils.importESModule(url);
  const P = Services.prefs;
  const D = P.getDefaultBranch("");

  const GRE = Services.dirsvc.get("GreD", Ci.nsIFile).path;
  const TOMMY = PathUtils.join(GRE, "tommy");
  const EXE = Services.appinfo.OS === "WINNT" ? ".exe" : "";
  const fileURL = (p) => {
    const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    f.initWithPath(p);
    return Services.io.newFileURI(f).spec;
  };

  const START_URL = fileURL(PathUtils.join(TOMMY, "start", "index.html"));
  const WELCOME_URL = fileURL(PathUtils.join(TOMMY, "welcome", "index.html"));
  const PORTS = { tor: 9155, xray: 10899 };

  const log = (...a) => {
    try {
      Services.console.logStringMessage("[Tommy] " + a.join(" "));
    } catch (e) {}
  };

  // ---------------------------------------------------------------- start page
  try {
    D.setStringPref("browser.startup.homepage", START_URL);
  } catch (e) {}

  function setNewTab() {
    try {
      const { AboutNewTab } = imp("resource:///modules/AboutNewTab.sys.mjs");
      AboutNewTab.newTabURL = START_URL;
    } catch (e) {
      log("newtab", e);
    }
  }

  // ---------------------------------------------------------------- bridges
  async function readBridges() {
    const out = { obfs4: [], snowflake: [], meek: [] };
    try {
      const b = JSON.parse(await IOUtils.readUTF8(PathUtils.join(TOMMY, "net", "tor", "pt_config.json"))).bridges || {};
      out.obfs4 = b.obfs4 || [];
      out.snowflake = b.snowflake || [];
      out.meek = b.meek || [];
    } catch (e) {
      log("bridges", e);
    }
    return out;
  }

  // ---------------------------------------------------------------- v2ray links
  function b64(s) {
    s = s.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  function qs(q) {
    const o = {};
    (q || "").replace(/^\?/, "").split("&").forEach((kv) => {
      if (!kv) return;
      const i = kv.indexOf("=");
      const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
      const v = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, "%20"));
      o[k] = v;
    });
    return o;
  }
  function stream(p) {
    const net = (p.net || p.type || "tcp").toLowerCase();
    const ss = { network: net === "raw" ? "tcp" : net === "splithttp" ? "xhttp" : net };
    const host = p.host || "";
    const path = p.path || "/";
    if (ss.network === "ws") ss.wsSettings = { path, host };
    else if (ss.network === "grpc")
      ss.grpcSettings = { serviceName: p.serviceName || p.path || "", multiMode: p.mode === "multi" };
    else if (ss.network === "httpupgrade") ss.httpupgradeSettings = { path, host };
    else if (ss.network === "xhttp") ss.xhttpSettings = { path, host, mode: p.mode || "auto" };
    else if (ss.network === "tcp" && p.headerType === "http")
      ss.tcpSettings = {
        header: { type: "http", request: { path: [path], headers: host ? { Host: [host] } : {} } },
      };
    else if (ss.network === "kcp") ss.kcpSettings = { header: { type: p.headerType || "none" }, seed: p.seed || p.path || "" };
    const sec = (p.security || "none").toLowerCase();
    if (sec === "tls") {
      ss.security = "tls";
      ss.tlsSettings = {
        serverName: p.sni || host || p.address,
        fingerprint: p.fp || "chrome",
        allowInsecure: p.allowInsecure === "1" || p.allowInsecure === true,
      };
      if (p.alpn) ss.tlsSettings.alpn = String(p.alpn).split(",");
    } else if (sec === "reality") {
      ss.security = "reality";
      ss.realitySettings = {
        serverName: p.sni || host,
        fingerprint: p.fp || "chrome",
        publicKey: p.pbk || "",
        shortId: p.sid || "",
        spiderX: p.spx || "",
      };
    }
    return ss;
  }
  function parseLink(link) {
    link = (link || "").trim();
    if (!link) throw new Error("لینک خالی است");
    if (link.startsWith("{")) return { json: JSON.parse(link) };
    let m = link.match(/^(vless|trojan):\/\/([^@]+)@(\[[^\]]+\]|[^:\/?#]+):(\d+)\/?(\?[^#]*)?(#.*)?$/i);
    if (m) {
      const proto = m[1].toLowerCase();
      const p = qs(m[5]);
      p.address = m[3].replace(/^\[|\]$/g, "");
      const port = +m[4];
      const cred = decodeURIComponent(m[2]);
      if (proto === "vless") {
        return {
          out: {
            protocol: "vless",
            settings: {
              vnext: [{ address: p.address, port, users: [{ id: cred, encryption: p.encryption || "none", flow: p.flow || "" }] }],
            },
            streamSettings: stream(p),
          },
        };
      }
      if (!p.security) p.security = "tls";
      return {
        out: {
          protocol: "trojan",
          settings: { servers: [{ address: p.address, port, password: cred }] },
          streamSettings: stream(p),
        },
      };
    }
    m = link.match(/^vmess:\/\/(.+)$/i);
    if (m) {
      const j = JSON.parse(b64(m[1].split("#")[0]));
      const p = {
        net: j.net, type: j.type, host: j.host, path: j.path, security: j.tls || "none",
        sni: j.sni, fp: j.fp, alpn: j.alpn, address: j.add, headerType: j.type,
      };
      return {
        out: {
          protocol: "vmess",
          settings: { vnext: [{ address: j.add, port: +j.port, users: [{ id: j.id, alterId: +j.aid || 0, security: j.scy || "auto" }] }] },
          streamSettings: stream(p),
        },
      };
    }
    m = link.match(/^ss:\/\/([^#]+)(#.*)?$/i);
    if (m) {
      let body = m[1].split("?")[0];
      let method, password, host, port;
      if (body.includes("@")) {
        const [ui, hp] = body.split("@");
        let dec = decodeURIComponent(ui);
        if (!dec.includes(":")) dec = b64(ui);
        [method, ...password] = dec.split(":");
        password = password.join(":");
        const hm = hp.match(/^(\[[^\]]+\]|[^:]+):(\d+)/);
        host = hm[1].replace(/^\[|\]$/g, "");
        port = +hm[2];
      } else {
        const dec = b64(body);
        const mm = dec.match(/^([^:]+):(.*)@(\[[^\]]+\]|[^:]+):(\d+)$/);
        method = mm[1]; password = mm[2]; host = mm[3].replace(/^\[|\]$/g, ""); port = +mm[4];
      }
      return { out: { protocol: "shadowsocks", settings: { servers: [{ address: host, port, method, password }] } } };
    }
    throw new Error("این نوع لینک پشتیبانی نمی‌شود (vless، vmess، trojan، ss یا JSON)");
  }
  function xrayConfig(link) {
    const r = parseLink(link);
    const inbound = { tag: "tommy-in", listen: "127.0.0.1", port: PORTS.xray, protocol: "socks", settings: { udp: true, auth: "noauth" } };
    if (r.json) {
      const c = r.json;
      c.inbounds = [inbound];
      return c;
    }
    r.out.tag = "proxy";
    return {
      log: { loglevel: "warning" },
      inbounds: [inbound],
      outbounds: [r.out, { protocol: "freedom", tag: "direct" }],
    };
  }

  // ---------------------------------------------------------------- PAC
  const IR_DOMAINS = [
    "aparat.com", "digikala.com", "torob.com", "filimo.com", "telewebion.com",
    "varzesh3.com", "eitaa.com", "bale.ai", "snapp.taxi", "tapsi.ir", "namava.ir",
    "arvancloud.com", "arvancloud.ir", "cafebazaar.ir", "myket.ir", "shecan.ir",
  ];
  function pac(port, split) {
    const list = JSON.stringify(IR_DOMAINS);
    const proxy = `SOCKS5 127.0.0.1:${port}; SOCKS 127.0.0.1:${port}`;
    return `function FindProxyForURL(url, host) {
  host = host.toLowerCase();
  if (isPlainHostName(host) || host === "localhost" || /^127\\./.test(host) ||
      /^10\\./.test(host) || /^192\\.168\\./.test(host) || /^172\\.(1[6-9]|2\\d|3[01])\\./.test(host))
    return "DIRECT";
  ${split ? `if (/\\.ir$/.test(host)) return "DIRECT";
  var d = ${list};
  for (var i = 0; i < d.length; i++)
    if (host === d[i] || host.slice(-d[i].length - 1) === "." + d[i]) return "DIRECT";` : ""}
  return "${proxy}";
}`;
  }
  function applyProxy(port) {
    const split = P.getBoolPref("tommy.net.split", true);
    P.setStringPref("network.proxy.autoconfig_url", "data:text/javascript;charset=utf-8," + encodeURIComponent(pac(port, split)));
    P.setIntPref("network.proxy.type", 2);
    try {
      Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService).reloadPAC();
    } catch (e) {}
  }
  function applyDirect() {
    P.clearUserPref("network.proxy.type");
    P.clearUserPref("network.proxy.autoconfig_url");
  }

  // ---------------------------------------------------------------- tunnel
  const Net = {
    status: "off", // off | connecting | on | error
    progress: 0,
    message: "",
    proc: null,
    port: 0,
    listeners: new Set(),
    set(status, message, progress) {
      this.status = status;
      if (message !== undefined) this.message = message;
      if (progress !== undefined) this.progress = progress;
      for (const l of this.listeners) {
        try { l(); } catch (e) { this.listeners.delete(l); }
      }
    },
    async kill() {
      const p = this.proc;
      this.proc = null;
      if (p) {
        try { await p.kill(500); } catch (e) {}
      }
    },
    async connect() {
      if (this.status === "connecting") return;
      await this.kill();
      const t = P.getStringPref("tommy.net.tunnel", "auto");
      if (t === "auto") return this.connectAuto();
      try {
        if (t.startsWith("tor")) await this.startTor(t.slice(4));
        else if (t === "link") await this.startXray();
        else await this.startLocal();
      } catch (e) {
        log("connect", e);
        await this.kill();
        applyDirect();
        this.set("error", String(e.message || e), 0);
      }
    },
    // Automatic mode: no settings needed. Tries the fastest route that works,
    // remembers it for next time, and a watchdog reconnects if it drops.
    async connectAuto() {
      const order = [];
      if (P.getStringPref("tommy.net.link", "").trim()) order.push("link");
      order.push("local", "tor-snowflake", "tor-obfs4", "tor-meek");
      const last = P.getStringPref("tommy.net.last-good", "");
      if (order.includes(last)) { order.splice(order.indexOf(last), 1); order.unshift(last); }
      let lastErr = "";
      for (const m of order) {
        if (this.cancelled) break;
        try {
          if (m === "link") await this.startXray();
          else if (m === "local") await this.startLocal(true);
          else await this.startTor(m.slice(4), 120000);
          P.setStringPref("tommy.net.last-good", m);
          this.watch();
          return;
        } catch (e) {
          lastErr = String(e.message || e);
          log("auto", m, lastErr);
          await this.kill();
          applyDirect();
        }
      }
      this.set("error", "هیچ مسیری وصل نشد؛ چند دقیقه‌ی دیگر خودکار دوباره تلاش می‌کنم", 0);
      if (!this.cancelled) this.retry = setTimeout(() => this.status === "error" && this.connect(), 180000);
    },
    watch() {
      clearInterval(this.watchId);
      let fails = 0;
      this.watchId = setInterval(async () => {
        if (this.status !== "on") return;
        const ok = await testURL("https://www.gstatic.com/generate_204", 10000);
        fails = ok ? 0 : fails + 1;
        if (fails >= 2) {
          fails = 0;
          log("watchdog: reconnecting");
          this.set("connecting", "اتصال افت کرد؛ وصل‌شدن دوباره…", 5);
          this.status = "off";
          this.connect();
        }
      }, 60000);
    },
    async disconnect() {
      this.cancelled = true;
      setTimeout(() => (this.cancelled = false), 1000);
      clearInterval(this.watchId);
      clearTimeout(this.retry);
      await this.kill();
      applyDirect();
      P.setStringPref("tommy.net.mode", "direct");
      this.set("off", "قطع شد", 0);
    },
    async spawn(dir, exe, args, onLine) {
      const { Subprocess } = imp("resource://gre/modules/Subprocess.sys.mjs");
      const command = PathUtils.join(dir, exe + EXE);
      if (!(await IOUtils.exists(command))) throw new Error("فایل موتور پیدا نشد: " + exe);
      const proc = await Subprocess.call({ command, arguments: args, workdir: dir, stderr: "stdout" });
      this.proc = proc;
      (async () => {
        let buf = "";
        try {
          let s;
          while ((s = await proc.stdout.readString())) {
            buf += s;
            let i;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i);
              buf = buf.slice(i + 1);
              try { onLine(line); } catch (e) {}
            }
          }
        } catch (e) {}
        if (this.proc === proc) {
          this.proc = null;
          applyDirect();
          this.set("error", "موتور تونل بسته شد", 0);
        }
      })();
      return proc;
    },
    async startTor(kind, timeout = 240000) {
      this.set("connecting", "در حال راه‌اندازی Tor…", 0);
      const dir = PathUtils.join(TOMMY, "net", "tor");
      const data = PathUtils.join(PathUtils.profileDir, "tommy-tor");
      await IOUtils.makeDirectory(data, { ignoreExisting: true });
      const br = await readBridges();
      const lines = kind === "obfs4" ? br.obfs4 : kind === "meek" ? br.meek : br.snowflake;
      if (!lines.length) throw new Error("پل‌های Tor پیدا نشد");
      const q = (s) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
      const torrc = [
        "DataDirectory " + q(data),
        `SocksPort 127.0.0.1:${PORTS.tor}`,
        "AvoidDiskWrites 1",
        "ReducedConnectionPadding 1",
        "NumCPUs 1",
        "KeepalivePeriod 60",
        "Log notice stdout",
        "UseBridges 1",
        "ClientTransportPlugin meek_lite,obfs4,webtunnel exec lyrebird" + EXE,
        "ClientTransportPlugin snowflake exec lyrebird" + EXE,
        ...lines.map((l) => "Bridge " + l),
        ...(exitCC() ? ["ExitNodes {" + exitCC() + "}"] : []),
        "",
      ].join("\n");
      const rc = PathUtils.join(data, "torrc");
      await IOUtils.writeUTF8(rc, torrc);
      let done;
      const ready = new Promise((res) => (done = res));
      await this.spawn(dir, "tor", ["-f", rc], (line) => {
        const m = line.match(/Bootstrapped (\d+)%/);
        if (m) {
          const pct = +m[1];
          this.set("connecting", `اتصال به Tor… ${pct.toLocaleString("fa-IR")}٪`, pct);
          if (pct >= 100) done(true);
        }
      });
      const ok = await Promise.race([ready, new Promise((r) => setTimeout(() => r(false), timeout))]);
      if (!ok) throw new Error("Tor وصل نشد. نوع پل را عوض کنید (Snowflake / obfs4 / Meek)");
      this.port = PORTS.tor;
      applyProxy(this.port);
      P.setStringPref("tommy.net.mode", "tunnel");
      this.set("on", "متصل از طریق Tor" + (exitCC() ? " · خروجی " + exitCC().toUpperCase() : ""), 100);
      this.watch();
    },
    async startXray() {
      this.set("connecting", "در حال اتصال با لینک شما…", 10);
      const link = P.getStringPref("tommy.net.link", "");
      const cfg = xrayConfig(link);
      const path = PathUtils.join(PathUtils.profileDir, "tommy-xray.json");
      await IOUtils.writeUTF8(path, JSON.stringify(cfg, null, 1));
      const dir = PathUtils.join(TOMMY, "net", "xray");
      let failed = "";
      await this.spawn(dir, "xray", ["run", "-c", path], (line) => {
        if (/failed|error/i.test(line) && !failed) failed = line.slice(0, 160);
      });
      await new Promise((r) => setTimeout(r, 1500));
      if (!this.proc) throw new Error("لینک اجرا نشد: " + (failed || "تنظیمات نامعتبر"));
      this.port = PORTS.xray;
      applyProxy(this.port);
      this.set("connecting", "در حال آزمایش اتصال…", 60);
      if (!(await testURL("https://www.gstatic.com/generate_204", 12000)))
        throw new Error("سرور جواب نداد. لینک یا سرور را بررسی کنید");
      P.setStringPref("tommy.net.mode", "tunnel");
      this.set("on", "متصل با لینک شما", 100);
    },
    async startLocal(probe) {
      let port = P.getIntPref("tommy.net.local-port", 10808);
      if (probe) {
        // Look for a running v2rayN / Hiddify / Nekoray / Clash on common ports.
        let found = 0;
        for (const pt of [port, 10808, 2080, 12334, 7890, 1080]) {
          applyProxy(pt);
          if (await testURL("https://www.gstatic.com/generate_204", 2500)) { found = pt; break; }
        }
        applyDirect();
        if (!found) throw new Error("no local proxy app");
        port = found;
      }
      this.set("connecting", `اتصال به برنامه‌ی پروکسی روی پورت ${port.toLocaleString("fa-IR")}…`, 30);
      this.port = port;
      applyProxy(port);
      if (!(await testURL("https://www.gstatic.com/generate_204", 10000)))
        throw new Error("برنامه‌ی فیلترشکن (v2rayN، Hiddify، Nekoray) روی این پورت پیدا نشد");
      P.setStringPref("tommy.net.mode", "tunnel");
      this.set("on", `متصل از طریق برنامه‌ی شما (پورت ${port.toLocaleString("fa-IR")})`, 100);
    },
  };

  function exitCC() {
    const c = P.getStringPref("tommy.net.exit-country", "us").toLowerCase();
    return /^[a-z]{2}$/.test(c) ? c : "";
  }

  async function testURL(url, ms) {
    const win = Services.wm.getMostRecentWindow("navigator:browser");
    if (!win) return false;
    const ac = new win.AbortController();
    const t = win.setTimeout(() => ac.abort(), ms);
    try {
      await win.fetch(url, { method: "HEAD", cache: "no-store", signal: ac.signal, credentials: "omit" });
      return true;
    } catch (e) {
      return false;
    } finally {
      win.clearTimeout(t);
    }
  }

  // ---------------------------------------------------------------- DNS & data saver
  const DNS = {
    auto: ["https://cloudflare-dns.com/dns-query", 2],
    cloudflare: ["https://cloudflare-dns.com/dns-query", 2],
    google: ["https://dns.google/dns-query", 2],
    quad9: ["https://dns.quad9.net/dns-query", 2],
    shecan: ["https://free.shecan.ir/dns-query", 2],
    system: ["", 5],
  };
  function applyDNS() {
    const k = P.getStringPref("tommy.net.dns", "auto");
    if (k === "auto" || !DNS[k]) {
      ["network.trr.mode", "network.trr.uri", "network.trr.custom_uri"].forEach((p) => P.clearUserPref(p));
      return;
    }
    const [uri, mode] = DNS[k];
    P.setIntPref("network.trr.mode", mode);
    if (uri) {
      P.setStringPref("network.trr.uri", uri);
      P.setStringPref("network.trr.custom_uri", uri);
    }
  }
  const SAVER = {
    "media.autoplay.default": ["int", 5],
    "media.autoplay.blocking_policy": ["int", 2],
    "image.animation_mode": ["str", "none"],
    "network.prefetch-next": ["bool", false],
    "network.dns.disablePrefetch": ["bool", true],
    "network.http.speculative-parallel-limit": ["int", 0],
    "browser.urlbar.speculativeConnect.enabled": ["bool", false],
    "browser.places.speculativeConnect.enabled": ["bool", false],
  };
  function applySaver() {
    const on = P.getBoolPref("tommy.datasaver.enabled", false);
    for (const [k, [t, v]] of Object.entries(SAVER)) {
      if (!on) { P.clearUserPref(k); continue; }
      if (t === "int") P.setIntPref(k, v);
      else if (t === "bool") P.setBoolPref(k, v);
      else P.setStringPref(k, v);
    }
    if (on && P.getBoolPref("tommy.datasaver.images", false)) P.setIntPref("permissions.default.image", 2);
    else P.clearUserPref("permissions.default.image");
  }

  // ---------------------------------------------------------------- UI
  const ICON =
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="context-fill" d="M8 .8 2 3v4.3c0 3.8 2.5 6.9 6 7.9 3.5-1 6-4.1 6-7.9V3L8 .8zm0 1.6 4.5 1.7v3.2c0 3-1.9 5.5-4.5 6.4-2.6-.9-4.5-3.4-4.5-6.4V4.1L8 2.4z"/><path fill="context-fill" d="M5.2 8.2 7.1 10l3.7-3.9-.9-.9-2.8 3-1-.9z"/></svg>'
    );
  const CSS = `
/* minimal chrome */


#firefox-view-button, #save-to-pocket-button, #fxa-toolbar-menu-button, #alltabs-button { display: none !important; }
#nav-bar, #urlbar-background { box-shadow: none !important; }
#urlbar-background { border-radius: 10px !important; }
toolbarbutton { transition: none !important; }
#tommy-net-button { list-style-image: url("${ICON}"); -moz-context-properties: fill; fill: currentColor; }
#tommy-net-button[tommy-state="on"] { fill: #22c55e; }
#tommy-net-button[tommy-state="connecting"] { fill: #f59e0b; }
#tommy-net-button[tommy-state="error"] { fill: #ef4444; }
#tommy-net-panel { --panel-padding: 0; }
#tommy-net-panel .tn { direction: rtl; width: 340px; padding: 14px; font: 13px "Vazirmatn", "Segoe UI", Tahoma, sans-serif; color: #ece9f6; background: #13111c; border-radius: 12px; display: flex; flex-direction: column; gap: 10px; }
#tommy-net-panel .tn-h { display: flex; align-items: center; justify-content: space-between; }
#tommy-net-panel .tn-title { font-size: 16px; font-weight: 800; color: #c4b5fd; }
#tommy-net-panel .tn-date { font-size: 11px; color: #a39dbb; }
#tommy-net-panel .tn-status { padding: 10px 12px; border-radius: 10px; background: #1d1a2a; display: flex; flex-direction: column; gap: 6px; }
#tommy-net-panel .tn-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #6b7280; margin-inline-end: 6px; }
#tommy-net-panel[data-state="on"] .tn-dot { background: #22c55e; }
#tommy-net-panel[data-state="connecting"] .tn-dot { background: #f59e0b; }
#tommy-net-panel[data-state="error"] .tn-dot { background: #ef4444; }
#tommy-net-panel .tn-bar { height: 4px; border-radius: 4px; background: #2b2740; overflow: hidden; }
#tommy-net-panel .tn-bar > div { height: 100%; width: 0; background: linear-gradient(90deg, #8b5cf6, #c084fc); transition: width .3s; }
#tommy-net-panel .tn-chips { display: flex; gap: 6px; font-size: 11px; }
#tommy-net-panel .tn-chip { padding: 2px 8px; border-radius: 99px; background: #2b2740; color: #a39dbb; }
#tommy-net-panel .tn-chip[ok="1"] { background: #14532d; color: #bbf7d0; }
#tommy-net-panel .tn-chip[ok="0"] { background: #450a0a; color: #fecaca; }
#tommy-net-panel label.tn-l { font-size: 11px; color: #a39dbb; }
#tommy-net-panel select, #tommy-net-panel textarea, #tommy-net-panel input[type=number] { width: 100%; box-sizing: border-box; background: #1d1a2a; color: #ece9f6; border: 1px solid #2f2a45; border-radius: 8px; padding: 6px 8px; font: inherit; }
#tommy-net-panel textarea { direction: ltr; height: 54px; resize: none; font-size: 11px; }
#tommy-net-panel .tn-btn { appearance: none; border: 0; border-radius: 10px; padding: 9px; font: inherit; font-weight: 700; cursor: pointer; background: #8b5cf6; color: #fff; }
#tommy-net-panel .tn-btn.off { background: #3b3555; }
#tommy-net-panel .tn-row { display: flex; gap: 6px; }
#tommy-net-panel .tn-row > * { flex: 1; }
#tommy-net-panel .tn-sm { appearance: none; border: 1px solid #2f2a45; background: #1d1a2a; color: #ece9f6; border-radius: 8px; padding: 6px 4px; font: inherit; font-size: 11px; cursor: pointer; }
#tommy-net-panel .tn-sw { display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
#tommy-net-panel hr { border: 0; border-top: 1px solid #2b2740; margin: 2px 0; width: 100%; }
#tommy-net-panel .tn-msg { font-size: 12px; }
`;

  const H = "http://www.w3.org/1999/xhtml";
  function el(doc, tag, attrs = {}, kids = []) {
    const e = doc.createElementNS(H, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    kids.forEach((k) => k && e.append(k));
    return e;
  }

  function buildPanel(win) {
    const doc = win.document;
    let panel = doc.getElementById("tommy-net-panel");
    if (panel) return panel;
    panel = doc.createXULElement("panel");
    panel.id = "tommy-net-panel";
    panel.setAttribute("type", "arrow");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("noautofocus", "true");

    const jalali = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const tunnelSel = el(doc, "select", { id: "tn-tunnel" }, [
      el(doc, "option", { value: "auto", text: "خودکار — بهترین مسیر، بدون تنظیمات (پیشنهادی)" }),
      el(doc, "option", { value: "tor-snowflake", text: "Tor + Snowflake" }),
      el(doc, "option", { value: "tor-obfs4", text: "Tor + obfs4" }),
      el(doc, "option", { value: "tor-meek", text: "Tor + Meek (Azure/CDN)" }),
      el(doc, "option", { value: "link", text: "لینک v2ray من (vless / vmess / trojan / ss)" }),
      el(doc, "option", { value: "local", text: "برنامه‌ی فیلترشکن روی سیستم (v2rayN، Hiddify…)" }),
    ]);
    const exitSel = el(doc, "select", { id: "tn-exit" }, [
      ["us", "آمریکا"], ["de", "آلمان"], ["nl", "هلند"], ["gb", "انگلیس"], ["ca", "کانادا"], ["any", "هر کشوری (سریع‌تر)"],
    ].map(([v, t]) => el(doc, "option", { value: v, text: t })));
    const exitWrap = el(doc, "div", { id: "tn-exitwrap" }, [el(doc, "label", { class: "tn-l", text: "کشور آی‌پی (Tor):" }), exitSel]);
    const autoCb = el(doc, "input", { type: "checkbox" });
    const linkBox = el(doc, "textarea", { id: "tn-link", placeholder: "vless://…  یا  vmess://…  یا کانفیگ JSON", spellcheck: "false" });
    const portBox = el(doc, "input", { id: "tn-port", type: "number", min: "1", max: "65535" });
    const portPresets = el(doc, "div", { class: "tn-row" }, [
      ["v2rayN", 10808], ["Hiddify", 12334], ["Nekoray", 2080],
    ].map(([n, p]) => el(doc, "button", { class: "tn-sm", text: n, onclick: () => { portBox.value = p; P.setIntPref("tommy.net.local-port", p); } })));
    const linkWrap = el(doc, "div", { id: "tn-linkwrap" }, [el(doc, "label", { class: "tn-l", text: "لینک کانفیگ:" }), linkBox]);
    const portWrap = el(doc, "div", { id: "tn-portwrap" }, [el(doc, "label", { class: "tn-l", text: "پورت SOCKS برنامه:" }), portBox, portPresets]);
    const splitCb = el(doc, "input", { type: "checkbox", id: "tn-split" });
    const mainBtn = el(doc, "button", { class: "tn-btn", id: "tn-main" });
    const msg = el(doc, "div", { class: "tn-msg" });
    const bar = el(doc, "div");
    const chipIR = el(doc, "span", { class: "tn-chip", text: "اینترنت ملی" });
    const chipWW = el(doc, "span", { class: "tn-chip", text: "بین‌الملل" });
    const dnsSel = el(doc, "select", { id: "tn-dns" }, [
      ["auto", "هوشمند (DoH + بازگشت به داخلی)"], ["cloudflare", "Cloudflare"], ["google", "Google"],
      ["quad9", "Quad9"], ["shecan", "شکن"], ["system", "DNS سیستم"],
    ].map(([v, t]) => el(doc, "option", { value: v, text: t })));
    const saverCb = el(doc, "input", { type: "checkbox" });
    const imgCb = el(doc, "input", { type: "checkbox" });
    const liteSel = el(doc, "select", {}, [["auto", "خودکار"], ["on", "روشن"], ["off", "خاموش"]].map(([v, t]) => el(doc, "option", { value: v, text: t })));

    const sw = (label, input) => el(doc, "label", { class: "tn-sw" }, [el(doc, "span", { text: label }), input]);

    const updMsg = el(doc, "span", { class: "tn-upd" });
    const updBtn = el(doc, "button", { class: "tn-sm" });
    const updCb = el(doc, "input", { type: "checkbox" });
    const aiSel = el(doc, "select", { class: "tn-in" }, Object.entries(AI).map(([k, v]) => el(doc, "option", { value: k, text: v.name })));
    aiSel.value = P.getStringPref("tommy.ai.provider", "deepseek");
    aiSel.addEventListener("change", () => { P.setStringPref("tommy.ai.provider", aiSel.value); applyAI(); });
    const nightCb = el(doc, "input", { type: "checkbox" });
    nightCb.checked = P.getBoolPref("tommy.night.enabled", false);
    nightCb.addEventListener("change", () => { P.setBoolPref("tommy.night.enabled", nightCb.checked); applyNight(); });
    const privCb = el(doc, "input", { type: "checkbox" });
    privCb.checked = P.getBoolPref("tommy.privacy.clear-on-exit", false);
    privCb.addEventListener("change", () => { P.setBoolPref("tommy.privacy.clear-on-exit", privCb.checked); applyPrivacy(); });
    const sleepSel = el(doc, "select", {}, [[0, "خاموش"], [5, "بعد از ۵ دقیقه"], [15, "بعد از ۱۵ دقیقه"], [30, "بعد از ۳۰ دقیقه"], [60, "بعد از ۱ ساعت"]].map(([v, t]) => el(doc, "option", { value: String(v), text: t })));
    sleepSel.value = String(P.getIntPref("tommy.tabs.sleep-minutes", 15));
    sleepSel.addEventListener("change", () => P.setIntPref("tommy.tabs.sleep-minutes", +sleepSel.value));
    const speedOut = el(doc, "div", { class: "tn-l" });
    const notes = el(doc, "textarea", { rows: "3", style: "width:100%;resize:vertical;background:#1d1a2a;color:#ece9f6;border:1px solid #2f2a45;border-radius:8px;font:inherit;font-size:12px;padding:6px" });
    notes.value = P.getStringPref("tommy.notes", "");
    notes.addEventListener("input", () => P.setStringPref("tommy.notes", notes.value.slice(0, 20000)));
    const turboCb = el(doc, "input", { type: "checkbox" });
    turboCb.checked = P.getBoolPref("tommy.turbo.enabled", true);
    turboCb.addEventListener("change", () => { P.setBoolPref("tommy.turbo.enabled", turboCb.checked); applyTurbo(); });
    const syncUpd = () => {
      const st = Upd.state, i = Upd.info;
      updMsg.textContent = st === "checking" ? "در حال بررسی…" : st === "available" ? `نسخه‌ی ${i.version} آماده است` : st === "downloading" ? "در حال دانلود…" : st === "ready" ? "در حال نصب…" : st === "latest" ? `آخرین نسخه (${TOMMY_VERSION})` : st === "error" ? "بررسی نشد؛ اتصال را چک کنید" : `نسخه‌ی ${TOMMY_VERSION}`;
      updBtn.textContent = st === "available" ? "به‌روزرسانی" : "بررسی به‌روزرسانی";
      updBtn.disabled = st === "checking" || st === "downloading" || st === "ready";
      updCb.checked = P.getBoolPref("tommy.update.auto", true);
    };
    updBtn.addEventListener("click", () => (Upd.state === "available" ? installUpdate() : checkUpdate(true)));
    updCb.addEventListener("change", () => P.setBoolPref("tommy.update.auto", updCb.checked));
    Upd.listeners.add(syncUpd);
    win.addEventListener("unload", () => Upd.listeners.delete(syncUpd), { once: true });
    syncUpd();
    const root = el(doc, "div", { class: "tn" }, [
      el(doc, "div", { class: "tn-h" }, [
        el(doc, "div", { class: "tn-title", text: "تامی‌نت" }),
        el(doc, "div", { class: "tn-date", text: jalali.format(new Date()) }),
      ]),
      el(doc, "div", { class: "tn-status" }, [
        el(doc, "div", {}, [el(doc, "span", { class: "tn-dot" }), msg]),
        el(doc, "div", { class: "tn-bar" }, [bar]),
        el(doc, "div", { class: "tn-chips" }, [chipIR, chipWW]),
      ]),
      el(doc, "label", { class: "tn-l", text: "نوع تونل:" }),
      tunnelSel,
      exitWrap,
      linkWrap,
      portWrap,
      sw("اتصال خودکار هنگام باز شدن مرورگر", autoCb),
      sw("سایت‌های ایرانی مستقیم (بانک و شاپرک بدون قطعی)", splitCb),
      mainBtn,
      el(doc, "hr"),
      el(doc, "label", { class: "tn-l", text: "DNS:" }),
      dnsSel,
      sw("حالت کم‌مصرف داده", saverCb),
      sw("بدون عکس (فقط در کم‌مصرف)", imgCb),
      el(doc, "div", { class: "tn-sw" }, [el(doc, "span", { text: "حالت سبک" }), liteSel]),
      el(doc, "hr"),
      el(doc, "div", { class: "tn-row" }, [
        el(doc, "button", { class: "tn-sm", text: "ذخیره‌ی آفلاین", onclick: () => { try { win.saveBrowser(win.gBrowser.selectedBrowser); } catch (e) { log(e); } } }),
        el(doc, "button", { class: "tn-sm", text: "حالت مطالعه", onclick: () => openReader(win) }),
        el(doc, "button", { class: "tn-sm", text: "ترجمه", onclick: () => translate(win) }),
      ]),
      el(doc, "button", { class: "tn-sm", text: "انتقال رمزها، بوکمارک‌ها و تاریخچه از کروم / فایرفاکس / اج", onclick: () => importData(win) }),
      sw("توربو (بارگذاری سریع‌تر صفحه‌ها)", turboCb),
      sw("حالت شب برای همه‌ی سایت‌ها (Ctrl+Alt+N)", nightCb),
      el(doc, "div", { class: "tn-sw" }, [el(doc, "span", { text: "خواباندن تب‌های بی‌کار" }), sleepSel]),
      sw("پاک‌کردن تاریخچه و کوکی هنگام بستن", privCb),
      el(doc, "div", { class: "tn-row" }, [
        el(doc, "button", { class: "tn-sm", text: "تست سرعت", onclick: () => speedTest(win, speedOut) }),
        el(doc, "button", { class: "tn-sm", text: "اسکرین‌شات", onclick: () => screenshot(win) }),
      ]),
      speedOut,
      el(doc, "label", { class: "tn-l", text: "یادداشت سریع:" }),
      notes,
      el(doc, "hr"),
      el(doc, "div", { class: "tn-sw" }, [el(doc, "span", { text: "هوش مصنوعی تامی (Ctrl+Alt+A)" }), aiSel]),
      el(doc, "div", { class: "tn-row" }, [
        el(doc, "button", { class: "tn-sm", text: "گفتگو", onclick: () => { panel.hidePopup(); openAI(win); } }),
        el(doc, "button", { class: "tn-sm", text: "خلاصه‌ی صفحه", onclick: () => { panel.hidePopup(); aiTool(win, "sum"); } }),
        el(doc, "button", { class: "tn-sm", text: "ترجمه با AI", onclick: () => { panel.hidePopup(); aiTool(win, "tr"); } }),
      ]),
      el(doc, "hr"),
      el(doc, "div", { class: "tn-l", text: Account.email ? "حساب تامی: " + Account.email : "حساب تامی (بدون سرور، رمزنگاری‌شده)" }),
      el(doc, "div", { class: "tn-row" }, [
        el(doc, "button", { class: "tn-sm", text: "پشتیبان‌گیری حساب", onclick: () => { panel.hidePopup(); accountDialog(win, "backup"); } }),
        el(doc, "button", { class: "tn-sm", text: "ورود در دستگاه جدید", onclick: () => { panel.hidePopup(); accountDialog(win, "restore"); } }),
      ]),
      el(doc, "hr"),
      el(doc, "div", { class: "tn-row" }, [updMsg, updBtn]),
      sw("بررسی خودکار به‌روزرسانی", updCb),
    ]);
    panel.append(root);
    doc.getElementById("mainPopupSet").append(panel);

    const sync = () => {
      const t = P.getStringPref("tommy.net.tunnel", "auto");
      tunnelSel.value = t;
      linkWrap.hidden = t !== "link" && t !== "auto";
      portWrap.hidden = t !== "local";
      exitWrap.hidden = !t.startsWith("tor") && t !== "auto";
      exitSel.value = P.getStringPref("tommy.net.exit-country", "us");
      autoCb.checked = P.getBoolPref("tommy.net.autoconnect", true);
      linkBox.value = P.getStringPref("tommy.net.link", "");
      portBox.value = P.getIntPref("tommy.net.local-port", 10808);
      splitCb.checked = P.getBoolPref("tommy.net.split", true);
      dnsSel.value = P.getStringPref("tommy.net.dns", "auto");
      saverCb.checked = P.getBoolPref("tommy.datasaver.enabled", false);
      imgCb.checked = P.getBoolPref("tommy.datasaver.images", false);
      liteSel.value = P.getStringPref("tommy.lite-mode.mode", "auto");
      panel.dataset.state = Net.status;
      bar.style.width = (Net.status === "on" ? 100 : Net.progress) + "%";
      msg.textContent = Net.message || (Net.status === "off" ? "مستقیم (بدون تونل)" : "");
      mainBtn.textContent = Net.status === "on" ? "قطع اتصال" : Net.status === "connecting" ? "لغو" : "اتصال";
      mainBtn.classList.toggle("off", Net.status !== "off" && Net.status !== "error");
    };
    Net.listeners.add(sync);
    win.addEventListener("unload", () => Net.listeners.delete(sync), { once: true });

    exitSel.addEventListener("change", () => { P.setStringPref("tommy.net.exit-country", exitSel.value); if (Net.status === "on" && P.getStringPref("tommy.net.tunnel", "").startsWith("tor")) Net.connect(); });
    autoCb.addEventListener("change", () => P.setBoolPref("tommy.net.autoconnect", autoCb.checked));
    tunnelSel.addEventListener("change", () => { P.setStringPref("tommy.net.tunnel", tunnelSel.value); sync(); });
    linkBox.addEventListener("change", () => P.setStringPref("tommy.net.link", linkBox.value.trim()));
    portBox.addEventListener("change", () => P.setIntPref("tommy.net.local-port", Math.max(1, Math.min(65535, +portBox.value || 10808))));
    splitCb.addEventListener("change", () => { P.setBoolPref("tommy.net.split", splitCb.checked); if (Net.status === "on") applyProxy(Net.port); });
    dnsSel.addEventListener("change", () => { P.setStringPref("tommy.net.dns", dnsSel.value); applyDNS(); });
    saverCb.addEventListener("change", () => { P.setBoolPref("tommy.datasaver.enabled", saverCb.checked); applySaver(); });
    imgCb.addEventListener("change", () => { P.setBoolPref("tommy.datasaver.images", imgCb.checked); applySaver(); });
    liteSel.addEventListener("change", () => P.setStringPref("tommy.lite-mode.mode", liteSel.value));
    mainBtn.addEventListener("click", () => {
      P.setStringPref("tommy.net.link", linkBox.value.trim());
      if (Net.status === "off" || Net.status === "error") Net.connect();
      else Net.disconnect();
    });
    panel.addEventListener("popupshowing", async () => {
      sync();
      chipIR.removeAttribute("ok");
      chipWW.removeAttribute("ok");
      const [ir, ww] = await Promise.all([
        testURL("https://www.aparat.com/", 6000),
        testURL("https://www.gstatic.com/generate_204", 8000),
      ]);
      chipIR.setAttribute("ok", ir ? "1" : "0");
      chipWW.setAttribute("ok", ww ? "1" : "0");
    });
    return panel;
  }

  function importData(win) {
    try {
      const { MigrationUtils } = imp("resource:///modules/MigrationUtils.sys.mjs");
      win.document.getElementById("tommy-net-panel")?.hidePopup();
      MigrationUtils.showMigrationWizard(win, {});
    } catch (e) {
      log("import", e);
      try { win.openTrustedLinkIn("about:preferences#general", "tab"); } catch (e2) {}
    }
  }

  function openReader(win) {
    try {
      const url = win.gBrowser.selectedBrowser.currentURI.spec;
      if (/^https?:/.test(url)) win.gBrowser.loadURI(Services.io.newURI("about:reader?url=" + encodeURIComponent(url)), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    } catch (e) { log("reader", e); }
  }
  function translate(win) {
    try {
      const b = win.document.getElementById("translations-button");
      if (b && !b.hidden) return b.click();
      if (win.FullPageTranslationsPanel?.open) return win.FullPageTranslationsPanel.open(new win.MouseEvent("click"));
    } catch (e) { log("translate", e); }
    win.alert?.("ترجمه برای این صفحه در دسترس نیست. زبان صفحه باید با زبان مرورگر فرق داشته باشد.");
  }

  function togglePanel(win, anchor) {
    const panel = buildPanel(win);
    if (panel.state === "open" || panel.state === "showing") return panel.hidePopup();
    anchor = anchor || win.document.getElementById("tommy-net-button") || win.document.getElementById("urlbar");
    panel.openPopup(anchor, "bottomcenter topright", 0, 0, false, false);
  }

  let widgetMade = false;
  function makeWidget() {
    if (widgetMade) return;
    widgetMade = true;
    if (P.getBoolPref("tommy.net.autoconnect", true) && Net.status === "off") {
      setTimeout(() => Net.connect(), 3000);
    }
    try {
      const { CustomizableUI } = imp("resource:///modules/CustomizableUI.sys.mjs");
      CustomizableUI.createWidget({
        id: "tommy-net-button",
        type: "button",
        label: "تامی‌نت",
        tooltiptext: "تامی‌نت: فیلترشکن داخلی و تنظیمات شبکه (Ctrl+Alt+V)",
        defaultArea: CustomizableUI.AREA_NAVBAR,
        removable: true,
        onCommand(ev) { togglePanel(ev.target.ownerGlobal, ev.target); },
      });
    } catch (e) { log("widget", e); }
  }

  function setupWindow(win) {
    try {
      win.windowUtils.loadSheetUsingURIString("data:text/css;charset=utf-8," + encodeURIComponent(CSS), win.windowUtils.AUTHOR_SHEET);
    } catch (e) { log("css", e); }
    makeWidget();
    if (!P.getBoolPref("tommy.welcome.shown", false)) {
      P.setBoolPref("tommy.welcome.shown", true);
      try {
        const tab = win.gBrowser.addTrustedTab(WELCOME_URL, { inBackground: false });
        win.gBrowser.selectedTab = tab;
      } catch (e) { log("welcome", e); }
    }
    const updateBtn = () => {
      const b = win.document.getElementById("tommy-net-button");
      if (b) b.setAttribute("tommy-state", Net.status);
    };
    Net.listeners.add(updateBtn);
    win.addEventListener("unload", () => Net.listeners.delete(updateBtn), { once: true });
    updateBtn();
    win.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.altKey && e.code === "KeyA") { e.preventDefault(); openAI(win); return; }
      if (e.ctrlKey && e.altKey && e.code === "KeyN") { e.preventDefault(); P.setBoolPref("tommy.night.enabled", !P.getBoolPref("tommy.night.enabled", false)); applyNight(); return; }
      if (e.ctrlKey && e.altKey && e.code === "KeyS") { e.preventDefault(); screenshot(win); return; }
      if (e.ctrlKey && e.altKey && (e.key === "v" || e.key === "V" || e.code === "KeyV")) {
        e.preventDefault();
        togglePanel(win);
      }
    }, true);
  }





  // ---------------------------------------------------------------- 1.2 extras
  // Sleeping tabs: tabs untouched for N minutes are unloaded (kept in the tab
  // bar, reloaded on click). Playing audio, pinned and the current tab stay.
  function tabSleeper(win) {
    const tick = () => {
      try {
        const mins = P.getIntPref("tommy.tabs.sleep-minutes", 15);
        if (mins <= 0) return;
        const gb = win.gBrowser, now = Date.now();
        for (const tab of gb.tabs) {
          if (tab.selected || tab.pinned || tab.soundPlaying || !tab.linkedPanel || tab.hasAttribute("busy")) continue;
          if (now - (tab.lastAccessed || now) > mins * 60000) gb.discardBrowser(tab);
        }
      } catch (e) { log("sleep", e); }
    };
    const id = win.setInterval(tick, 60000);
    win.addEventListener("unload", () => win.clearInterval(id), { once: true });
  }

  // Night mode for every site: one light-weight CSS filter, no extension.
  const NIGHT_CSS = "data:text/css;charset=utf-8," + encodeURIComponent(
    `@-moz-document regexp("https?://.*") {
      html { filter: invert(0.9) hue-rotate(180deg) !important; background: #111 !important; }
      img, video, picture, canvas, iframe, svg image, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }
    }`);
  function applyNight() {
    try {
      const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
      const uri = Services.io.newURI(NIGHT_CSS);
      const on = P.getBoolPref("tommy.night.enabled", false);
      const has = sss.sheetRegistered(uri, sss.USER_SHEET);
      if (on && !has) sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
      if (!on && has) sss.unregisterSheet(uri, sss.USER_SHEET);
    } catch (e) { log("night", e); }
  }

  // Speed test through whatever route is active (direct or tunnel).
  async function speedTest(win, out) {
    out.textContent = "در حال تست…";
    try {
      const t0 = Date.now();
      await fetch("https://speed.cloudflare.com/__down?bytes=1000", { cache: "no-store" });
      const ping = Date.now() - t0;
      const size = 5_000_000, t1 = Date.now();
      const r = await fetch(`https://speed.cloudflare.com/__down?bytes=${size}`, { cache: "no-store" });
      const n = (await r.arrayBuffer()).byteLength;
      const mbps = (n * 8) / ((Date.now() - t1) / 1000) / 1e6;
      out.textContent = `دانلود ${mbps.toFixed(1)} Mbps · پینگ ${ping} ms`;
    } catch (e) {
      out.textContent = "تست انجام نشد (اینترنت بین‌الملل در دسترس نیست؟)";
    }
  }

  function screenshot(win) {
    try { win.document.getElementById("tommy-net-panel")?.hidePopup(); } catch (e) {}
    try {
      const { ScreenshotsUtils } = imp("resource:///modules/ScreenshotsUtils.sys.mjs");
      ScreenshotsUtils.start(win.gBrowser.selectedBrowser, "TommyPanel");
    } catch (e) {
      try { Services.obs.notifyObservers(win, "menuitem-screenshot", "TommyPanel"); } catch (e2) { log("shot", e2); }
    }
  }

  function applyPrivacy() {
    const on = P.getBoolPref("tommy.privacy.clear-on-exit", false);
    const keys = ["privacy.sanitize.sanitizeOnShutdown", "privacy.clearOnShutdown_v2.cache", "privacy.clearOnShutdown_v2.cookiesAndStorage", "privacy.clearOnShutdown_v2.historyFormDataAndDownloads", "privacy.clearOnShutdown.cache", "privacy.clearOnShutdown.cookies", "privacy.clearOnShutdown.history"];
    for (const k of keys) { try { on ? P.setBoolPref(k, true) : P.clearUserPref(k); } catch (e) {} }
    // Saved passwords and bookmarks are never cleared.
    try { on && P.setBoolPref("privacy.clearOnShutdown.passwords", false); } catch (e) {}
  }

  // ---------------------------------------------------------------- Tommy AI
  // Free AI in a side panel, Ctrl+Alt+A. Uses the providers' own free web
  // chats (no key, no Tommy server): DeepSeek by default, or ChatGPT, Gemini,
  // Claude, Le Chat, HuggingChat. Page tools: summarize, translate to Persian,
  // explain the selection. Limits are the provider's own free-tier limits.
  const AI = {
    deepseek: { name: "DeepSeek", url: "https://chat.deepseek.com/" },
    chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/", q: "https://chatgpt.com/?q=" },
    gemini: { name: "Gemini", url: "https://gemini.google.com/" },
    claude: { name: "Claude", url: "https://claude.ai/new" },
    lechat: { name: "Le Chat", url: "https://chat.mistral.ai/chat", q: "https://chat.mistral.ai/chat?q=" },
    huggingchat: { name: "HuggingChat", url: "https://huggingface.co/chat/" },
  };
  function aiProvider() { return AI[P.getStringPref("tommy.ai.provider", "deepseek")] || AI.deepseek; }
  function applyAI() {
    try {
      P.setBoolPref("browser.ml.chat.enabled", true);
      P.setBoolPref("browser.ml.chat.sidebar", true);
      P.setBoolPref("browser.ml.chat.shortcuts", true);
      P.setStringPref("browser.ml.chat.provider", aiProvider().url);
      P.setStringPref("browser.ml.chat.prompt.prefix", "Answer in Persian (Farsi) unless asked otherwise.");
    } catch (e) { log("ai prefs", e); }
  }
  function openAI(win, prompt) {
    const pr = aiProvider();
    if (prompt) {
      try { Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(prompt); } catch (e) {}
    }
    if (prompt && pr.q) { win.openTrustedLinkIn(pr.q + encodeURIComponent(prompt), "tab"); return; }
    try {
      if (win.SidebarController) { win.SidebarController.show("viewGenaiChatSidebar"); if (prompt) notify(win, "متن در کلیپ‌بورد است؛ در پنل هوش مصنوعی Ctrl+V بزنید."); return; }
    } catch (e) { log("ai sidebar", e); }
    win.openTrustedLinkIn(pr.url, "tab");
    if (prompt) notify(win, "متن در کلیپ‌بورد است؛ در چت Ctrl+V بزنید.");
  }
  function notify(win, label) {
    try { win.gNotificationBox.appendNotification("tommy-ai-" + Date.now(), { label, priority: win.gNotificationBox.PRIORITY_INFO_LOW }, []); } catch (e) {}
  }
  async function pageText(win) {
    const b = win.gBrowser.selectedBrowser;
    let sel = "";
    try { sel = (await b.browsingContext.currentWindowGlobal.getActor("Tommy")?.sendQuery?.("sel")) || ""; } catch (e) {}
    return { title: b.contentTitle || "", url: b.currentURI.spec, sel };
  }
  async function aiTool(win, kind) {
    const { title, url } = await pageText(win);
    const prompts = {
      sum: `این صفحه را به فارسی در ۵ نکته‌ی کوتاه خلاصه کن:\n${title}\n${url}`,
      tr: `متن این صفحه را روان به فارسی ترجمه کن:\n${title}\n${url}`,
      ask: `درباره‌ی این صفحه سؤال دارم:\n${title}\n${url}\n`,
    };
    openAI(win, prompts[kind]);
  }


  // ---------------------------------------------------------------- Persian UI
  function applyUIFont() {
    if (!P.getBoolPref("tommy.ui.persian-font", true)) return;
    const css = `@namespace url("http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul");
      @-moz-document url-prefix("chrome://browser/"), url-prefix("about:") {
        :root, menupopup, panel, tooltip, toolbarbutton, menuitem, menu, label, description, input, textarea, button, select {
          font-family: "Vazirmatn", "Segoe UI", Tahoma, sans-serif !important;
        }
        :root:-moz-locale-dir(rtl) .tab-label { line-height: 1.6 !important; }
        /* Tommy look: violet accent, calm dark surfaces, no heavy effects */
        :root { --tommy-accent: #8b5cf6; accent-color: #8b5cf6; --focus-outline-color: #8b5cf6 !important; --toolbarbutton-icon-fill-attention: #8b5cf6 !important; --zen-primary-color: #8b5cf6 !important; }
        .tab-background[selected] { box-shadow: inset 0 0 0 1px rgba(139,92,246,.55) !important; }
        #urlbar[focused] > #urlbar-background { outline: 2px solid #8b5cf6 !important; }
      }`;
    try {
      const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
      const uri = Services.io.newURI("data:text/css;charset=utf-8," + encodeURIComponent(css));
      if (!sss.sheetRegistered(uri, sss.USER_SHEET)) sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    } catch (e) { log("ui font", e); }
  }

  // ---------------------------------------------------------------- Tommy account (serverless)
  // An account is an email + password. Everything is encrypted on this
  // computer (PBKDF2 600k + AES-256-GCM) into one .tommy file that the user
  // keeps anywhere (Google Drive, a USB stick, Telegram Saved Messages).
  // On a new device: sign in with the same email + password, pick the file,
  // and bookmarks, saved passwords, VPN links and settings come back.
  const tEnc = new TextEncoder(), tDec = new TextDecoder();
  const toB64 = (u) => btoa(String.fromCharCode(...u));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function deriveKey(email, pass, salt) {
    const base = await crypto.subtle.importKey("raw", tEnc.encode(email.trim().toLowerCase() + "\u0000" + pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function collectData() {
    const out = { v: 1, at: new Date().toISOString(), prefs: {}, logins: [], bookmarks: null };
    for (const k of P.getChildList("tommy.")) {
      try {
        const t = P.getPrefType(k);
        out.prefs[k] = t === P.PREF_BOOL ? P.getBoolPref(k) : t === P.PREF_INT ? P.getIntPref(k) : P.getStringPref(k);
      } catch (e) {}
    }
    try {
      out.logins = (await Services.logins.getAllLogins()).map((l) => ({ origin: l.origin, formActionOrigin: l.formActionOrigin, httpRealm: l.httpRealm, username: l.username, password: l.password, usernameField: l.usernameField, passwordField: l.passwordField }));
    } catch (e) { log("acct logins", e); }
    try {
      const { PlacesUtils } = imp("resource://gre/modules/PlacesUtils.sys.mjs");
      out.bookmarks = await PlacesUtils.promiseBookmarksTree(PlacesUtils.bookmarks.rootGuid);
    } catch (e) { log("acct bookmarks", e); }
    return out;
  }
  async function restoreData(d) {
    for (const [k, v] of Object.entries(d.prefs || {})) {
      try { typeof v === "boolean" ? P.setBoolPref(k, v) : typeof v === "number" ? P.setIntPref(k, v) : P.setStringPref(k, String(v)); } catch (e) {}
    }
    try {
      const have = new Set((await Services.logins.getAllLogins()).map((l) => l.origin + "|" + l.username));
      const add = [];
      for (const l of d.logins || []) {
        if (have.has(l.origin + "|" + l.username)) continue;
        const li = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
        li.init(l.origin, l.formActionOrigin || null, l.httpRealm || null, l.username || "", l.password || "", l.usernameField || "", l.passwordField || "");
        add.push(li);
      }
      if (add.length) await Services.logins.addLogins(add);
    } catch (e) { log("acct restore logins", e); }
    try {
      if (d.bookmarks) {
        const { BookmarkJSONUtils } = imp("resource://gre/modules/BookmarkJSONUtils.sys.mjs");
        await BookmarkJSONUtils.importFromJSON(JSON.stringify(d.bookmarks), { replace: false });
      }
    } catch (e) { log("acct restore bookmarks", e); }
  }
  function pickFile(win, save) {
    return new Promise((res) => {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
      fp.init(win.browsingContext, save ? "ذخیره‌ی پشتیبان تامی" : "انتخاب فایل حساب تامی", save ? Ci.nsIFilePicker.modeSave : Ci.nsIFilePicker.modeOpen);
      fp.appendFilter("Tommy account", "*.tommy");
      if (save) fp.defaultString = "tommy-account.tommy";
      fp.open((r) => res(r === Ci.nsIFilePicker.returnCancel ? null : fp.file.path));
    });
  }
  const Account = {
    get email() { return P.getStringPref("tommy.account.email", ""); },
    async backup(win, email, pass) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(email, pass, salt);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, tEnc.encode(JSON.stringify(await collectData()))));
      const path = await pickFile(win, true);
      if (!path) return false;
      await IOUtils.writeUTF8(path, JSON.stringify({ tommy: 1, email: email.trim().toLowerCase(), salt: toB64(salt), iv: toB64(iv), data: toB64(ct) }));
      P.setStringPref("tommy.account.email", email.trim().toLowerCase());
      P.setStringPref("tommy.account.file", path);
      P.setIntPref("tommy.account.last-backup", Math.floor(Date.now() / 1000));
      return true;
    },
    async restore(win, email, pass) {
      const path = await pickFile(win, false);
      if (!path) return false;
      const f = JSON.parse(await IOUtils.readUTF8(path));
      const key = await deriveKey(email, pass, unb64(f.salt));
      let plain;
      try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(f.iv) }, key, unb64(f.data)); }
      catch (e) { throw new Error("ایمیل یا رمز اشتباه است"); }
      await restoreData(JSON.parse(tDec.decode(plain)));
      P.setStringPref("tommy.account.email", email.trim().toLowerCase());
      P.setStringPref("tommy.account.file", path);
      return true;
    },
  };

  function accountDialog(win, mode) {
    const doc = win.document;
    const Services_prompt = Services.prompt;
    const email = { value: Account.email }, pass = { value: "" };
    const title = mode === "backup" ? "حساب تامی — پشتیبان‌گیری" : "حساب تامی — ورود در دستگاه جدید";
    const text = mode === "backup"
      ? "ایمیل و یک رمز قوی بنویسید. همه‌چیز روی همین کامپیوتر رمزنگاری می‌شود و فقط با همین ایمیل و رمز باز می‌شود. فایل را در گوگل‌درایو یا جای امن نگه دارید."
      : "همان ایمیل و رمزی که موقع پشتیبان‌گیری زدید را وارد کنید، بعد فایل .tommy را انتخاب کنید.";
    if (!Services_prompt.promptUsernameAndPassword(win, title, text, email, pass)) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value) || pass.value.length < 8) {
      Services_prompt.alert(win, title, "ایمیل معتبر و رمز حداقل ۸ حرفی لازم است.");
      return;
    }
    (mode === "backup" ? Account.backup(win, email.value, pass.value) : Account.restore(win, email.value, pass.value))
      .then((ok) => ok && Services_prompt.alert(win, title, mode === "backup" ? "پشتیبان ذخیره شد ✓" : "اطلاعات حساب برگشت ✓ (بوکمارک‌ها، رمزها، تنظیمات و لینک‌های VPN)"))
      .catch((e) => Services_prompt.alert(win, title, String(e.message || e)));
  }

  // ---------------------------------------------------------------- Tommy Turbo
  // Makes pages load faster on slow or filtered lines: fewer bytes (ads and
  // trackers blocked, no autoplay video, lazy images), more parallel
  // connections, HTTP/3, a larger cache, and early DNS/TLS for links.
  // It cannot raise the line's own bandwidth.
  const TURBO = {
    "network.http.http3.enable": true,
    "network.http.max-persistent-connections-per-server": 10,
    "network.http.max-connections": 1200,
    "network.dns.disablePrefetch": false,
    "network.dns.disablePrefetchFromHTTPS": false,
    "network.prefetch-next": true,
    "network.predictor.enabled": true,
    "network.predictor.enable-prefetch": true,
    "browser.cache.disk.capacity": 1048576,
    "browser.cache.disk.smart_size.enabled": false,
    "media.autoplay.default": 5,
    "media.autoplay.blocking_policy": 2,
    "privacy.trackingprotection.enabled": true,
    "privacy.trackingprotection.socialtracking.enabled": true,
    "dom.image-lazy-loading.enabled": true,
    "network.http.speculative-parallel-limit": 10,
    "browser.urlbar.speculativeConnect.enabled": true,
    "network.http.rcwn.enabled": true,
  };
  function applyTurbo() {
    const on = P.getBoolPref("tommy.turbo.enabled", true);
    for (const [k, v] of Object.entries(TURBO)) {
      try {
        if (P.getBoolPref("tommy.datasaver.enabled", false) && k in SAVER) continue;
        if (!on) { P.clearUserPref(k); continue; }
        typeof v === "boolean" ? P.setBoolPref(k, v) : P.setIntPref(k, v);
      } catch (e) {}
    }
  }

  // ---------------------------------------------------------------- updater
  // In-browser updates from GitHub Releases (no server needed). A release
  // carries TommySetup-<ver>-win64.exe and a matching .sha256 file. The
  // download goes through the active tunnel, is checked against SHA-256,
  // then the setup runs silently (/update) and reopens Tommy. Profile data
  // lives in %APPDATA% and is never touched.
  const TOMMY_VERSION = "1.2.1";
  const REPO = "Taymaz1391/tommy-browser";
  const Upd = {
    state: "idle", info: null, listeners: new Set(),
    set(state, info) { this.state = state; if (info !== undefined) this.info = info; for (const f of this.listeners) { try { f(); } catch (e) {} } },
  };
  const verNum = (v) => String(v).replace(/^v/i, "").split(".").map((x) => parseInt(x, 10) || 0);
  const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  try { D.setStringPref("tommy.version", TOMMY_VERSION); } catch (e) {}

  async function checkUpdate(manual) {
    if (Upd.state === "downloading") return;
    Upd.set("checking");
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const rel = await r.json();
      P.setIntPref("tommy.update.last-check", Math.floor(Date.now() / 1000));
      const exe = (rel.assets || []).find((a) => /win64\.exe$/i.test(a.name));
      const sha = (rel.assets || []).find((a) => /\.sha256$/i.test(a.name));
      if (!exe || !newer(rel.tag_name, TOMMY_VERSION)) { Upd.set("latest", null); return; }
      Upd.set("available", { version: String(rel.tag_name).replace(/^v/i, ""), notes: (rel.body || "").slice(0, 600), url: exe.browser_download_url, size: exe.size, sha: sha && sha.browser_download_url });
      if (!manual) notifyUpdate();
    } catch (e) {
      log("update check", e);
      Upd.set(manual ? "error" : "idle", null);
    }
  }

  async function installUpdate() {
    const info = Upd.info;
    if (!info || Upd.state === "downloading") return;
    Upd.set("downloading");
    try {
      const r = await fetch(info.url, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const buf = new Uint8Array(await r.arrayBuffer());
      if (info.sha) {
        const want = (await (await fetch(info.sha, { cache: "no-store" })).text()).trim().split(/\s+/)[0].toLowerCase();
        const got = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
        if (want && got !== want) throw new Error("checksum mismatch");
      }
      const dir = PathUtils.join(PathUtils.tempDir, "tommy-update");
      await IOUtils.makeDirectory(dir, { ignoreExisting: true });
      const file = PathUtils.join(dir, `TommySetup-${info.version}-win64.exe`);
      await IOUtils.write(file, buf);
      Upd.set("ready");
      // Hand off to the installer: it waits for Tommy to close, replaces the
      // program files, then starts the new version.
      const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      f.initWithPath(file);
      const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
      proc.init(f);
      proc.runw(false, ["-y"], 1);
      Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
    } catch (e) {
      log("update install", e);
      Upd.set("error");
    }
  }

  function notifyUpdate() {
    try {
      const win = Services.wm.getMostRecentWindow("navigator:browser");
      if (!win || !Upd.info) return;
      win.gNotificationBox.appendNotification("tommy-update", {
        label: `نسخه‌ی جدید تامی (${Upd.info.version}) آماده است.`,
        priority: win.gNotificationBox.PRIORITY_INFO_HIGH,
      }, [
        { label: "به‌روزرسانی و راه‌اندازی دوباره", accessKey: "U", callback: () => { installUpdate(); } },
        { label: "بعداً", accessKey: "L", callback: () => {} },
      ]);
    } catch (e) { log("update notify", e); }
  }

  function scheduleUpdateChecks() {
    if (!P.getBoolPref("tommy.update.auto", true)) return;
    const last = P.getIntPref("tommy.update.last-check", 0);
    const due = Date.now() / 1000 - last > 12 * 3600;
    // Wait until the tunnel had a chance to come up, so GitHub is reachable.
    setTimeout(() => { if (due) checkUpdate(false); }, 45000);
  }

  // ---------------------------------------------------------------- boot
  Services.obs.addObserver({
    observe(subject) {
      try { setupWindow(subject); } catch (e) { log("window", e); }
      try { tabSleeper(subject); } catch (e) { log("sleeper", e); }
    },
  }, "browser-delayed-startup-finished");

  Services.obs.addObserver({
    observe() {
      setNewTab();
      try { applyDNS(); applySaver(); } catch (e) {}
      try { scheduleUpdateChecks(); } catch (e) {}
      try { applyTurbo(); } catch (e) {}
      try { applyAI(); applyUIFont(); } catch (e) {}
      try { applyNight(); applyPrivacy(); } catch (e) {}
      // A previous session left the proxy pointed at a tunnel that is not running.
      if (P.getStringPref("tommy.net.mode", "direct") !== "direct") {
        applyDirect();
        P.setStringPref("tommy.net.mode", "direct");
      }
    },
  }, "final-ui-startup");

  Services.obs.addObserver({
    observe() {
      const p = Net.proc;
      Net.proc = null;
      try { p && p.kill(100); } catch (e) {}
      if (P.getStringPref("tommy.net.mode", "direct") !== "direct") applyDirect();
    },
  }, "quit-application");

  log("core loaded");
