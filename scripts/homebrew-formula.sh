#!/usr/bin/env bash
# Writes the Homebrew formula of one release from its archives.
#
#   homebrew-formula.sh <tag> <directory with the archives> <output>
#
# The checksums are measured here and never typed in.
set -euo pipefail

[[ $# -eq 3 ]] || { echo 'usage: homebrew-formula.sh <tag> <directory> <output>' >&2; exit 2; }
tag=$1; archives=$2; output=$3
[[ "$tag" =~ ^ruscore-v([0-9]+\.[0-9]+\.[0-9]+)$ ]] || { echo "unexpected tag: $tag" >&2; exit 1; }
version=${BASH_REMATCH[1]}

sha() {
  local archive="$archives/ruscore-$tag-$1.tar.gz"
  [[ -s "$archive" ]] || { echo "missing archive: $archive" >&2; return 1; }
  shasum -a 256 "$archive" | cut -d' ' -f1
}
arm=$(sha aarch64-apple-darwin)
intel=$(sha x86_64-apple-darwin)
base="https://github.com/metaneutrons/ruscore/releases/download/$tag/ruscore-$tag"

cat > "$output" <<RUBY
class Ruscore < Formula
  desc "Scrape MuseScore sheet music and convert to high-quality vector PDF"
  homepage "https://github.com/metaneutrons/ruscore"
  version "$version"
  license "AGPL-3.0-only"

  depends_on :macos

  on_arm do
    url "$base-aarch64-apple-darwin.tar.gz"
    sha256 "$arm"
  end

  on_intel do
    url "$base-x86_64-apple-darwin.tar.gz"
    sha256 "$intel"
  end

  def install
    bin.install "ruscore"
    bin.install "ruscore-server"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/ruscore --version")
  end
end
RUBY
