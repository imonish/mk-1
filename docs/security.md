# MK-1 security review

Reviewed on 2026-12-27 by reading the backend and website code, and by checking the live site's public files. Nothing was changed on the live site.

## Summary

| # | Risk | Issue | Effort to fix |
| --- | --- | --- | --- |
| 1 | ✅ Fixed | Owner's phone number and email were in the public JavaScript | Done 2026-12-27 |
| 2 | 🔴 High | Open sign-up with no limits lets strangers spend the NVIDIA credits | 30 minutes |
| 3 | 🟠 Medium | Anyone can lock the admin out with 10 wrong passwords | 30 minutes |
| 4 | 🟠 Medium | Usernames can be discovered | 15 minutes |
| 5 | ⚪ Low | 6-character passwords allowed | 10 minutes |
| 6 | ⚪ Low | No Content-Security-Policy header | 20 minutes |
| 7 | ⚪ Low | Sign-in history and expired sessions are never cleaned up | 15 minutes |
| 8 | ⚪ Low | Deploy setup leaves password SSH login on, and the deploy key has no passphrase | 5 minutes |
| 9 | ⚪ Low | `backend/.env` sits in a OneDrive folder | 5 minutes |

---

## 1. Phone number and email were in the public JavaScript (Fixed)

**Status:** fixed on 2026-12-27. Both values were removed from `web/src/config.ts`, the About page and home page now hide empty contact links, and the live site was redeployed.

**What:** `web/src/config.ts` holds the owner's phone number and email. The comment says the phone is "shown ONLY on the About page after login", but the build puts them in the website's JavaScript file. Anyone can download that file from the live site without logging in.

**Proof:** the live file `assets/index-*.js` on <https://monish.alwaysdata.net> contains the phone number. This was checked on 2026-12-27.

**Fix:** remove `email` and `phone` from `config.ts`. Add a small logged-in API route such as `GET /api/about` that returns them from `backend/.env`, and have the About page load them from there. Then redeploy. Also decide whether they should be shown at all. This was already an open question in `docs/context.md`.

## 2. Open sign-up with no limits (High)

**What:** `POST /api/auth/signup` accepts any new username. There is no invite code, CAPTCHA, or limit per IP address. Each account gets 50 messages a day on the owner's NVIDIA keys, and each new account adds rows to the database.

**Risk:** one person with a script can make hundreds of accounts. That uses up the NVIDIA free credits and fills the 1 GB alwaysdata disk.

**Fix, pick one or more:**

- Bring back an invite code, kept in `backend/.env`.
- Limit sign-ups per IP address, for example 3 per day. First check in the server log that `request.client.host` shows the visitor's address and not alwaysdata's proxy.
- Set a total cap on accounts, after which sign-up shows "Ask Monish for an account".

## 3. Anyone can lock the admin out (Medium)

**What:** after 10 wrong passwords for one username within 15 minutes, `too_many_fails()` in `backend/mk1.py` blocks that username for everyone. The admin username is easy to guess.

**Risk:** a stranger can keep the owner out of the admin area for as long as they keep trying. There is also no limit per IP address, so one person can try passwords against many usernames.

**Fix:** count failures per username **and IP address** together, so a stranger only locks out themselves. Add a looser limit per IP address across all usernames, for example 30 failures an hour.

## 4. Usernames can be discovered (Medium)

**What:**

- Sign-up answers "That username is taken."
- Login for an unknown username skips the slow password check, so it answers faster than a wrong password for a real user.

**Risk:** an attacker can build a list of real usernames to target with password guesses.

**Fix:** in `login()`, run `check_password()` against a fixed dummy hash when the user doesn't exist, so both cases take the same time. The sign-up message is hard to avoid with open sign-up, but limit 2 makes it slow to abuse.

## 5. Short passwords allowed (Low)

**What:** `account_problem()` accepts any password of 6 or more characters, including `123456`.

**Fix:** require at least 8 characters, and refuse the most common passwords. A short built-in list of about 100 is enough for a friends' site.

## 6. No Content-Security-Policy (Low)

**What:** `SecurityHeaders` in `backend/serve.py` sends `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and HSTS, but no Content-Security-Policy.

**Risk today is low**, because answers are drawn without raw HTML and Mermaid runs in strict mode. A policy is a second wall in case a future change lets HTML through.

**Fix:** add a policy and test it, because the Three.js sky and Mermaid need some allowances:

```text
default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'
```

## 7. Tables are never cleaned up (Low)

**What:** every failed login adds a row to `logins`, including made-up usernames. Expired rows in `sessions` are never deleted. Session tokens are stored as they are, so anyone with a copy of `mk1.db` could use a live session.

**Fix:** on startup and once a day, delete `logins` older than 90 days and expired `sessions`. Store `sha256(token)` in the database instead of the token itself.

## 8. Deploy setup (Low)

**What:** `deploy/README.md` turns on SSH password login for the first upload, and nothing turns it off again. The saved key `~/.ssh/mk1_alwaysdata` is made without a passphrase.

**Fix:** after the first successful deploy, untick password login in alwaysdata under **Remote access > SSH**. Updates keep working with the key. Keep the PC's Windows account protected with a password, because the key file is only as safe as the PC.

## 9. Secrets in a OneDrive folder (Low)

**What:** the project, including `backend/.env` with the NVIDIA keys and admin password, sits inside OneDrive, so a copy is kept in Microsoft's cloud.

**Fix:** make sure the Microsoft account has two-step sign-in turned on. Alternatively, move the project to a folder outside OneDrive.

---

## What is already done well

- **Passwords:** salted PBKDF2-SHA256 with 240,000 rounds, compared in constant time.
- **Login cookie:** HttpOnly, SameSite=Lax, and Secure when the site is reached over HTTPS. It is a random 32-byte token that lasts 30 days.
- **Logging out everywhere:** changing a password or turning an account off ends all its sessions.
- **Ownership checks:** every chat, message and picture route checks that it belongs to the signed-in person. Only the admin can see other people's pictures.
- **Uploads:** 10 MB limit, 30 per person per day, and the file type is checked from its bytes, not its name.
- **Database:** every query uses parameters, so there is no SQL injection.
- **Secrets:** API keys stay on the server, are never logged, and `.env` and `mk1.db` are in `.gitignore`.
- **Page safety:** answers are drawn without raw HTML, Mermaid runs in strict mode, and the server sends `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and HSTS.
- **Hidden API docs:** FastAPI's automatic `/docs` pages are turned off on the live server.
