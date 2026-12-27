import { currentUser } from "/login/auth.js";
const user = await currentUser();
if (!user) location.replace("/login/");
else (await import("/cms/cms.js")).start(user);
