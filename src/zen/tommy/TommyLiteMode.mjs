// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

/**
 * Tommy Lite Mode
 *
 * Makes Tommy usable on very weak machines (2 GB RAM, no GPU) while keeping
 * the full visual experience on capable hardware.
 *
 *   tommy.lite-mode.mode = "auto" | "on" | "off"
 *     auto: enabled when RAM <= tommy.lite-mode.ram-threshold-mb or when the
 *           window is composited in software (no usable GPU).
 *
 * Everything is applied on the *default* pref branch, so it is never written
 * to the profile: anything the user changes by hand still wins, and turning
 * lite mode off restores normal behaviour on the next start.
 */

const MODE_PREF = "tommy.lite-mode.mode";
const RAM_PREF = "tommy.lite-mode.ram-threshold-mb";
const ACTIVE_PREF = "tommy.lite-mode.active";

// Values tuned for 2-4 GB machines without hardware acceleration.
const LITE_DEFAULTS = {
  // Fewer content processes = far less memory.
  "dom.ipc.processCount": 2,
  "dom.ipc.processCount.webIsolated": 1,
  "dom.ipc.keepProcessesAlive.web": 0,
  "dom.ipc.processPrelaunch.enabled": false,
  // Unload background tabs before the system starts swapping.
  "browser.tabs.unloadOnLowMemory": true,
  "browser.low_commit_space_threshold_mb": 400,
  "browser.low_commit_space_threshold_percent": 10,
  // Do not keep whole pages in memory for back/forward.
  "browser.sessionhistory.max_total_viewers": 0,
  "browser.sessionstore.restore_on_demand": true,
  "browser.sessionstore.interval": 60000,
  // Small caches.
  "browser.cache.memory.capacity": 32768,
  "image.mem.surfacecache.max_size_kb": 131072,
  "media.memory_cache_max_size": 16384,
  // Less background work.
  "network.prefetch-next": false,
  "network.http.speculative-parallel-limit": 0,
  "browser.urlbar.speculativeConnect.enabled": false,
  "browser.newtabpage.activity-stream.feeds.topsites": false,
  "browser.newtabpage.activity-stream.feeds.section.topstories": false,
  // Smooth scrolling and animations cost CPU when there is no GPU.
  "general.smoothScroll": false,
  "toolkit.cosmeticAnimations.enabled": false,
  "ui.prefersReducedMotion": 1,
  // Zen visual effects.
  "zen.glance.animation-duration": 0,
};

class TommyLiteMode {
  #active = false;

  get active() {
    return this.#active;
  }

  #totalRamMb() {
    try {
      return Math.round(Services.sysinfo.getProperty("memsize") / 1048576);
    } catch {
      return 0;
    }
  }

  #isSoftwareRendering(aWindow) {
    try {
      const type = aWindow.windowUtils.layerManagerType || "";
      return /software|basic/i.test(type);
    } catch {
      return false;
    }
  }

  shouldEnable(aWindow) {
    const mode = Services.prefs.getStringPref(MODE_PREF, "auto");
    if (mode === "on") {
      return true;
    }
    if (mode === "off") {
      return false;
    }
    const threshold = Services.prefs.getIntPref(RAM_PREF, 4096);
    const ram = this.#totalRamMb();
    return (ram > 0 && ram <= threshold) || this.#isSoftwareRendering(aWindow);
  }

  #applyDefaults() {
    const branch = Services.prefs.getDefaultBranch("");
    for (const [name, value] of Object.entries(LITE_DEFAULTS)) {
      try {
        switch (typeof value) {
          case "boolean":
            branch.setBoolPref(name, value);
            break;
          case "number":
            branch.setIntPref(name, value);
            break;
          default:
            branch.setStringPref(name, value);
        }
      } catch (e) {
        console.warn("Tommy lite mode: could not set", name, e);
      }
    }
  }

  init(aWindow) {
    this.#active = this.shouldEnable(aWindow);
    Services.prefs.getDefaultBranch("").setBoolPref(ACTIVE_PREF, this.#active);
    if (this.#active) {
      if (!Services.prefs.getBoolPref("tommy.lite-mode.applied-this-session", false)) {
        this.#applyDefaults();
        Services.prefs
          .getDefaultBranch("")
          .setBoolPref("tommy.lite-mode.applied-this-session", true);
      }
      aWindow.document.documentElement.setAttribute("tommy-lite", "true");
    } else {
      aWindow.document.documentElement.removeAttribute("tommy-lite");
      // The compositor type is only known after the first paint: re-check so
      // GPU-less machines still lose the heavy effects in this session.
      aWindow.addEventListener(
        "MozAfterPaint",
        () => {
          if (this.shouldEnable(aWindow)) {
            this.#active = true;
            this.#applyDefaults();
            aWindow.document.documentElement.setAttribute("tommy-lite", "true");
          }
        },
        { once: true }
      );
    }
    Services.prefs.addObserver(MODE_PREF, () => {
      // Visual part switches instantly; memory settings apply after restart.
      const on = this.shouldEnable(aWindow);
      aWindow.document.documentElement.toggleAttribute("tommy-lite", on);
    });
  }
}

window.gTommyLiteMode = new TommyLiteMode();
window.gTommyLiteMode.init(window);
