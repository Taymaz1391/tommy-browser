// Tommy 1.1 defaults: tuned for low-end PCs (4 GB RAM, Celeron/Atom, Intel UHD).
// These are defaults only; anything the user changes in about:config wins.

// --- Fewer, lighter processes ---
pref("dom.ipc.processCount", 2);
pref("dom.ipc.processCount.webIsolated", 1);
pref("fission.webContentIsolationStrategy", 2);
pref("dom.ipc.processPrelaunch.enabled", false);
pref("browser.preferences.defaultPerformanceSettings.enabled", false);

// --- Memory ---
pref("browser.tabs.unloadOnLowMemory", true);
pref("browser.low_commit_space_threshold_percent", 30);
pref("browser.sessionhistory.max_total_viewers", 1);
pref("browser.cache.memory.capacity", 65536);
pref("image.mem.surfacecache.max_size_kb", 262144);
pref("browser.sessionstore.interval", 60000);
pref("browser.sessionstore.restore_on_demand", true);
pref("browser.sessionstore.restore_tabs_lazily", true);
pref("browser.startup.preXulSkeletonUI", false);

// --- GPU / video on Intel UHD 600 ---
pref("media.hardware-video-decoding.enabled", true);
pref("ui.prefersReducedMotion", 1);

// --- Local AI off (not shipped in this build) ---
pref("browser.ml.enable", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("extensions.ml.enabled", false);

// --- Offline translation (Firefox Translations, runs on-device) ---
pref("browser.translations.enable", true);
pref("browser.translations.automaticallyPopup", true);

// --- Works with Iranian sites (many are http-only) ---
pref("dom.security.https_only_mode", false);
pref("dom.security.https_first", true);

// --- Smart DNS: DoH first, falls back to system DNS (national internet) ---
pref("network.trr.mode", 2);
pref("network.trr.uri", "https://cloudflare-dns.com/dns-query");
pref("network.trr.custom_uri", "https://cloudflare-dns.com/dns-query");
pref("network.trr.max-fails", 2);
pref("network.trr.request_timeout_ms", 1500);
pref("network.trr.strict_native_fallback", false);

// --- Proxy DNS through the tunnel ---
pref("network.proxy.socks_remote_dns", true);
pref("network.proxy.socks5_remote_dns", true);
pref("network.proxy.failover_direct", false);

// --- Persian: Vazirmatn everywhere ---
pref("font.name.sans-serif.ar", "Vazirmatn");
pref("font.name.serif.ar", "Vazirmatn");
pref("font.name-list.sans-serif.ar", "Vazirmatn, Tahoma, Segoe UI");
pref("intl.accept_languages", "fa-IR, fa, en-US, en");
pref("gfx.bundled-fonts.activate", 1);

// --- Bundled uBlock Origin ---
pref("extensions.autoDisableScopes", 0);
pref("extensions.enabledScopes", 15);

// --- Start page instead of the floating URL bar ---
pref("zen.urlbar.replace-newtab", false);
pref("browser.startup.page", 3);

// --- Downloads: keep partial files so they resume ---
pref("browser.download.manager.addToRecentDocs", false);
pref("network.http.network-changed.timeout", 10);

// --- Tommy settings ---
pref("tommy.net.mode", "direct");
pref("tommy.net.tunnel", "auto");
pref("tommy.net.split", true);
pref("tommy.net.local-port", 10808);
pref("tommy.net.link", "");
pref("tommy.net.dns", "auto");
pref("tommy.datasaver.enabled", false);
pref("tommy.datasaver.images", false);
pref("tommy.net.autoconnect", true);
pref("tommy.net.exit-country", "us");

// Tommy updater
pref("tommy.update.auto", true);
pref("app.update.enabled", false);
pref("app.update.auto", false);
pref("tommy.turbo.enabled", true);

// Full Persian: UI in Farsi by default (English stays one click away in Settings)
pref("intl.locale.requested", "fa,en-US");
pref("intl.regional_prefs.use_os_locales", false);
pref("font.name.monospace.ar", "Vazirmatn");
pref("font.name-list.serif.ar", "Vazirmatn, Tahoma");
pref("font.name.sans-serif.x-western", "Segoe UI");
pref("layout.css.text-justify.enabled", true);
pref("spellchecker.dictionary", "fa-IR,en-US");
pref("tommy.ui.persian-font", true);
// Tommy AI
pref("tommy.ai.provider", "deepseek");
pref("browser.ml.chat.enabled", true);
pref("browser.ml.chat.sidebar", true);

// Tommy 1.2
pref("tommy.tabs.sleep-minutes", 15);
pref("browser.tabs.unloadOnLowMemory", true);
pref("tommy.night.enabled", false);
pref("tommy.privacy.clear-on-exit", false);
pref("media.videocontrols.picture-in-picture.video-toggle.enabled", true);
pref("screenshots.browser.component.enabled", true);

// Tommy 1.2 — low CPU on Celeron/4 GB
pref("toolkit.cosmeticAnimations.enabled", false);
pref("ui.prefersReducedMotion", 1);
pref("zen.view.experimental-no-window-controls", false);
pref("zen.theme.gradient", false);
pref("zen.theme.essentials-favicon-bg", false);
pref("browser.sessionstore.interval", 60000);
pref("browser.tabs.min_inactive_duration_before_unload", 600000);
pref("dom.ipc.processPrelaunch.enabled", false);
pref("dom.ipc.keepProcessesAlive.web", 0);
pref("browser.preferences.defaultPerformanceSettings.enabled", false);
pref("dom.min_background_timeout_value", 10000);
pref("dom.timeout.throttling_delay", 10000);
pref("dom.timeout.budget_throttling_max_delay", 30000);
pref("media.hardware-video-decoding.enabled", true);
pref("gfx.webrender.compositor", true);
pref("image.mem.decode_bytes_at_a_time", 65536);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("app.normandy.enabled", false);
pref("browser.ping-centre.telemetry", false);
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.discovery.enabled", false);
pref("browser.ml.enable", false);

// --- Tommy 1.2.1: stronger blocking (works with uBlock Origin lists in policies.json) ---
pref("browser.contentblocking.category", "strict");
pref("privacy.trackingprotection.enabled", true);
pref("privacy.trackingprotection.socialtracking.enabled", true);
pref("privacy.trackingprotection.cryptomining.enabled", true);
pref("privacy.trackingprotection.fingerprinting.enabled", true);
pref("privacy.query_stripping.enabled", true);
pref("privacy.query_stripping.enabled.pbmode", true);
pref("network.cookie.cookieBehavior", 5);
pref("cookiebanners.service.mode", 1);
pref("cookiebanners.service.mode.privateBrowsing", 1);
pref("dom.disable_open_during_load", true);
pref("dom.popup_allowed_events", "click dblclick");
pref("media.autoplay.default", 1);

// --- Tommy 1.2.1: minimal interface ---
pref("browser.uidensity", 1);
pref("browser.toolbars.bookmarks.visibility", "never");
pref("browser.tabs.firefox-view", false);
pref("extensions.pocket.enabled", false);
pref("browser.urlbar.suggest.trending", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("browser.urlbar.trimHttps", true);
pref("browser.discovery.enabled", false);
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.aboutwelcome.enabled", false);
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_welcome_url.additional", "");
pref("browser.startup.homepage_override.mstone", "ignore");
