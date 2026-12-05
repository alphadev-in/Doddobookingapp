// Browser-side Firebase (Auth only). Web config values are public identifiers, not secrets;
// access is enforced by Firestore security rules and server-side session verification.
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeAppCheck, ReCaptchaV3Provider, getToken, type AppCheck } from 'firebase/app-check';

export const firebaseConfig = {
  apiKey: 'AIzaSyDpR84a26nowhJ4t9ZBmUEBMCddFsqXlE4',
  authDomain: 'doddocouk.firebaseapp.com',
  projectId: 'doddocouk',
  storageBucket: 'doddocouk.firebasestorage.app',
  messagingSenderId: '109768671828',
  appId: '1:109768671828:web:efd1711ec0a311ef5b63c1',
  measurementId: 'G-HQWFKXX7MG',
};

let _appCheck: AppCheck | null = null;

function getClientApp() {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function clientAuth() {
  return getAuth(getClientApp());
}

/**
 * Safely initialize Firebase App Check in the browser when PUBLIC_RECAPTCHA_SITE_KEY is set.
 * No-op during Astro SSR.
 */
export function initAppCheck(): AppCheck | null {
  if (typeof window === 'undefined') return null;
  if (_appCheck) return _appCheck;
  const siteKey = import.meta.env.PUBLIC_RECAPTCHA_SITE_KEY;
  if (!siteKey) return null;
  _appCheck = initializeAppCheck(getClientApp(), {
    provider: new ReCaptchaV3Provider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  return _appCheck;
}

export async function getAppCheckToken(): Promise<string | null> {
  const ac = initAppCheck();
  if (!ac) return null;
  try {
    const res = await getToken(ac, false);
    return res.token;
  } catch {
    return null;
  }
}
