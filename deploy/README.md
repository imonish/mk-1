# Put MK-1 online (free, 24/7)

MK-1 runs on **alwaysdata's free plan**: €0 a month, 1 GB of space and 256 MB of memory. Your PC can be off. Friends open `https://NAME.alwaysdata.net`, where `NAME` is your alwaysdata account name.

Setup takes about 15 minutes, once. After that, an update is one double-click.

## 1. Make the free account

1. Go to [alwaysdata.com](https://www.alwaysdata.com/en/pricing/) and choose the **Free** plan (Public Cloud, 0 €).
2. Pick the **account name** carefully: it becomes your address, `NAME.alwaysdata.net`.
3. A payment card is not needed. Without one, alwaysdata puts the account in "restricted mode": web requests can be a little slower and sending email is limited. MK-1 doesn't send email.

## 2. Allow SSH login with a password

The upload uses SSH, a secure connection to your server.

In the alwaysdata admin: **Remote access > SSH**. Click the pencil next to your user, set a password, tick the box that allows logging in with a password, then click **Submit**.

## 3. Upload MK-1

Double-click **`deploy-mk1.bat`** in the `nemotron-chat` folder, or run `.\deploy-mk1.bat` in the VS Code terminal.

- It asks for your account name once.
- It asks for the SSH password from step 2 once. Nothing shows on screen while you type; that's normal.
- It then builds the website, uploads it and installs it. The first install takes a few minutes.

## 4. Point the site at MK-1 (first time only)

In the admin: **Web > Sites**, then click the pencil next to `NAME.alwaysdata.net`. The script prints these lines with your name filled in:

| Setting | Value |
| --- | --- |
| Type | User program |
| Command | `/home/NAME/mk1/venv/bin/python /home/NAME/mk1/serve.py --host $IP --port $PORT` |
| Working directory | `/home/NAME/mk1` |
| Idle time (advanced settings) | `0`, which keeps MK-1 running 24/7 |
| Force HTTPS (SSL settings) | on |

Click **Submit**, then open `https://NAME.alwaysdata.net` and log in with the admin username and password from `backend/.env`.

## Updating later

Change the code, then run **`deploy-mk1.bat`** again. No password is needed after the first time.

- The site restarts itself into the new version within about 10 seconds, and the script waits until it has.
- Accounts and chats on the server stay as they are; the database is never uploaded or replaced.
- If the script says the site still runs an older version, use the restart button next to your site in **Web > Sites** once.

## Good to know

- **The online site has its own database.** It starts empty, except for your admin login, which always comes from `backend/.env`. Friends make their accounts at `https://NAME.alwaysdata.net/signup`.
- **Changing the admin password:** edit `backend/.env`, then run `deploy-mk1.bat`.
- **Something's wrong?** Run `.\deploy-mk1.bat logs` to see the server's latest log lines.
- **Backups:** alwaysdata keeps 3 days of backups on the free plan.
- **Server files:** everything is in `~/mk1`; the database is `~/mk1/mk1.db`.
- **Sign-up is open:** anyone with the link can make an account, and each account can use your NVIDIA key for 50 messages a day. Check **Admin > People** now and then.
