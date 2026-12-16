// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Tommy Setup: a tiny online installer (a few MB) that downloads the latest
// Tommy Browser build for this machine from GitHub Releases, verifies it,
// installs it per-user (no admin rights needed) and launches it.
package main

import (
	"archive/tar"
	"archive/zip"
	"bufio"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// Set at build time: go build -ldflags "-X main.repo=user/tommy-browser"
var repo = "Taymaz1391/tommy-browser"

const appName = "Tommy Browser"

// apiBase can be overridden for testing or for a mirror.
func apiBase() string {
	if v := os.Getenv("TOMMY_API_BASE"); v != "" {
		return v
	}
	return "https://api.github.com"
}

type release struct {
	TagName string `json:"tag_name"`
	Assets  []struct {
		Name string `json:"name"`
		URL  string `json:"browser_download_url"`
		Size int64  `json:"size"`
	} `json:"assets"`
}

func assetName() (string, error) {
	arch := map[string]string{"amd64": "x86_64", "arm64": "aarch64"}[runtime.GOARCH]
	if arch == "" {
		return "", fmt.Errorf("unsupported CPU: %s", runtime.GOARCH)
	}
	switch runtime.GOOS {
	case "windows":
		if arch == "aarch64" {
			arch = "arm64"
		}
		return "tommy-windows-" + arch + ".zip", nil
	case "linux":
		return "tommy-linux-" + arch + ".tar.gz", nil
	case "darwin":
		return "tommy-macos-" + arch + ".tar.gz", nil
	}
	return "", fmt.Errorf("unsupported OS: %s", runtime.GOOS)
}

func installDir() string {
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "windows":
		if d := os.Getenv("LOCALAPPDATA"); d != "" {
			return filepath.Join(d, "Tommy")
		}
		return filepath.Join(home, "AppData", "Local", "Tommy")
	case "darwin":
		return filepath.Join(home, "Applications")
	default:
		return filepath.Join(home, ".local", "share", "tommy")
	}
}

var client = &http.Client{Timeout: 0}

func getJSON(url string, v any) error {
	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "tommy-setup")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("GitHub answered %s", resp.Status)
	}
	return json.NewDecoder(resp.Body).Decode(v)
}

type progress struct {
	total, done int64
	start       time.Time
	last        time.Time
}

func (p *progress) Write(b []byte) (int, error) {
	p.done += int64(len(b))
	if time.Since(p.last) > 150*time.Millisecond || p.done == p.total {
		p.last = time.Now()
		pct := 0.0
		if p.total > 0 {
			pct = float64(p.done) / float64(p.total) * 100
		}
		speed := float64(p.done) / 1048576 / time.Since(p.start).Seconds()
		bar := strings.Repeat("█", int(pct/4)) + strings.Repeat("░", 25-int(pct/4))
		fmt.Printf("\r  %s %5.1f%%  %6.1f MB  %5.1f MB/s ", bar, pct, float64(p.done)/1048576, speed)
	}
	return len(b), nil
}

// download with resume support so weak / flaky connections still finish.
func download(url, dst string, size int64) (string, error) {
	h := sha256.New()
	var have int64
	if st, err := os.Stat(dst); err == nil && st.Size() < size {
		have = st.Size()
		f, _ := os.Open(dst)
		io.Copy(h, f)
		f.Close()
	} else {
		os.Remove(dst)
	}
	for attempt := 0; attempt < 8; attempt++ {
		req, _ := http.NewRequest("GET", url, nil)
		req.Header.Set("User-Agent", "tommy-setup")
		if have > 0 {
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-", have))
		}
		resp, err := client.Do(req)
		if err != nil {
			time.Sleep(time.Duration(attempt+1) * 2 * time.Second)
			continue
		}
		if have > 0 && resp.StatusCode == 200 { // server ignored Range
			have = 0
			h.Reset()
		}
		flag := os.O_CREATE | os.O_WRONLY
		if have > 0 {
			flag |= os.O_APPEND
		} else {
			flag |= os.O_TRUNC
		}
		f, err := os.OpenFile(dst, flag, 0o644)
		if err != nil {
			resp.Body.Close()
			return "", err
		}
		p := &progress{total: size, done: have, start: time.Now()}
		n, err := io.Copy(io.MultiWriter(f, h, p), resp.Body)
		resp.Body.Close()
		f.Close()
		have += n
		if err == nil && (size <= 0 || have >= size) {
			fmt.Println()
			return hex.EncodeToString(h.Sum(nil)), nil
		}
		fmt.Println("\n  connection dropped, resuming...")
		time.Sleep(time.Duration(attempt+1) * 2 * time.Second)
	}
	return "", errors.New("download failed after several retries")
}

func safeJoin(root, name string) (string, error) {
	p := filepath.Join(root, name)
	if !strings.HasPrefix(p, filepath.Clean(root)+string(os.PathSeparator)) && p != filepath.Clean(root) {
		return "", fmt.Errorf("bad path in archive: %s", name)
	}
	return p, nil
}

func unzip(src, dst string) error {
	r, err := zip.OpenReader(src)
	if err != nil {
		return err
	}
	defer r.Close()
	for _, f := range r.File {
		p, err := safeJoin(dst, f.Name)
		if err != nil {
			return err
		}
		if f.FileInfo().IsDir() {
			os.MkdirAll(p, 0o755)
			continue
		}
		os.MkdirAll(filepath.Dir(p), 0o755)
		in, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, f.Mode()|0o600)
		if err != nil {
			in.Close()
			return err
		}
		_, err = io.Copy(out, in)
		in.Close()
		out.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func untgz(src, dst string) error {
	f, err := os.Open(src)
	if err != nil {
		return err
	}
	defer f.Close()
	gz, err := gzip.NewReader(bufio.NewReaderSize(f, 1<<20))
	if err != nil {
		return err
	}
	tr := tar.NewReader(gz)
	for {
		h, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		p, err := safeJoin(dst, h.Name)
		if err != nil {
			return err
		}
		switch h.Typeflag {
		case tar.TypeDir:
			os.MkdirAll(p, 0o755)
		case tar.TypeSymlink:
			os.MkdirAll(filepath.Dir(p), 0o755)
			os.Remove(p)
			if err := os.Symlink(h.Linkname, p); err != nil {
				return err
			}
		case tar.TypeReg:
			os.MkdirAll(filepath.Dir(p), 0o755)
			out, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, os.FileMode(h.Mode)|0o600)
			if err != nil {
				return err
			}
			_, err = io.Copy(out, tr)
			out.Close()
			if err != nil {
				return err
			}
		}
	}
}

func main() {
	fmt.Printf("\n  ▀█▀  %s setup\n\n", appName)
	if err := run(); err != nil {
		fmt.Printf("\n  ✖ %v\n", err)
		if runtime.GOOS == "windows" {
			fmt.Print("\n  Press Enter to close...")
			bufio.NewReader(os.Stdin).ReadString('\n')
		}
		os.Exit(1)
	}
}

func run() error {
	name, err := assetName()
	if err != nil {
		return err
	}
	fmt.Println("  • Looking for the latest version...")
	var rel release
	if err := getJSON(apiBase()+"/repos/"+repo+"/releases/latest", &rel); err != nil {
		return fmt.Errorf("could not reach the update server: %w", err)
	}
	var url, sumURL string
	var size int64
	for _, a := range rel.Assets {
		if a.Name == name {
			url, size = a.URL, a.Size
		}
		if a.Name == name+".sha256" {
			sumURL = a.URL
		}
	}
	if url == "" {
		return fmt.Errorf("no build of %s for this system in release %s", name, rel.TagName)
	}
	fmt.Printf("  • Downloading %s %s (%.0f MB)\n", appName, rel.TagName, float64(size)/1048576)

	tmp := filepath.Join(os.TempDir(), name)
	got, err := download(url, tmp, size)
	if err != nil {
		return err
	}
	if sumURL != "" {
		resp, err := client.Get(sumURL)
		if err == nil {
			b, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			want := strings.Fields(string(b))
			if len(want) > 0 && !strings.EqualFold(want[0], got) {
				os.Remove(tmp)
				return errors.New("downloaded file is corrupted (checksum mismatch), please run setup again")
			}
			fmt.Println("  • Verified ✔")
		}
	}

	dir := installDir()
	fmt.Println("  • Installing to", dir)
	if runtime.GOOS != "darwin" {
		os.RemoveAll(dir)
	} else {
		os.RemoveAll(filepath.Join(dir, appName+".app"))
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if strings.HasSuffix(name, ".zip") {
		err = unzip(tmp, dir)
	} else {
		err = untgz(tmp, dir)
	}
	if err != nil {
		return fmt.Errorf("could not unpack: %w", err)
	}
	os.Remove(tmp)

	exe, err := integrate(dir)
	if err != nil {
		fmt.Println("  ! shortcut:", err)
	}
	fmt.Println("\n  ✔ Done! Starting", appName, "...")
	if exe != "" {
		cmd := exec.Command(exe)
		if runtime.GOOS == "darwin" {
			cmd = exec.Command("open", exe)
		}
		cmd.Start()
	}
	time.Sleep(1500 * time.Millisecond)
	return nil
}
