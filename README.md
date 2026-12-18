# Afterthought: anonymous confessions

Node + Express + SQLite (better-sqlite3). Accounts use a unique username and password; no real name,
email address or phone number is required. Passwords and recovery codes are securely hashed.
Confessions, comments and reactions belong to a private internal user ID, not a username.

## Run
    npm install
    npm start          # http://localhost:3000

Moderation queue: http://localhost:3000/admin
The moderator token is printed at startup. Set your own with `ADMIN_TOKEN=...`.

New accounts receive a one-time recovery code. Save it securely: it is required to reset a forgotten
password. Passwords must be at least 12 characters; no particular mix of character types is required.
Sign-in sessions persist in HTTP-only cookies, marked Secure in production.

## Config (env vars)
| Var | Purpose |
|---|---|
| PORT | default 3000 |
| DATA_DIR | where `unsaid.db` lives (default ./data) |
| ADMIN_TOKEN | moderator token (otherwise generated once in data/admin-token.txt) |
| CONTACT_EMAIL | shown on the Contact page if set |

## Structure
    server/db.js      schema + seed categories
    server/index.js   REST API, validation, rate limits, moderation
    public/           index.html, app.css, app.js (SPA), admin.html/js

## Notes
- Put it behind HTTPS in production. It trusts the first proxy for client IPs (rate limiting).
- Rate limits are in memory (single instance).
- Confessions/comments containing emails or phone numbers are rejected to protect anonymity.
- Anonymous browser sessions created by older versions can be linked to a new account during registration
  when the original browser still has its session token.
