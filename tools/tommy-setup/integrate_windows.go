// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func findExe(dir string) string {
	for _, p := range []string{filepath.Join(dir, "tommy.exe"), filepath.Join(dir, "tommy", "tommy.exe")} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func integrate(dir string) (string, error) {
	exe := findExe(dir)
	if exe == "" {
		return "", fmt.Errorf("tommy.exe not found")
	}
	ps := fmt.Sprintf(`$s=New-Object -ComObject WScript.Shell;`+
		`foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){`+
		`$l=$s.CreateShortcut((Join-Path $d 'Tommy Browser.lnk'));$l.TargetPath='%s';$l.WorkingDirectory='%s';$l.Save()}`,
		exe, filepath.Dir(exe))
	cmd := exec.Command("powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps)
	return exe, cmd.Run()
}
