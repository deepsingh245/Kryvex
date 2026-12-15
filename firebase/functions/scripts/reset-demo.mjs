import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

const project = "demo-kryvex";
const email = "demo@kryvex.test";
const expected = {
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  STORAGE_EMULATOR_HOST: "http://127.0.0.1:9199",
};
if (
  process.env.GCLOUD_PROJECT !== project ||
  Object.entries(expected).some(([key, value]) => process.env[key] !== value)
) {
  throw new Error(
    "Demo reset is allowed only against the local demo-kryvex emulators.",
  );
}

const app = initializeApp({
  projectId: project,
  storageBucket: `${project}.appspot.com`,
});
let user;
try {
  user = await getAuth(app).getUserByEmail(email);
} catch (error) {
  if (error?.code !== "auth/user-not-found") throw error;
}
if (user) {
  const uid = user.uid;
  const bucket = getStorage(app).bucket();
  await bucket.deleteFiles({
    prefix: `users/${uid}/attachments/`,
    force: true,
  });
  await getFirestore(app).recursiveDelete(
    getFirestore(app).doc(`users/${uid}`),
  );
  await getAuth(app).deleteUser(uid);
  process.stdout.write("Removed only the demo account and its vault.\n");
} else {
  process.stdout.write("Demo account is already absent.\n");
}
