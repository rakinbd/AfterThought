# Afterthought: anonymous confessions

Node + Express + MongoDB. Accounts use a unique username and password; no real name, email address
or phone number is required. Passwords and recovery codes are securely hashed. Confessions, comments
and reactions belong to a private internal user ID, not a username.

## Set up MongoDB Atlas

1. Create a MongoDB Atlas cluster, a database user, and allow your app's IP address in Network Access.
2. Copy `.env.example` to `.env` and replace the `MONGODB_URI` placeholders with the Atlas connection
   string. Keep `.env` private; never commit or share the URI. URL-encode special characters in the
   database user's password.
3. Install dependencies and start the app:

       npm install
       npm start          # http://localhost:3000

The app creates the required collections, indexes, and default confession categories on startup.
The moderator token is printed at startup. Set a private `ADMIN_TOKEN` in `.env` to choose your own.

## Import existing SQLite data

To keep existing accounts, confessions, comments, reactions, reports, and login sessions, set up
`.env` first, then run this once before starting the app:

    npm run migrate:sqlite
    npm start

The migration reads `data/unsaid.db`, preserves the existing numeric IDs and password hashes, and
does not modify or delete the SQLite file. It refuses to import if the MongoDB collections already
contain application data. Back up the SQLite file before migrating.

## Config (environment variables)

| Var | Purpose |
|---|---|
| MONGODB_URI | Required MongoDB connection string |
| MONGODB_DB | MongoDB database name (defaults to the URI database, then `test`) |
| PORT | HTTP port; default `3000` |
| DATA_DIR | Location of the legacy SQLite file and generated admin token; default `./data` |
| ADMIN_TOKEN | Moderator token (otherwise generated once in `data/admin-token.txt`) |
| CONTACT_EMAIL | Shown on the Contact page if set |

Moderation queue: `http://localhost:3000/admin`

## Structure

    server/db.js              MongoDB connection, indexes, and ID counters
    server/index.js           REST API, validation, rate limits, moderation
    server/migrate-sqlite.js  One-time SQLite-to-MongoDB import
    public/                    SPA assets

## Notes

- Put it behind HTTPS in production. It trusts the first proxy for client IPs (rate limiting).
- MongoDB transactions are used for account and moderation operations; use Atlas or a replica-set deployment.
- Rate limits are in memory (single instance).
- Confessions/comments containing emails or phone numbers are rejected to protect anonymity.
- Anonymous browser sessions from older versions can be linked during registration when the original
  browser still has its session token.
