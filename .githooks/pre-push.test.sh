#!/bin/sh
# Pushes good and bad commits from a throwaway repository, with an invented private list.
hooks=$(cd "$(dirname "$0")" && pwd)
base=$(mktemp -d "${TMPDIR:-/tmp}/push.XXXXXX") || exit 1
trap 'rm -rf "$base"' EXIT
export HOME="$base/home" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
terms="$HOME/.config/meshno/private-terms.txt"
mkdir -p "${terms%/*}" "$base/work" && cd "$base/work" || exit 1
git init -q -b main && git init -q --bare ../remote.git && git remote add origin ../remote.git
git config user.name 'Norway MeshCore' && git config user.email noreply@meshno.github.io
git config core.hooksPath "$hooks"
failures=0

try() { # expected words or "pushed", what is tried
  out=$(git push -q origin HEAD:main 2>&1) && got=pushed || got=$out
  case $got in *quibblefax*) got='a private term was printed' ;; esac
  case $got in *"$1"*) echo "ok: $2" ;; *) echo "FAILED: $2"; failures=1 ;; esac
  git reset -q --hard origin/main 2>/dev/null
}
commit() { git add -A && git commit -q --allow-empty "$@"; }

commit -m first; try 'missing or empty' 'no list'
echo '# only a comment' > "$terms"; try 'missing or empty' 'an empty list'
printf '# invented\n\nquibblefax\nÅsgårdstein\n' > "$terms"; try pushed 'a good commit'
commit -m x --author='A <a@example.org>'; try 'not the project identity' 'another author'
env GIT_COMMITTER_EMAIL=a@example.org git commit -q --allow-empty -m x; try 'not the project identity' 'another committer'
for line in 'Co-Authored-By: A' 'Claude-Session: 1' 'Generated with a tool'; do
  commit -m x -m "$line"; try 'co-author or tool line' "$line"
done
commit -m 'About Quibblefax'; try 'private term' 'a term in the message'
echo QUIBBLEFAX > a; commit -m x; try 'private term' 'a term in a file'
echo x > quibblefax; commit -m x; try 'private term' 'a term in a file name'
echo x > Åsgårdstein; commit -m x; try 'private term' 'a term with å in a file name'
echo quibblefax > a; commit -m x; git rm -q a; commit -m y; try 'private term' 'a term removed again later'
echo plain > a; commit -m 'Add a file'; try pushed 'a good commit after all that'
exit $failures
