#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Installs one pinned tool into artifacts/tools and checks its SHA-256 first.
# Usage: scripts/install-tool.sh actionlint|geckodriver
# Prints the path of the program on the last line.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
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
  *)
    echo "usage: $0 actionlint|geckodriver" >&2
    exit 2
    ;;
esac

if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
  echo "The pinned $1 is for Linux x86_64 only." >&2
  exit 1
fi

target="artifacts/tools/$1-$version"
if [ ! -x "$target/$1" ]; then
  mkdir -p "$target"
  curl -sSfL --retry 3 --max-time 120 -o "$target/download.tar.gz" "$url"
  if ! echo "$sha  $target/download.tar.gz" | sha256sum --check --quiet >&2; then
    rm -f "$target/download.tar.gz"
    echo "SHA-256 of $1 $version is wrong. The file was not unpacked." >&2
    exit 1
  fi
  tar -xzf "$target/download.tar.gz" -C "$target" "$1"
  rm -f "$target/download.tar.gz"
fi
echo "$PWD/$target/$1"
