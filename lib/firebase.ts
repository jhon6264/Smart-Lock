import { getApp, getApps, initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyDB1akDDS2kAMB4C1b7Bh_1UKdAPlb2qy4",
  authDomain: "smartlock-app-feb72.firebaseapp.com",
  databaseURL:
    "https://smartlock-app-feb72-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "smartlock-app-feb72",
  storageBucket: "smartlock-app-feb72.firebasestorage.app",
  messagingSenderId: "72691890431",
  appId: "1:72691890431:web:7224a17e4b8752a7ddb4ca",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getDatabase(app);
