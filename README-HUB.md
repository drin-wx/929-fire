# 929 Hub – notes

- Sign in: /login/  → Hub: /hub  · Public articles: /a/?CODE (list at /blog/)  · Short links: /s/?CODE

## Deploying this update (do both together)
1. Upload the website files to your host.
2. Firebase Console › Realtime Database › Rules: save a copy of the current rules, then paste
   database.rules.json and Publish. The new Hub does not work with the old rules.
3. Sign in as drin.wx@929fire.org, open **User Management** and check each account's role and switches.
   An account appears there once it has signed in (or add it by UID from Authentication).
4. If the database URL is not the default one, set DATABASE_URL in js/firebase-init.js.

## Access
- Super Administrator: UID Bhdu4TgG79O5EO9Sgwak1ltLwO63, set in hub/access.js AND database.rules.json.
  Change both together. No role entry is needed for it.
- Roles at hubRoles/<UID>: "admin", "officer", "user". No entry = not verified.
- Module switches at hubPerms/<UID>/<module>. Unset = on, except members and audit (off).
- Admin also edits member and contribution records. Officer also deletes documents and logistics items.
- Accounts that try to sign in without access are listed for approval (hubRequests).
- The old six-character codes are gone. hubSecrets and hubAccess are no longer used; their data was not
  touched and can be deleted whenever you like.

## Limits
- The website files are public. Database rules protect the records; do not put private files in this folder.
- The Photo Editor runs entirely in the browser, so its switch only hides it in the Hub.
- "Sign out other devices" signs out other Hub tabs. Changing the password also ends Firebase sessions.
- The 929 General chat and private/group chats are open to every verified account (no switch).
- Monthly Contribution covers 2027.

## Files (hub/)
hub.js shell and permissions · access.js roles/modules · admin.js user management · dashboard.js ·
members.js · studio.js documents · more.js contributions and logistics · photo.js · links.js ·
account.js settings/security/profile · chat.js · charts.js · core.js · hub.css
