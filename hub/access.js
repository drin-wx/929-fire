// Who may open what. database.rules.json enforces the same table on the server;
// if you change anything here, change the rules too.
export const SUPER_UID = "Bhdu4TgG79O5EO9Sgwak1ltLwO63";

export const ROLES = { admin: "Admin", officer: "Officer", user: "User / Member" };

export const MODULES = {
  dashboard: "Dashboard",
  members: "Regular Members",
  youth: "Regular Youth",
  documents: "Document Generator",
  audit: "Monthly Contribution",
  photo: "Photo Editor",
  links: "Short Link Converter",
  logistics: "Logistics",
  account: "Account Settings",
  security: "Security",
  profile: "Profile Information",
};

// Used when the administrator has not set a switch yet. Classified records start OFF.
export const DEFAULTS = {
  dashboard: true,
  members: false,
  youth: false,
  documents: true,
  audit: false,
  photo: true,
  links: true,
  logistics: true,
  account: true,
  security: true,
  profile: true,
};

export const roleFor = (uid, stored) => (uid === SUPER_UID ? "super" : ROLES[stored] ? stored : null);

export function allowed(role, perms, module) {
  if (!role) return false;
  if (role === "super") return true;
  if (!(module in MODULES)) return false;
  const value = perms?.[module];
  return typeof value === "boolean" ? value : DEFAULTS[module];
}
