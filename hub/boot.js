import { currentUser, roleOf } from "/login/auth.js";

const user = await currentUser();
if (!user) {
  location.replace("/login/");
} else {
  try {
    const role = await roleOf(user);
    if (!role) {
      location.replace("/login/");
    } else {
      (await import("/hub/hub.js")).start(user, role);
    }
  } catch (error) {
    console.error(error);
    window.HubSplash?.done();
    document.getElementById("view").innerHTML =
      '<div class="panel"><h2>929 Hub could not load</h2><p>Check your connection, then reload this page.</p></div>';
  }
}
