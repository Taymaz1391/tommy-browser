# Tommy layer (1.1)

Copied on top of a finished build (the folder that holds `tommy.exe` / `xul.dll`).
Adds: TommyNet (Tor + Snowflake/obfs4/Meek, Xray for vless/vmess/trojan/ss links,
local proxy apps), smart split routing (Iranian sites direct), smart DNS,
data saver, low-end tuning, Tommy start page with Jalali calendar, bundled
Vazirmatn and uBlock Origin.

Layout after applying:

    defaults/pref/autoconfig.js, tommy-tuning.js
    tommy.cfg
    tommy/tommy-core.sys.mjs, tommy/start/index.html
    tommy/net/tor/{tor.exe, lyrebird.exe, pt_config.json}   (Tor Expert Bundle)
    tommy/net/xray/xray.exe                                  (XTLS/Xray-core)
    distribution/extensions/uBlock0@raymondhill.net.xpi
    fonts/Vazirmatn-Regular.ttf, Vazirmatn-Bold.ttf

Shortcut: Ctrl+Alt+V opens the TommyNet panel.
