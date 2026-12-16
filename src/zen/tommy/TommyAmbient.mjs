// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/**
 * Tommy Ambient Music
 *
 * Plays a music file the user picks from their own computer while a new tab
 * (or the home page) is in front. Nothing is bundled: Tommy ships no audio.
 *
 *   tommy.ambient.enabled   bool    master switch (default false)
 *   tommy.ambient.file      string  absolute path of the chosen file
 *   tommy.ambient.volume    int     0-100 (default 35)
 *
 * Never plays in Lite Mode, in private windows, or while a page is playing
 * its own sound. Ctrl+Alt+M (Cmd+Opt+M on macOS) picks a file / toggles it.
 */
{
  const ENABLED = "tommy.ambient.enabled";
  const FILE = "tommy.ambient.file";
  const VOLUME = "tommy.ambient.volume";
  const NEWTAB_URLS = new Set(["about:newtab", "about:home", "about:blank", "about:privatebrowsing"]);

  const TommyAmbient = {
    audio: null,
    fadeTimer: null,

    init() {
      if (PrivateBrowsingUtils.isWindowPrivate(window)) {
        return;
      }
      this.onChange = () => this.update();
      for (const p of [ENABLED, FILE, VOLUME, "tommy.lite-mode.active"]) {
        Services.prefs.addObserver(p, this.onChange);
      }
      gBrowser.tabContainer.addEventListener("TabSelect", this.onChange);
      gBrowser.addTabsProgressListener(this);
      window.addEventListener("activate", this.onChange);
      window.addEventListener("deactivate", this.onChange);
      window.addEventListener("unload", () => this.uninit(), { once: true });
      this.addMenuAndShortcut();
      this.update();
    },

    uninit() {
      for (const p of [ENABLED, FILE, VOLUME, "tommy.lite-mode.active"]) {
        Services.prefs.removeObserver(p, this.onChange);
      }
      gBrowser.removeTabsProgressListener(this);
      this.stop(true);
    },

    // Tabs progress listener: URL changes in the selected tab.
    onLocationChange(aBrowser) {
      if (aBrowser == gBrowser.selectedBrowser) {
        this.update();
      }
    },

    get fileURL() {
      const path = Services.prefs.getStringPref(FILE, "");
      if (!path) return null;
      try {
        const f = new FileUtils.File(path);
        return f.exists() ? Services.io.newFileURI(f).spec : null;
      } catch (e) {
        return null;
      }
    },

    shouldPlay() {
      if (!Services.prefs.getBoolPref(ENABLED, false)) return false;
      if (document.documentElement.hasAttribute("tommy-lite")) return false;
      if (Services.focus.activeWindow != window) return false;
      const tab = gBrowser.selectedTab;
      if (tab.hasAttribute("soundplaying")) return false;
      return NEWTAB_URLS.has(gBrowser.currentURI?.spec) && !!this.fileURL;
    },

    update() {
      if (this.shouldPlay()) {
        this.play();
      } else {
        this.stop();
      }
    },

    targetVolume() {
      return Math.min(100, Math.max(0, Services.prefs.getIntPref(VOLUME, 35))) / 100;
    },

    play() {
      const url = this.fileURL;
      if (!this.audio || this.audio.dataset.src != url) {
        this.stop(true);
        this.audio = new Audio(url);
        this.audio.dataset.src = url;
        this.audio.loop = true;
        this.audio.volume = 0;
      }
      this.audio.play().catch(() => {});
      this.fade(this.targetVolume());
    },

    stop(now = false) {
      if (!this.audio) return;
      if (now) {
        clearInterval(this.fadeTimer);
        this.audio.pause();
        this.audio.removeAttribute("src");
        this.audio = null;
        return;
      }
      this.fade(0, () => this.audio?.pause());
    },

    fade(to, done) {
      clearInterval(this.fadeTimer);
      const a = this.audio;
      const step = (to - a.volume) / 12;
      this.fadeTimer = setInterval(() => {
        const next = a.volume + step;
        if (step == 0 || (step > 0 ? next >= to : next <= to)) {
          a.volume = to;
          clearInterval(this.fadeTimer);
          done?.();
        } else {
          a.volume = next;
        }
      }, 40);
    },

    async pickFile() {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
      fp.init(window.browsingContext, "Tommy – background music", Ci.nsIFilePicker.modeOpen);
      fp.appendFilter("Audio", "*.mp3; *.ogg; *.opus; *.wav; *.flac; *.m4a; *.aac; *.webm");
      const rv = await new Promise(r => fp.open(r));
      if (rv == Ci.nsIFilePicker.returnOK && fp.file) {
        Services.prefs.setStringPref(FILE, fp.file.path);
        Services.prefs.setBoolPref(ENABLED, true);
      }
    },

    toggle() {
      if (!this.fileURL) {
        this.pickFile();
        return;
      }
      Services.prefs.setBoolPref(ENABLED, !Services.prefs.getBoolPref(ENABLED, false));
    },

    addMenuAndShortcut() {
      const keyset = document.getElementById("mainKeyset");
      if (keyset && !document.getElementById("key_tommyAmbient")) {
        const key = document.createXULElement("key");
        key.id = "key_tommyAmbient";
        key.setAttribute("key", "M");
        key.setAttribute("modifiers", "accel,alt");
        key.addEventListener("command", () => this.toggle());
        keyset.appendChild(key);
      }
      const tools = document.getElementById("menu_ToolsPopup");
      if (tools && !document.getElementById("menu_tommyAmbient")) {
        const pick = document.createXULElement("menuitem");
        pick.id = "menu_tommyAmbient";
        pick.setAttribute("label", "Background music…");
        pick.setAttribute("key", "key_tommyAmbient");
        pick.addEventListener("command", () => this.pickFile());
        const off = document.createXULElement("menuitem");
        off.id = "menu_tommyAmbientToggle";
        off.setAttribute("type", "checkbox");
        off.setAttribute("label", "Play background music on new tab");
        off.addEventListener("command", () =>
          Services.prefs.setBoolPref(ENABLED, off.getAttribute("checked") == "true"));
        tools.addEventListener("popupshowing", () =>
          off.setAttribute("checked", Services.prefs.getBoolPref(ENABLED, false)));
        tools.prepend(pick, off, document.createXULElement("menuseparator"));
      }
    },
  };

  ChromeUtils.defineESModuleGetters(window, {
    FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
    PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  });

  const onStartup = subject => {
    if (subject == window) {
      Services.obs.removeObserver(onStartup, "browser-delayed-startup-finished");
      TommyAmbient.init();
    }
  };
  Services.obs.addObserver(onStartup, "browser-delayed-startup-finished");
  window.gTommyAmbient = TommyAmbient;
}
