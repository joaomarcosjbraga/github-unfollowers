import { OAUTH_BACKEND_URL } from "./constants.js";
import { t } from "./i18n.js";

function oauthError(stage, httpStatus) {
  const error = new Error(t("oauthConnectError"));
  error.oauthStage = stage;
  if (Number.isInteger(httpStatus)) error.httpStatus = httpStatus;
  return error;
}

function randomBase64Url(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function createCodeChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  let binary = "";
  new Uint8Array(digest).forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function launchAuthFlow(url) {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (redirectUrl) => {
      if (chrome.runtime.lastError || !redirectUrl) {
        console.error("OAuth launchWebAuthFlow failed:", chrome.runtime.lastError?.message || "No redirect URL.");
        reject(oauthError("authorization"));
        return;
      }
      resolve(redirectUrl);
    });
  });
}

/**
 * Runs GitHub OAuth through the backend without persisting the verifier or
 * sending the OAuth client secret to the extension.
 * @returns {Promise<string>}
 */
export async function connectWithGitHub() {
  const state = randomBase64Url(32);
  const verifier = randomBase64Url(32);
  const challenge = await createCodeChallenge(verifier);
  const redirectUri = chrome.identity.getRedirectURL();
  const startUrl = new URL("/oauth/start", OAUTH_BACKEND_URL);
  startUrl.searchParams.set("state", state);
  startUrl.searchParams.set("redirect_uri", redirectUri);
  startUrl.searchParams.set("code_challenge", challenge);

  const callbackUrl = new URL(await launchAuthFlow(startUrl.href));
  if (callbackUrl.origin !== new URL(redirectUri).origin || callbackUrl.pathname !== "/") {
    throw oauthError("callback_url");
  }
  if (callbackUrl.searchParams.get("state") !== state) {
    throw oauthError("state");
  }
  if (callbackUrl.searchParams.has("error")) {
    throw oauthError("authorization_denied");
  }

  const ticket = callbackUrl.searchParams.get("ticket");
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
