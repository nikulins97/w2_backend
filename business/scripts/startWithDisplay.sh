#!/bin/sh
set -eu

headless="${PLAYWRIGHT_HEADLESS:-1}"

case "$headless" in
  0|false|FALSE|no|NO)
    if ! command -v xvfb-run >/dev/null 2>&1; then
      echo "xvfb-run is required when PLAYWRIGHT_HEADLESS=0" >&2
      exit 1
    fi

    screen="${XVFB_SCREEN:-1365x768x24}"
    exec xvfb-run -a --server-args="-screen 0 ${screen}" node index.js
    ;;
  *)
    exec node index.js
    ;;
esac
