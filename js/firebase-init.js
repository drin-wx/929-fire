import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

export const firebaseConfig = {
  apiKey: "AIzaSyD-C4RqQcwXqfMiMwjKfaM4ZyoAyntpDoY",
  authDomain: "fire-org.firebaseapp.com",
  projectId: "fire-org",
  storageBucket: "fire-org.firebasestorage.app",
  messagingSenderId: "757622013205",
  appId: "1:757622013205:web:b3605fef49c248b9a33d1c",
  measurementId: "G-JDHEE3NHVN",
};

export const DATABASE_URL = "";

export const app = initializeApp(firebaseConfig);

import("https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js")
  .then((m) =>
    m.isSupported().then((ok) => {
      if (ok) m.getAnalytics(app);
    }),
  )
  .catch(() => {});
