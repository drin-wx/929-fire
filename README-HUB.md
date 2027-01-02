# 929 Hub – notes

- Sign in: /login/  → Hub: /hub  · Public articles: /a/?CODE (list at /blog/)  · Short links: /s/?CODE

## Deploying this update (do both together)
1. Firebase Console › Realtime Database › Rules: save a copy of the current rules, then paste
   database.rules.json and Publish. Regular Youth, Officer Notes and account deletion need the new rules.
2. Upload the whole website folder to your host.
3. Sign in as the Super Administrator, open **User Management** and switch on **Regular Youth** for the
   accounts that should see it (it starts OFF, like Regular Members).
4. Firebase Console › Authentication: check that Email/Password is enabled and that your website's domain
   is listed under Authorized domains (needed for password-reset emails).
5. If the database URL is not the default one, set DATABASE_URL in js/firebase-init.js.

## 929 SocMed overlay
Put your artwork at `assets/img/929-socmed.png` (transparent PNG). Until that file exists, the Photo Editor
draws a simple "facebook.com/929Volunteers" badge.

## Access
- Super Administrator: UID Bhdu4TgG79O5EO9Sgwak1ltLwO63, set in hub/access.js AND database.rules.json.
  Change both together. No role entry is needed for it.
- Roles at hubRoles/<UID>: "admin", "officer", "user". No entry = not verified.
- Module switches at hubPerms/<UID>/<module>. Unset = on, except members, youth and audit (off).
- Admin also edits member, youth and contribution records. Officer also deletes documents and logistics items.
- Officer notes: hub/notes/<UID>, for Admin, Officer and Super Administrator accounts.
- Deleting an account (User Management) removes its role, switches, profile, notes and settings, and lists it
  under hubDisabled so it cannot request access again. The Firebase sign-in itself can only be erased in
  Firebase Console › Authentication.
- Regular Youth are stored in hub/youth. The rules refuse them in the contribution records.
- Email confirmation is not required. Accounts still need approval (a role) from the Super Administrator.
- Accounts that try to sign in without access are listed for approval (hubRequests).
- The old six-character codes are gone. hubSecrets and hubAccess are no longer used; their data was not
  touched and can be deleted whenever you like.

## Limits
- The website files are public. Database rules protect the records; do not put private files in this folder.
- The Photo Editor runs entirely in the browser, so its switch only hides it in the Hub.
- "Sign out other devices" signs out other Hub tabs. Changing the password also ends Firebase sessions.
- The 929 General chat and private/group chats are open to every verified account (no switch).
- Monthly Contribution covers 2027 and Regular Members only.

## Files (hub/)
hub.js shell and permissions · access.js roles/modules · admin.js user management · dashboard.js ·
members.js (Regular Members and Youth) · splash.js/.css · studio.js documents · more.js contributions and logistics · photo.js · links.js ·
account.js settings/security/profile · chat.js · charts.js · core.js · hub.css
