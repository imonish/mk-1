"""
manage.py - look after MK-1 accounts from the terminal.

Run it inside the backend folder, for example:

    .\\venv\\Scripts\\python.exe manage.py users

Commands:
    users                       list every account
    adduser NAME [PASSWORD]     make an account for someone
    password NAME [PASSWORD]    give someone a new password (e.g. they forgot theirs)

Leave out PASSWORD and an easy-to-type one is made for you and printed.
The admin's own password lives in backend/.env (ADMIN_PASSWORD): change it
there and restart the backend.
"""

import os
import sys
import time

import mk1


def users():
    with mk1.db() as con:
        rows = con.execute("SELECT * FROM users ORDER BY role = 'admin' DESC, created_at DESC").fetchall()
    for r in rows:
        state = "on" if r["active"] else "OFF"
        how = {
            "owner": "owner", "added": "added by admin", "signup": "signed up", "invite": f"invite {r['invite_code']}",
        }.get(r["joined_via"], "")
        made = time.strftime("%d %b %Y", time.localtime(r["created_at"] / 1000)) if r["created_at"] else ""
        print(f"{r['username']:<22}{state:<5}{mk1.used_today(r):>3}/{mk1.DAILY_LIMIT} today   joined {made} ({how})")


def check_password_rule(password):
    if len(password) < 6:
        sys.exit("Password must be at least 6 characters.")


def adduser(name, password=None):
    password = (password or mk1.make_password()).strip()
    with mk1.db() as con:
        try:
            mk1.add_user(con, name, password, "added")
        except ValueError as exc:
            sys.exit(str(exc))
    print(f"Account made.\n  username: {name}\n  password: {password}")


def password(name, new=None):
    if name.lower() == (os.getenv("ADMIN_USERNAME") or "").strip().lower():
        sys.exit(
            f"{name}'s password comes from backend/.env (ADMIN_PASSWORD). "
            "Change it there, then restart the backend."
        )
    new = (new or mk1.make_password()).strip()
    check_password_rule(new)
    with mk1.db() as con:
        row = con.execute("SELECT id, username FROM users WHERE username = ?", (name,)).fetchone()
        if row is None:
            sys.exit(f"There's no account called '{name}'. To see everyone: manage.py users")
        mk1.set_password(con, row["id"], new)
    print(f"New password for {row['username']}: {new}\n(They have been logged out everywhere.)")


# name -> (function, fewest arguments, most arguments)
COMMANDS = {
    "users": (users, 0, 0),
    "adduser": (adduser, 1, 2),
    "password": (password, 1, 2),
}

if __name__ == "__main__":
    command, args = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if command not in COMMANDS or not COMMANDS[command][1] <= len(args) <= COMMANDS[command][2]:
        print(__doc__)
        sys.exit(1)
    mk1.init_db()
    COMMANDS[command][0](*args)
