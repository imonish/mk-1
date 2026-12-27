#!/bin/bash
# setup.sh - runs on the alwaysdata server after each upload (deploy.py starts it).
# Makes the Python environment the first time, installs the packages, checks
# that MK-1 starts, then tells the running MK-1 to switch to the new version.
set -e
cd "$HOME/mk1"
chmod 600 .env  # only your account can read the API key and admin password

if [ ! -x venv/bin/python ]; then
  echo "Making the Python environment (first time only)..."
  PY="python"
  for v in 3.12 3.13 3.11; do
    if PYTHON_VERSION=$v python -c "" >/dev/null 2>&1; then
      PY="env PYTHON_VERSION=$v python"
      break
    fi
  done
  $PY -m venv venv
fi
echo "Python: $(venv/bin/python --version 2>&1)"

echo "Installing packages (the first time takes a few minutes)..."
venv/bin/python -m pip install --quiet --disable-pip-version-check --no-cache-dir -r requirements.txt

echo "Checking that MK-1 starts..."
venv/bin/python -c "import serve" >/dev/null

# The site runs on another alwaysdata machine, so it can't be restarted from
# here. A new VERSION file tells it to restart itself (it checks every 5 s).
mv -f VERSION.new VERSION
echo "MK-1 $(cat VERSION) is installed in ~/mk1. The site switches to it in a few seconds."
