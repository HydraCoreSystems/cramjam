/** Apple's standard terms apply to iOS purchases only. They are not Android terms. */
export const APPLE_TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
/**
 * Finale's own terms page for Android. Left empty until the desk publishes the page, because no address is invented.
 * While it is empty, Android shows no TERMS button and the subscription terms are the plain text on the plan screen.
 */
export const ANDROID_TERMS_URL: string | null = null;
/** The terms address for this platform, or null when there is none yet. */
export const termsUrl = (os: string): string | null => (os === "ios" ? APPLE_TERMS_URL : os === "android" ? ANDROID_TERMS_URL : null);
export const PRIVACY_URL = "https://gatheringmoss.shop/pages/cramjam-privacy-policy";
export const SUPPORT_URL = "https://gatheringmoss.shop/pages/cramjam-support";
/** The only place the server address lives. Every network call builds its URL from this. */
export const SERVER_BASE = "https://cramjam-server.vercel.app";
