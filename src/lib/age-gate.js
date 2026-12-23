import { browser } from '$app/environment';

/** Also read by the small script in app.html, before the page is drawn. */
const ENTERED_KEY = 'pithia-entered';

/** True once the visitor has passed the age check in this visit. */
export function hasEntered() {
  if (!browser) return false;
  try {
    return sessionStorage.getItem(ENTERED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberEntered() {
  try {
    sessionStorage.setItem(ENTERED_KEY, '1');
  } catch {
    // storage is blocked: the check shows again on the next page
  }
}
