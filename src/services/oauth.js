import { OAUTH_BACKEND_URL } from "../core/constants.js";
import { t } from "../shared/i18n.js";

const BACKEND_WAKE_TIMEOUT_MS = 90_000;
const BACKEND_HEALTH_TIMEOUT_MS = 12_000;
const BACKEND_HEALTH_RETRY_MS = 3_000;

/** @typedef {Error & {oauthStage?: string, httpStatus?: number, oauthDetail?: string}} OAuthError */

/** @param {string} stage @param {number} [httpStatus] @param {string} [detail] @returns {OAuthError} */
function oauthError(stage, httpStatus, detail) {
  const error = /** @type {OAuthError} */ (new Error(t("oauthConnectError")));
  error.oauthStage = stage;
  if (Number.isInteger(httpStatus)) error.httpStatus = httpStatus;
  if (detail) error.oauthDetail = detail;
  return error;
}

async function waitForBackend() {
  const deadline = Date.now() + BACKEND_WAKE_TIMEOUT_MS;
  let lastError = new Error("OAuth backend health check timed out.");

  while (Date.now() < deadline) {
    try {
      const remaining = deadline - Date.now();
      const response = await fetch(new URL("/health", OAUTH_BACKEND_URL), {
        cache: "no-store",
        signal: AbortSignal.timeout(Math.min(BACKEND_HEALTH_TIMEOUT_MS, remaining)),
      });

      if (response.ok) {
        const health = await response.json().catch(() => null);
        if (health?.status === "ok") return;
        lastError = new Error("OAuth backend returned an unexpected health response.");
      } else {
        lastError = new Error(`OAuth backend health check returned HTTP ${response.status}.`);
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("OAuth backend health check failed.");
    }

    const remaining = deadline - Date.now();
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(BACKEND_HEALTH_RETRY_MS, remaining)));
    }
  }

  console.error("OAuth backend did not become ready:", lastError);
  throw oauthError("backend_wake");
}

/** @param {number} byteLength @returns {string} */
function randomBase64Url(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @param {string} verifier @returns {Promise<string>} */
async function createCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  let binary = "";
  new Uint8Array(digest).forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @param {string} url @returns {Promise<string>} */
function launchAuthFlow(url) {
  const launch = () => new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (/** @type {string|undefined} */ redirectUrl) => {
      if (chrome.runtime.lastError || !redirectUrl) {
        const detail = chrome.runtime.lastError?.message || "No redirect URL.";
        console.error("OAuth launchWebAuthFlow failed:", detail);
        reject(oauthError("authorization", undefined, detail));
        return;
      }
      resolve(redirectUrl);
    });
  });

  return launch().catch(async (error) => {
    const oauthErrorValue = /** @type {OAuthError} */ (error);
    const detail = String(oauthErrorValue.oauthDetail || "").toLowerCase();
    const retryable = detail === "no redirect url."
      || detail.includes("could not be loaded")
      || detail.includes("network")
      || detail.includes("timed out");
    if (retryable) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return launch();
    }
    throw error;
  });
}

/**
 * Runs GitHub OAuth through the backend without persisting the verifier or
 * sending the OAuth client secret to the extension.
 * @returns {Promise<string>}
 */
export async function connectWithGitHub() {
  await waitForBackend();

  const state = randomBase64Url(32);
  const verifier = randomBase64Url(32);
  const challenge = await createCodeChallenge(verifier);
  const redirectUri = chrome.identity.getRedirectURL();
  const startUrl = new URL("/oauth/start", OAUTH_BACKEND_URL);
  startUrl.searchParams.set("state", state);
  startUrl.searchParams.set("redirect_uri", redirectUri);
  startUrl.searchParams.set("code_challenge", challenge);

  const callbackUrl = new URL(await launchAuthFlow(startUrl.href));
  const callbackParams = callbackUrl.searchParams.toString()
    ? callbackUrl.searchParams
    : new URLSearchParams(callbackUrl.hash.replace(/^#/, ""));
  const redirectUrl = new URL(redirectUri);
  if (callbackUrl.origin !== redirectUrl.origin
    || (redirectUrl.pathname !== "/" && callbackUrl.pathname !== redirectUrl.pathname)) {
    throw oauthError("callback_url");
  }
  if (callbackParams.get("state") !== state) {
    throw oauthError("state");
  }
  if (callbackParams.has("error")) {
    throw oauthError("authorization_denied");
  }

  const ticket = callbackParams.get("ticket");
  if (!ticket) throw oauthError("ticket");

  let response;
  try {
    response = await fetch(new URL("/oauth/exchange", OAUTH_BACKEND_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, code_verifier: verifier }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("OAuth ticket exchange request failed:", error);
    throw oauthError("exchange_network");
  }

  if (!response.ok) throw oauthError("exchange", response.status);
  const data = await response.json().catch(() => null);
  if (typeof data?.access_token !== "string" || !data.access_token) {
    throw oauthError("exchange_response");
  }
  return data.access_token;
}
