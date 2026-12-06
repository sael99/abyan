import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

const androidDemo = import.meta.env.MODE === 'android-demo';
const emulatorUrl = androidDemo
  ? window.location.origin
  : import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL;
const emulatorProject = androidDemo ? 'demo-abyan-android' : import.meta.env.VITE_FIREBASE_EMULATOR_PROJECT_ID;
export const emulatorDemoPin = import.meta.env.VITE_FIREBASE_DEMO_PIN === 'true'
  && /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(emulatorUrl || '')
  && emulatorProject?.startsWith('demo-');

let app: FirebaseApp;
if (getApps().length > 0) {
  app = getApps()[0];
} else {
  app = initializeApp(emulatorUrl && emulatorProject
    ? { ...firebaseConfig, projectId: emulatorProject }
    : firebaseConfig);
}

export const clientAuth: Auth = getAuth(app);
if (emulatorUrl) {
  connectAuthEmulator(clientAuth, emulatorUrl);
}
export { signInWithEmailAndPassword, signOut };
export default app;
