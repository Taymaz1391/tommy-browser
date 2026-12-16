// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//go:build darwin

package main

import (
	"os/exec"
	"path/filepath"
)

func integrate(dir string) (string, error) {
	app := filepath.Join(dir, appName+".app")
	// The build is downloaded by us, not a browser: drop the quarantine flag.
	exec.Command("xattr", "-dr", "com.apple.quarantine", app).Run()
	return app, nil
}
