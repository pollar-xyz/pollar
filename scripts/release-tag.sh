#!/usr/bin/env bash
# Tags the current commit with the stable version in packages/core/package.json and
# pushes the tag. It publishes nothing: stable packages go out by hand with the
# `*:publish` scripts first, and no workflow runs on a tag without `-rc`.
#
# The tag says "this commit is what npm serves", so every released package has to be
# on npm at that version, published from this commit.
#
#   npm run release:tag
set -euo pipefail

VERSION="$(node -p 'require("./packages/core/package.json").version')"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$VERSION is not a stable version; use npm run release:rc" >&2; exit 1; }
TAG="v$VERSION"

[ -z "$(git status --porcelain)" ] || { echo "the working tree has uncommitted changes" >&2; exit 1; }

HEAD_SHA="$(git rev-parse HEAD)"
# The same list as PACKAGES in .github/workflows/release-rc.yml.
for pkg in core react react-native stellar-wallets-kit-adapter solana-wallet-standard-adapter migrate; do
  name="$(node -p "require('./packages/$pkg/package.json').name")"
  local_version="$(node -p "require('./packages/$pkg/package.json').version")"
  [ "$local_version" = "$VERSION" ] || { echo "$name is $local_version on this commit, not $VERSION" >&2; exit 1; }
  # npm records the commit a package was published from. One that differs from HEAD
  # means npm serves code this tag would not point at.
  published="$(npm view "$name@$VERSION" gitHead 2>/dev/null || true)"
  [ -n "$published" ] || { echo "$name@$VERSION is not on npm (or has no gitHead); publish it from this commit first" >&2; exit 1; }
  [ "$published" = "$HEAD_SHA" ] || { echo "$name@$VERSION was published from $published, and HEAD is $HEAD_SHA" >&2; exit 1; }
done

git fetch origin --quiet --tags
[ -n "$(git branch -r --contains HEAD)" ] || { echo "HEAD is not on any remote branch; push it first" >&2; exit 1; }
if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || git ls-remote --exit-code --tags origin "$TAG" >/dev/null; then
  echo "$TAG already exists" >&2
  exit 1
fi

git tag -a "$TAG" -m "$TAG"
git push origin "refs/tags/$TAG"
echo "pushed $TAG"
