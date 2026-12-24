#!/bin/sh
# Publishes the built site, and nothing of its source, once the difference is seen and confirmed.
#   sh tools/publish.sh preview    https://meshno.github.io/v3/, kept from search engines
#   sh tools/publish.sh live       https://meshno.github.io/
# To undo one, revert its commit in the repository it went to.
set -e
cd "$(dirname "$0")/.."

case $1 in
  preview) repo=v3 ;;
  live) repo=meshno.github.io ;;
  *) echo 'usage: sh tools/publish.sh preview|live' >&2; exit 1 ;;
esac
refuse() { echo "refused: $1" >&2; exit 1; }

terms="$HOME/.config/meshno/private-terms.txt"
list=$(grep -v -e '^#' -e '^ *$' "$terms") || refuse 'the private terms list is missing or empty'
[ -z "$(git status --porcelain)" ] || refuse 'there are changes that are not committed'

npm run check
[ "$1" = preview ] || sed -i.bak '/name="robots"/d' dist/index.html
rm -f dist/index.html.bak
[ -z "$(find dist -name '*.map')" ] || refuse 'a source map is in the build'
! grep -rqE '/(Users|home)/[a-z]' dist || refuse 'a home path is in the build'
! grep -rqiF -e "$list" dist || refuse 'a private term is in the build'

source=$(git rev-parse --short HEAD)
version=$(node -p 'require("./package.json").version')
site=$(mktemp -d)
trap 'rm -rf "$site"' EXIT
git clone -q "git@github.com:meshno/$repo.git" "$site"
# The earlier versions are in repositories of their own, v1 and v2, which have to be there first.
for old in v1 v2; do
  [ "$1" = preview ] || git ls-remote --exit-code "git@github.com:meshno/$old.git" main > /dev/null ||
    refuse "meshno/$old is missing"
done
find "$site" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R dist/. "$site"
touch "$site/.nojekyll"

cd "$site"
git add -A
git -c core.pager=cat diff --cached --stat
printf 'Publish MeshNO %s to meshno/%s? Type yes: ' "$version" "$repo"
read -r answer
[ "$answer" = yes ] || refuse 'not confirmed'
TZ=UTC git -c user.name='Norway MeshCore' -c user.email=noreply@meshno.github.io \
  commit -qm "MeshNO $version (source $source)"
git push -q origin HEAD:main
echo "published to meshno/$repo"
