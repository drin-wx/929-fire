# 929 Hub – notes

- Sign in: /login/  → Hub: /hub/  · Public articles: /a/?CODE (list at /blog/)  · Short links: /s/?CODE
- Accounts are managed in Firebase Authentication. A person needs a role at hubRoles/<UID> ("admin" or "user").
- Members and the Monthly Contribution Audit each need their own code, stored at hubSecrets/members and
  hubSecrets/audit. The codes are checked by database.rules.json, not by the website, and are not in these files.
  Access lasts one hour; a wrong code can be retried after 5 seconds.
- Publish database.rules.json in the Firebase console whenever it changes.
- Hub files: hub/hub.js (shell, dashboard, members, short links), hub/more.js (audit, logistics, account),
  hub/studio.js (documents, photo editor), hub/chat.js (chat), hub/access.js (verification), hub/hub.css.
- Do not place member lists or other private files inside the website folder: everything in it is public.
