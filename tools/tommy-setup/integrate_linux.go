// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//go:build linux

package main

import (
	"fmt"
	"os"
	"path/filepath"
)

func integrate(dir string) (string, error) {
	exe := filepath.Join(dir, "tommy", "tommy")
	if _, err := os.Stat(exe); err != nil {
		exe = filepath.Join(dir, "tommy")
	}
	home, _ := os.UserHomeDir()
	icon := filepath.Join(filepath.Dir(exe), "browser", "chrome", "icons", "default", "default128.png")
	desktop := fmt.Sprintf("[Desktop Entry]\nName=Tommy Browser\nComment=Fast, private, beautiful\nExec=%s %%u\nIcon=%s\nType=Application\nCategories=Network;WebBrowser;\nMimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;\nStartupWMClass=tommy\nTerminal=false\n", exe, icon)
	apps := filepath.Join(home, ".local", "share", "applications")
	os.MkdirAll(apps, 0o755)
	bin := filepath.Join(home, ".local", "bin")
	os.MkdirAll(bin, 0o755)
	os.Remove(filepath.Join(bin, "tommy"))
	os.Symlink(exe, filepath.Join(bin, "tommy"))
	return exe, os.WriteFile(filepath.Join(apps, "tommy-browser.desktop"), []byte(desktop), 0o644)
}
