#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Puts one pinned tool into artifacts/tools and checks its SHA-256 first.
# Usage: scripts/install-tool.sh actionlint|geckodriver|dejavu-sans
# Prints the path of the program or the font on the last line.
set -euo pipefail
cd "$(dirname "$0")/.."

file="${1:-}"
case "$file" in
  actionlint)
    version=1.7.12
    sha=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
    url="https://github.com/rhysd/actionlint/releases/download/v${version}/actionlint_${version}_linux_amd64.tar.gz"
    ;;
  geckodriver)
    version=0.37.1
    sha=e815130ea95983e162ae91843b48d3a3ce991735635fce83a647afde21e09f7e
    url="https://github.com/mozilla/geckodriver/releases/download/v${version}/geckodriver-v${version}-linux64.tar.gz"
    ;;
  dejavu-sans)
    version=2.37
    sha=7576310b219e04159d35ff61dd4a4ec4cdba4f35c00e002a136f00e96a908b0a
    url="https://github.com/dejavu-fonts/dejavu-fonts/releases/download/version_2_37/dejavu-fonts-ttf-${version}.zip"
    # The archive also brings the bold font. The page uses both.
    file=DejaVuSans.ttf
    ;;
  *)
    echo "usage: $0 actionlint|geckodriver|dejavu-sans" >&2
    exit 2
    ;;
esac

if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
  echo "The pinned $1 is for Linux x86_64 only." >&2
  exit 1
fi

target="artifacts/tools/$1-$version"
if [ ! -f "$target/$file" ]; then
  mkdir -p "$target"
  curl -sSfL --retry 3 --max-time 120 -o "$target/download" "$url"
  if ! echo "$sha  $target/download" | sha256sum --check --quiet >&2; then
    rm -f "$target/download"
    echo "SHA-256 of $1 $version is wrong. The file was not unpacked." >&2
    exit 1
  fi
  case "$url" in
    *.zip) unzip -q -j "$target/download" '*/DejaVuSans.ttf' '*/DejaVuSans-Bold.ttf' -d "$target" ;;
    *) tar -xzf "$target/download" -C "$target" "$file" ;;
  esac
  rm -f "$target/download"
fi
echo "$PWD/$target/$file"
