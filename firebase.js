
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD3QFdsHgHGM-F7WS4ECiAAbRhkmQdqanA",
  authDomain: "yksg-1-nb-7th-floor.firebaseapp.com",
  projectId: "yksg-1-nb-7th-floor",
  storageBucket: "yksg-1-nb-7th-floor.firebasestorage.app",
  messagingSenderId: "1029780339390",
  appId: "1:1029780339390:web:cbef6da49c4a371da7bcef",
  measurementId: "G-HZ6XXDJ7QF"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
