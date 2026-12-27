"""
deploy.py - put MK-1 online on alwaysdata's free plan, or update it.

Easiest: double-click deploy-mk1.bat in the nemotron-chat folder.
Or, in a terminal in the nemotron-chat folder:

    .\\deploy-mk1.bat          build the website, upload, install (run it after every change)
    .\\deploy-mk1.bat logs     show the server's latest log lines
    .\\deploy-mk1.bat pack     only make the upload file (deploy/build/mk1-upload.tar.gz)
    .\\deploy-mk1.bat --account NAME    use a different alwaysdata account

What gets uploaded: the backend code, backend/.env (your NVIDIA key and admin
login) and the built website. Never your database: online accounts and chats
live on the server, and an update doesn't touch them.

The first time it makes an SSH key (~/.ssh/mk1_alwaysdata), so later updates
don't ask for your password.
"""

import argparse
import gzip
import json
import re
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # the nemotron-chat folder
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "web"
HERE = ROOT / "deploy"
OUT = HERE / "build"
ACCOUNT_FILE = HERE / "account.txt"
KEY = Path.home() / ".ssh" / "mk1_alwaysdata"

BACKEND_FILES = ["serve.py", "mk1.py", "llm.py", "media.py", "translate.py", "manage.py", "requirements.txt", ".env"]
ZIPPABLE = {".js", ".mjs", ".css", ".html", ".svg", ".json", ".txt", ".map", ".wasm", ".xml"}
SSH_OPTS = ["-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=20",
            "-o", "ServerAliveInterval=30"]
KEY_OPTS = ["-i", str(KEY), "-o", "IdentitiesOnly=yes"]


def say(text=""):
    print(text, flush=True)


def fail(text):
    say()
    say("STOPPED: " + text)
    sys.exit(1)


def need(tool, hint):
    if not shutil.which(tool):
        fail(f"'{tool}' is missing. {hint}")


def get_account(given):
    name = given or (ACCOUNT_FILE.read_text().strip() if ACCOUNT_FILE.exists() else "")
    if not name:
        say("What is your alwaysdata account name?")
        say("(It is the first part of your site's address: NAME.alwaysdata.net)")
        name = input("Account name: ")
    # A pasted address works too: https://name.alwaysdata.net/ -> name
    name = re.sub(r"^https?://", "", name.strip().lower()).split(".")[0].strip("/ ")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", name):
        fail(f"'{name}' doesn't look like an alwaysdata account name.")
    ACCOUNT_FILE.write_text(name + "\n")
    say(f"Account: {name}  (to use another one: deploy-mk1.bat --account NAME)")
    return name


# ---------------------------------------------------------------------------
# SSH
# ---------------------------------------------------------------------------

def key_works(host):
    test = ["ssh", *SSH_OPTS, *KEY_OPTS, "-o", "BatchMode=yes", host, "true"]
    return KEY.exists() and subprocess.run(test, capture_output=True).returncode == 0


def ensure_key(host):
    say()
    say("== Connecting to the server")
    if key_works(host):
        return
    if not KEY.exists():
        KEY.parent.mkdir(exist_ok=True)
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "mk1-deploy",
                        "-f", str(KEY)], check=True)
    pub = KEY.with_name(KEY.name + ".pub").read_text().strip()
    if not sys.stdin.isatty():
        fail("The SSH key isn't set up yet. Run deploy-mk1.bat yourself once (it asks for the SSH password).")
    say("First time only. In the alwaysdata admin (your browser):")
    say("  Remote access > SSH > the pencil next to your user,")
    say("  type a password, tick the box that allows password login, then Submit.")
    input("Press Enter here when that's done... ")
    say()
    say("Now type that SSH password below and press Enter.")
    say("(Nothing shows on screen while you type. That's normal.)")
    remember_key = (
        "mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && "
        f"(grep -qxF '{pub}' ~/.ssh/authorized_keys || echo '{pub}' >> ~/.ssh/authorized_keys) && "
        "chmod 600 ~/.ssh/authorized_keys"
    )
    subprocess.run(["ssh", *SSH_OPTS, "-o", "PreferredAuthentications=password,keyboard-interactive",
                    host, remember_key])
    if not key_works(host):
        fail(
            "Couldn't log in to the server.\n"
            "  - Check the account name and the SSH password.\n"
            "  - In the alwaysdata admin: Remote access > SSH > the pencil next to your user,\n"
            "    set a password and tick the box that allows logging in with a password."
        )
    say("Connected. Later updates won't ask for the password.")


# ---------------------------------------------------------------------------
# Build and pack
# ---------------------------------------------------------------------------

def build():
    say()
    say("== Building the website (npm run build)")
    result = subprocess.run("npm run build", cwd=FRONTEND, shell=True, capture_output=True,
                            text=True, encoding="utf-8", errors="replace")
    if result.returncode != 0:
        say(result.stdout[-3000:])
        say(result.stderr[-3000:])
        fail("The website didn't build. The errors are above.")


def tidy(info):
    """Same owner and permissions for everyone, whatever Windows says."""
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    info.mode = 0o755 if info.isdir() else 0o600 if info.name.endswith("/.env") else 0o644
    return info


def pack():
    say()
    say("== Packing the upload")
    dist = FRONTEND / "dist"
    if not (dist / "index.html").is_file():
        fail("The built website (web/dist) is missing.")
    if not (BACKEND / ".env").is_file():
        fail("backend/.env is missing (it holds your NVIDIA key and admin login).")

    shutil.rmtree(OUT, ignore_errors=True)
    stage = OUT / "mk1"
    stage.mkdir(parents=True)
    for name in BACKEND_FILES:
        data = (BACKEND / name).read_bytes()
        if not name.endswith(".py"):
            data = data.replace(b"\r\n", b"\n")  # Linux line endings
        (stage / name).write_bytes(data)
    (stage / "setup.sh").write_bytes((HERE / "setup.sh").read_bytes().replace(b"\r\n", b"\n"))
    # setup.sh renames this to VERSION once the install worked; that restarts the site.
    version = time.strftime("%Y-%m-%d %H:%M:%S")
    (stage / "VERSION.new").write_text(version + "\n")
    shutil.copytree(dist, stage / "site")

    # Pre-compressed copies: pages load faster, and the small server does less work.
    files = [f for f in (stage / "site").rglob("*") if f.is_file()]
    for file in files:
        if file.suffix in ZIPPABLE and file.stat().st_size >= 1024:
            packed = gzip.compress(file.read_bytes(), compresslevel=9, mtime=0)
            file.with_name(file.name + ".gz").write_bytes(packed)

    tarball = OUT / "mk1-upload.tar.gz"
    with tarfile.open(tarball, "w:gz") as tar:
        tar.add(stage, arcname="mk1", filter=tidy)
    shutil.rmtree(stage)
    say(f"{tarball.stat().st_size / 1e6:.1f} MB, version {version}")
    return tarball, version


# ---------------------------------------------------------------------------
# Upload, install, check
# ---------------------------------------------------------------------------

def upload_and_install(host, tarball):
    say()
    say("== Uploading")
    sent = subprocess.run(["scp", "-q", *SSH_OPTS, *KEY_OPTS, tarball.name,
                           f"{host}:mk1-upload.tar.gz"], cwd=tarball.parent)
    if sent.returncode != 0:
        fail("The upload didn't work (the message above says why).")
    say()
    say("== Installing on the server")
    install = "tar -xzf ~/mk1-upload.tar.gz -C ~ && rm -f ~/mk1-upload.tar.gz && bash ~/mk1/setup.sh"
    if subprocess.run(["ssh", *SSH_OPTS, *KEY_OPTS, host, install]).returncode != 0:
        fail("Installing didn't work (the messages above say why).")


def live_version(account):
    """The version the site runs now; None if it doesn't answer as MK-1."""
    url = f"https://{account}.alwaysdata.net/api/health"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "MK-1 deploy check"})
        with urllib.request.urlopen(req, timeout=30) as res:
            health = json.loads(res.read().decode())
    except Exception:
        return None
    if health.get("status") != "ok":
        return None
    return health.get("version") or "older version"


def wait_for(account, version, seconds=90):
    """Wait until the site runs this version. Returns what it runs at the end."""
    end = time.time() + seconds
    running = live_version(account)
    while running != version and time.time() < end:
        time.sleep(5)
        running = live_version(account)
    return running


def site_settings(account):
    home = f"/home/{account}"
    say()
    say("MK-1 is uploaded. One more step, only the first time, in the alwaysdata admin:")
    say(f"  Web > Sites > the pencil next to {account}.alwaysdata.net, then set:")
    say("    Type:               User program")
    say(f"    Command:            {home}/mk1/venv/bin/python {home}/mk1/serve.py --host $IP --port $PORT")
    say(f"    Working directory:  {home}/mk1")
    say("    Idle time:          0   (in the advanced settings: keeps MK-1 running 24/7)")
    say("  If you see \"Force HTTPS\" (SSL settings), turn it on. Then click Submit.")
    say()
    say(f"Then open https://{account}.alwaysdata.net (the first visit can take ~10 seconds).")
    say("If it shows an error, run:  deploy-mk1.bat logs")


def main():
    parser = argparse.ArgumentParser(description="Put MK-1 online on alwaysdata, or update it.")
    parser.add_argument("command", nargs="?", default="deploy", choices=["deploy", "logs", "pack"])
    parser.add_argument("--account", help="your alwaysdata account name (remembered)")
    args = parser.parse_args()

    if args.command == "pack":
        need("npm", "Install Node.js from https://nodejs.org")
        build()
        tarball, _ = pack()
        say(f"Made {tarball}")
        say("It contains your NVIDIA key and admin password: don't share it.")
        return

    for tool in ("ssh", "scp", "ssh-keygen"):
        need(tool, "Turn on Windows' OpenSSH Client: Settings > System > Optional features.")
    account = get_account(args.account)
    host = f"{account}@ssh-{account}.alwaysdata.net"
    ensure_key(host)

    if args.command == "logs":
        say()
        # Logs are kept per day: ~/admin/logs/sites/2026/sites-2026-12-09.log
        newest = "ls -t ~/admin/logs/sites/*/*.log 2>/dev/null | head -n 1"
        subprocess.run(["ssh", *SSH_OPTS, *KEY_OPTS, host, f"{newest} | xargs -r tail -n 80"])
        return

    need("npm", "Install Node.js from https://nodejs.org")
    build()
    tarball, version = pack()
    try:
        upload_and_install(host, tarball)
    finally:
        shutil.rmtree(OUT, ignore_errors=True)  # it holds a copy of your .env

    say()
    say("== Waiting for the site to switch to the new version")
    running = wait_for(account, version)
    if running == version:
        say(f"MK-1 {version} is online: https://{account}.alwaysdata.net")
    elif running:
        say(f"The site still runs an older MK-1 ({running}). Restart it once:")
        say(f"  alwaysdata admin > Web > Sites > the restart button next to {account}.alwaysdata.net")
    else:
        site_settings(account)


if __name__ == "__main__":
    main()
