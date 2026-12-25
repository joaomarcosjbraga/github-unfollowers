import { OAUTH_BACKEND_URL, FETCH_TIMEOUT_MS } from "../core/constants.js";
import { state } from "../core/store.js";
import { t } from "../shared/i18n.js";

const ACCOUNT_URL = new URL("/v1/account", OAUTH_BACKEND_URL);

/** @typedef {Error & {isAuthError?:boolean,httpStatus?:number,responseError?:string}} AccountApiError */
/** @typedef {{whitelist:string[],unfollowable:string[],scene:string,locale:string}} LegacyAccountData */
/** @typedef {LegacyAccountData & {legacyImported:boolean}} AccountState */
/** @typedef {{locale?:string,scene?:string}} AccountPreferences */

/**
 * @param {string} path
 * @param {string} [method]
 * @param {object} [body]
 * @param {string|null} [token]
 * @returns {Promise<unknown>}
 */
async function request(path, method = "GET", body, token = state.token) {
  if (!token) throw new Error(t("accountSyncError"));

  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  });
  /** @type {RequestInit} */
  const options = {
    method,
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  };
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    const url = path ? new URL(`${ACCOUNT_URL.href}/${path}`) : ACCOUNT_URL;
    response = await fetch(url, options);
  } catch (cause) {
    console.error("Could not reach the account API:", { method, path, cause });
    const error = new Error(t("accountSyncError"), { cause });
    throw error;
  }

  if (response.status === 401) {
    const error = /** @type {AccountApiError} */ (new Error(t("accountAuthError")));
    error.isAuthError = true;
    error.httpStatus = response.status;
    throw error;
  }
  if (!response.ok) {
    const body = await response.clone().json().catch(() => null);
    const responseError = typeof body?.error === "string" && /^[a-z0-9_]+$/.test(body.error)
      ? body.error
      : "unknown";
    console.error("Account API returned an error:", {
      method,
      path,
      status: response.status,
      error: responseError,
      extensionId: chrome.runtime.id,
    });
    const message = responseError === "origin_not_allowed"
      ? t("accountSyncOriginError", { extensionId: chrome.runtime.id })
      : t("accountSyncHttpError", {
        status: response.status,
        error: responseError,
      });
    const error = /** @type {AccountApiError} */ (new Error(message));
    error.httpStatus = response.status;
    error.responseError = responseError;
    throw error;
  }

  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") {
    console.error("Account API returned an invalid response:", { method, path });
    throw new Error(t("accountSyncError"));
  }
  return data;
}

/** @param {unknown} value @returns {value is string[]} */
function isStringArray(value) {
  return Array.isArray(value) && value.every((login) => typeof login === "string");
}

/** @param {unknown} value @returns {value is "classic"|"desert"|"desert2"|"fish"|"cable"} */
function isScene(value) {
  return typeof value === "string" && ["classic", "desert", "desert2", "fish", "cable"].includes(value);
}

/** @param {unknown} value @returns {value is "pt"|"en"} */
function isLocale(value) {
  return typeof value === "string" && ["pt", "en"].includes(value);
}

/** @returns {Promise<AccountState>} */
export async function loadAccountState() {
  const data = await request("");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(t("accountSyncError"));
  const account = /** @type {Record<string, unknown>} */ (data);
  if (
    !isStringArray(account.whitelist)
    || !isStringArray(account.unfollowable)
    || !isScene(account.scene)
    || !isLocale(account.locale)
    || typeof account.legacyImported !== "boolean"
  ) {
    throw new Error(t("accountSyncError"));
  }
  return {
    whitelist: account.whitelist,
    unfollowable: account.unfollowable,
    scene: account.scene,
    locale: account.locale,
    legacyImported: account.legacyImported,
  };
}

/** @param {LegacyAccountData} data */
export function importLegacyAccountData(data) {
  return request("legacy-import", "POST", data);
}

/** @param {AccountPreferences} preferences */
export function updateAccountPreferences(preferences) {
  return request("preferences", "PATCH", preferences);
}

/** @param {string} login */
export function addAccountWhitelist(login) {
  return request("whitelist", "POST", { login });
}

/** @param {string} login */
export function removeAccountWhitelist(login) {
  return request(`whitelist/${encodeURIComponent(login)}`, "DELETE");
}

/** @param {string[]} logins @param {string|null} [token] */
export function addAccountUnfollowable(logins, token = state.token) {
  return request("unfollowable", "POST", { logins }, token);
}

/** @param {string[]} logins @param {string|null} [token] */
export function removeAccountUnfollowable(logins, token = state.token) {
  return request("unfollowable", "DELETE", { logins }, token);
}
