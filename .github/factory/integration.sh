#!/usr/bin/env bash
# Called in a disposable directory with an isolated home and no credentials.
set -euo pipefail
factory=$(dirname "$0")
export PATH="$PWD/bin:$PATH"
mkdir -p bin tree/.factory
printf '#!/bin/sh\nexit 0\n' > bin/gh
cat > bin/claude <<'STUB'
#!/bin/sh
echo "$REPLY"
STUB
chmod +x bin/gh bin/claude
git init -q -b main tree
cd tree
printf '.factory/\n.verify/\n' > .gitignore
git add .
git commit -qm base
echo feature > .factory/playbook.txt
echo standard > .factory/size.txt
echo 'original change' > feature.txt
export REPLY='{"structured_output":{"outcome":"pass","document":"done","title":"feat: test"}}'
local_run() {
  node "$factory/local.mjs" --run "$PWD/.." "$@"
}
case "$1" in
  resume)
    echo 'Fix the label' > .factory/rework.md
    cat > .factory/state.json <<'STATE'
{"stations":[{"key":"build","title":"Build","status":"doing"}],"reworks":[{"round":1,"from":"Review","to":"Build","problems":[{"title":"Label","detail":"Fix the label"}]}],"notes":[{"from":"Review","title":"Contrast","detail":"Check it"}],"totals":{"agents":2,"ms":100,"usd":1}}
STATE
    local_run --fake --from build > ../log
    grep -q 'Build, round 2' ../log
    grep -q 'Fix the label' ../out/rework.md
    grep -q 'Contrast' ../out/notes.md
    grep -q '"agents": 2' ../out/state.json
    ;;
  owner)
    if local_run --rework "Fix the label" > ../log 2>&1; then exit 1; fi
    grep -q 'changed nothing' ../out/status.md
    grep -q 'owner-review.md' ../out/status.md
    ;;
  secret)
    export GH_TOKEN=synthetic-test-secret
    export REPLY='{"structured_output":{"outcome":"blocked","document":"","problems":[{"title":"Stop","detail":"synthetic-test-secret"}]}}'
    if local_run --only build > ../log 2>&1; then exit 1; fi
    test -f .factory/secret-found
    test ! -e ../out/state.json
    if grep -q "$GH_TOKEN" ../log .factory/status.md .factory/state.json; then exit 1; fi
    mkdir -p ../artifact/shots
    echo "$GH_TOKEN" > ../artifact/shots/test.png
    if node "$factory/secrets.mjs" ../artifact > ../scan 2>&1; then exit 1; fi
    grep -q 'Unsafe artifact' ../scan
    ;;
  collect)
    mkdir -p .verify/report.md
    if local_run --fake --from build > ../log 2>&1; then exit 1; fi
    grep -q 'Collection failed' ../log
    if grep -q 'The line shipped' ../log; then exit 1; fi
    test ! -e ../out
    ;;
  publish)
    git init --bare -q ../remote
    git remote add origin "$PWD/../remote"
    mkdir -p ../out/shots
    git add feature.txt
    git diff --cached > ../out/change.patch
    git restore --staged --worktree feature.txt
    echo 'feat: test' > ../out/pr-title.txt
    echo 'test' > ../out/spec.md
    touch ../out/proof.{webm,gif} ../out/shots/one.png
    export GH_REPO=test/test ISSUE=1 RUN_ID=1 BASE_BRANCH=main GITHUB_OUTPUT="$PWD/../outputs" EXPECTED_HEAD=absent
    # Another issue creates the media branch between our read and the first push.
    export REAL_GIT
    REAL_GIT=$(command -v git)
    cat > ../bin/git <<'WRAPPER'
#!/usr/bin/env bash
set -eu
if [[ "$1" == push && ! -e ../raced ]]; then
  touch ../raced
  "$REAL_GIT" push -q origin main:refs/heads/factory-media
fi
exec "$REAL_GIT" "$@"
WRAPPER
    chmod +x ../bin/git
    bash "$factory/publish.sh" ../out
    git --git-dir=../remote cat-file -e factory-media:.gitignore
    git --git-dir=../remote cat-file -e factory-media:issue-1/run-1/proof.webm
    git --git-dir=../remote cat-file -e factory/issue-1:feature.txt
    old=$(git rev-parse HEAD)
    git checkout -q main
    export EXPECTED_HEAD="$old" RUN_ID=2
    git --git-dir=../remote update-ref refs/heads/factory/issue-1 "$(git rev-parse main)"
    if bash "$factory/publish.sh" ../out; then exit 1; fi
    test "$(git --git-dir=../remote rev-parse factory/issue-1)" = "$(git rev-parse main)"
    if git --git-dir=../remote cat-file -e factory-media:issue-1/run-2; then exit 1; fi
    ;;
esac
