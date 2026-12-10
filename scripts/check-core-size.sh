#!/bin/sh
# perch-core's size budget (docs/TESTING.md): the release workflow fails a build whose binary is over it. The chat's
# diagrams and math (merman, LaTeX-Rust, usvg, Inter; docs/ARCHITECTURE.md) took the core from about 30 MB to
# 47.7 MiB (aarch64-apple-darwin, 2026-12-01). The browser agent's phases (about 28,000 lines of core) took it to
# 54.4 MiB there and 61.6 MiB on x86_64-unknown-linux-musl (2026-12-10, release 0.0.6), over the old 56 MiB.
# ponytail: one budget for every target, measured on one, so it leaves 8 MiB for the Linux musl and Intel builds;
# budgets per target, taken from a release run, would be tighter.
#
#   scripts/check-core-size.sh target/release/perch-core
set -eu
budget_mib=66
if [ $# -ne 1 ] || [ ! -f "$1" ]; then
  echo "usage: $0 <perch-core binary>" >&2
  exit 2
fi
bytes=$(wc -c <"$1" | tr -d ' ')
if [ "$bytes" -gt $((budget_mib * 1048576)) ]; then
  echo "$1 is $bytes bytes, over perch-core's $budget_mib MiB budget" >&2
  exit 1
fi
echo "$1 is $bytes bytes, within perch-core's $budget_mib MiB budget"
