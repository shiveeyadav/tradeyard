#!/bin/bash
# Starts the fake services and a fresh server on :3920, then runs a test: bash tools/run.sh [tools/api-test.js | tools/ui-test.py]
cd "$(dirname "$0")/.."; pkill -f "tools/mocks.js 4701" 2>/dev/null; pkill -f "PORT=3920" 2>/dev/null; fuser -k 3920/tcp 2>/dev/null; sleep .5
[ -f /tmp/tydocs/good.pdf ] || NODE_PATH=/home/claude/signsmith/node_modules node tools/make-docs.js >/dev/null
node tools/mocks.js 4701 >/tmp/ty-mocks.log 2>&1 &
rm -rf /tmp/tydata; DATA_DIR=/tmp/tydata PORT=3920 TEST_MODE=1 CH_API_KEY=k CH_API=http://localhost:4701/ch MINIMAX_API_KEY=k MINIMAX_BASE_URL=http://localhost:4701 STRIPE_SECRET_KEY=sk STRIPE_API=http://localhost:4701/v1/ RESEND_API_KEY=r RESEND_API=http://localhost:4701/emails ADMIN_EMAILS=admin@t.uk node server.js >/tmp/ty-server.log 2>&1 &
sleep 1.2; T=${1:-tools/api-test.js}; if [[ $T == *.py ]]; then python3 $T; else node $T; fi; S=$?; tail -5 /tmp/ty-server.log | grep -i error; exit $S
