import { STORAGE_KEYS, GITHUB_API, BG_ALARM_INTERVAL_MINUTES, PAGE_SIZE } from "./constants.js";
import { getStorage, setStorage, setStorageMulti } from "./storage.js";
import { computeRelationshipLists, sleep } from "./utils.js";
import { mockFetch } from "./dev.js";
import { initI18n, t } from "./i18n.js";
import { state } from "./store.js";
import { getRateLimitDelay, ghFetch } from "./api.js";
import { addEvent } from "./history.js";
import { connectWithGitHub } from "./oauth.js";
import { addAccountUnfollowable, removeAccountUnfollowable } from "./account.js";

/** @typedef {Error & {httpStatus?:number,isServerError?:boolean,oauthStage?:string,oauthDetail?:string}} BackgroundError */
/** @typedef {{login:string,httpStatus?:number,message?:string}} MassActionFailure */
/** @typedef {{actionType:"follow"|"unfollow",accountId:string|null,totalCount:number,pendingLogins:string[],processedCount:number,succeededLogins:string[],attemptedLogins:string[],unfollowableLogins:string[],failedLogins:string[],failures:MassActionFailure[],cancelRequested:boolean,currentLogin:string|null,nextAttemptAt:number|null,status:"running"|"completed"|"cancelled"|"failed",updatedAt:number,failureReason?:string}} MassActionJob */
/** @typedef {{succeeded:boolean,unfollowable:boolean,fatal?:boolean,httpStatus?:number,message?:string}} MassActionResult */
/** @typedef {{type:string,actionType?:string,pendingLogins?:unknown[]}} ExtensionMessage */

const { snapshots: SNAP, pending: PEND, cachedLists, token: TOKEN_KEY } = STORAGE_KEYS;
const MASS_ACTION_KEY = STORAGE_KEYS.massActionProgress;
const MASS_ACTION_ALARM = "mass_action_resume";
let massActionRunnerActive = false;
let massActionRunnerRestartRequested = false;
let massActionCancelRequested = false;
let oauthLoginInProgress = false;

initI18n();

chrome.runtime.onInstalled.addListener(setupAlarm);
chrome.runtime.onStartup.addListener(setupAlarm);
chrome.alarms.onAlarm.addListener((/** @type {{name:string}} */ alarm) => {
  if (alarm.name === "bg_check") checkForChanges().catch(console.error);
  if (alarm.name === MASS_ACTION_ALARM) runPersistedMassAction().catch(console.error);
});
chrome.runtime.onMessage.addListener(handleExtensionMessage);
chrome.storage.onChanged.addListener((
  /** @type {Record<string,{newValue?:unknown}>} */ changes,
  /** @type {string} */ areaName
) => {
  if (areaName !== "local" || !changes[TOKEN_KEY] || changes[TOKEN_KEY].newValue !== undefined) return;
  cancelMassAction().catch(console.error);
});

function setupAlarm() {
  chrome.alarms.create("bg_check", { periodInMinutes: BG_ALARM_INTERVAL_MINUTES });
  checkForChanges().catch(console.error);
  recoverMassAction().catch(console.error);
}

async function checkForChanges() {
  const massAction = await getStorage(MASS_ACTION_KEY);
  if (massAction?.status === "running") return;

  const token = await getStorage(TOKEN_KEY);
  if (!token) return;

  let user;
  try {
    user = await bgFetch("/user", token);
  } catch {
    chrome.action.setBadgeText({ text: "!" });
    chrome.action.setBadgeBackgroundColor({ color: "#ff9500" });
    return;
  }
  if (!user) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }

  chrome.action.setBadgeText({ text: "" });

  let following, followers;
  try {
    [following, followers] = await Promise.all([
      fetchAllPages(`/users/${user.login}/following`, token),
      fetchAllPages(`/users/${user.login}/followers`, token),
    ]);
  } catch {
    chrome.action.setBadgeText({ text: "!" });
    chrome.action.setBadgeBackgroundColor({ color: "#ff9500" });
    return;
  }
  if (!following || !followers) return;

  await removeStaleUnfollowable(user, followers, token);

  const { unfollowers, notFollowingBack, mutuals } = computeRelationshipLists({ followers, following });
  const initialized = await getStorage(SNAP.initialized);

  const cacheUpdate = {
    [cachedLists]: { following, followers, unfollowers, notFollowingBack, mutuals, ts: Date.now() },
    [SNAP.unfollowers]: unfollowers.map((u) => u.login),
    [SNAP.notFollowingBack]: notFollowingBack.map((u) => u.login),
    [SNAP.mutuals]: mutuals.map((u) => u.login),
    [SNAP.initialized]: true,
  };

  if (!initialized) {
    await setStorageMulti(cacheUpdate);
    return;
  }

  const [prevU, prevN, prevM] = await Promise.all([
    getStorage(SNAP.unfollowers).then((v) => v || []),
    getStorage(SNAP.notFollowingBack).then((v) => v || []),
    getStorage(SNAP.mutuals).then((v) => v || []),
  ]);

  const prevUSet = new Set(prevU);
  const prevNSet = new Set(prevN);
  const prevMSet = new Set(prevM);

  const newU = unfollowers.filter((u) => !prevUSet.has(u.login));
  const newN = notFollowingBack.filter((u) => !prevNSet.has(u.login));
  const newM = mutuals.filter((u) => !prevMSet.has(u.login));

  const writes = { ...cacheUpdate };

  if (newU.length > 0 || newN.length > 0 || newM.length > 0) {
    const [pendU, pendN, pendM] = await Promise.all([
      getStorage(PEND.unfollowers).then((v) => new Set(v || [])),
      getStorage(PEND.notFollowingBack).then((v) => new Set(v || [])),
      getStorage(PEND.mutuals).then((v) => new Set(v || [])),
    ]);
    newU.forEach((u) => pendU.add(u.login));
    newN.forEach((u) => pendN.add(u.login));
    newM.forEach((u) => pendM.add(u.login));

    writes[PEND.unfollowers] = [...pendU];
    writes[PEND.notFollowingBack] = [...pendN];
    writes[PEND.mutuals] = [...pendM];
  }

  const activeMassAction = await getStorage(MASS_ACTION_KEY);
  if (activeMassAction?.status === "running") return;

  await setStorageMulti(writes);

  const totalNew = newU.length + newN.length + newM.length;
  if (totalNew > 0) {
    chrome.action.setBadgeText({ text: String(totalNew) });
    chrome.action.setBadgeBackgroundColor({ color: "#e34c26" });
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}

/** @param {GHUser} user @param {GHUser[]} followers @param {string} token */
async function removeStaleUnfollowable(user, followers, token) {
  const accountId = await getStorage(STORAGE_KEYS.accountId);
  if (accountId === null || String(accountId) !== String(user.id)) return;

  const raw = await getStorage(STORAGE_KEYS.unfollowableLogins);
  const inaccessible = Array.isArray(raw)
    ? [...new Set(raw.filter((login) => typeof login === "string" && login.trim())
      .map((login) => login.trim().toLowerCase()))]
    : [];
  const currentFollowers = new Set(followers.map((/** @type {GHUser} */ follower) => follower.login.toLowerCase()));
  const stale = inaccessible.filter((login) => !currentFollowers.has(login));
  if (!stale.length) return;

  try {
    await removeAccountUnfollowable(stale, token);
    const staleSet = new Set(stale);
    await setStorage(
      STORAGE_KEYS.unfollowableLogins,
      inaccessible.filter((login) => !staleSet.has(login)),
    );
  } catch (error) {
    console.error("Could not remove accounts that no longer follow:", error);
  }
}

/** @param {string} path @param {string} token @returns {Promise<GHUser|null>} */
async function bgFetch(path, token) {
  let res;
  try {
    const mockRes = await mockFetch(path);
    res = mockRes || await fetch(`${GITHUB_API}${path}`, {
      headers: buildHeaders(token),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    const err = /** @type {BackgroundError} */ (new Error(e instanceof Error ? e.message : t("bgNetworkError")));
    err.isServerError = false;
    throw err;
  }
  if (res.status === 401) return null;
  if (!res.ok) {
    const err = /** @type {BackgroundError} */ (new Error(`HTTP ${res.status}`));
    err.httpStatus = res.status;
    err.isServerError = res.status >= 500;
    throw err;
  }
  return /** @type {Promise<GHUser|null>} */ (res.json());
}

const MAX_BG_RETRIES = 3;

/** @param {string} path @param {string} token @returns {Promise<GHUser[]|null>} */
async function fetchAllPages(path, token) {
  /** @type {GHUser[]} */
  const results = [];
  let page = 1;
  let retries = 0;
  while (true) {
    let res;
    try {
      const mockRes = await mockFetch(path);
      res = mockRes || await fetch(`${GITHUB_API}${path}?per_page=${PAGE_SIZE}&page=${page}`, {
        headers: buildHeaders(token),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      const err = /** @type {BackgroundError} */ (new Error(e instanceof Error ? e.message : t("bgNetworkError")));
      err.isServerError = false;
      throw err;
    }

    if (res.status === 401) return null;
    if (res.status === 429) {
      if (retries++ >= MAX_BG_RETRIES) return null;
      const retryAfter = parseInt(res.headers.get("Retry-After") || "60", 10);
      const waitMs = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000;
      const cappedMs = Math.min(waitMs, 300_000);
      await new Promise((r) => setTimeout(r, cappedMs));
      continue;
    }
    if (!res.ok) {
      const err = /** @type {BackgroundError} */ (new Error(`HTTP ${res.status}`));
      err.httpStatus = res.status;
      err.isServerError = res.status >= 500;
      throw err;
    }

    retries = 0;
    const data = await res.json();
    if (!data || data.length === 0) break;
    results.push(...data);
    if (data.length < PAGE_SIZE) break;
    page++;
  }
  return results;
}

/** @param {string} token @returns {Record<string,string>} */
function buildHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/**
 * @param {ExtensionMessage} message
 * @param {{id:string}} sender
 * @param {(response:unknown)=>void} sendResponse
 * @returns {boolean}
 */
function handleExtensionMessage(message, sender, sendResponse) {
  if (sender.id !== chrome.runtime.id || typeof message?.type !== "string") return false;

  /** @param {Promise<unknown>} promise */
  const respond = (promise) => {
    promise.then(sendResponse).catch((/** @type {unknown} */ error) => {
      console.error("Extension request failed:", error);
      const responseError = /** @type {BackgroundError} */ (error instanceof Error ? error : new Error(String(error)));
      sendResponse({
        ok: false,
        error: responseError.message || "Extension request failed.",
        oauthStage: responseError.oauthStage,
        httpStatus: responseError.httpStatus,
        oauthDetail: responseError.oauthDetail,
      });
    });
    return true;
  };

  if (message.type === "oauth-login") return respond(startOAuthLogin());
  if (!message.type.startsWith("mass-action-")) return false;
  if (message.type === "mass-action-start") {
    return respond(startMassAction(message.actionType, message.pendingLogins));
  }
  if (message.type === "mass-action-cancel") {
    return respond(cancelMassAction());
  }
  if (message.type === "mass-action-get" || message.type === "mass-action-resume") {
    return respond(recoverMassAction());
  }
  return false;
}

async function startOAuthLogin() {
  if (oauthLoginInProgress) return { ok: false };
  oauthLoginInProgress = true;

  try {
    const token = await connectWithGitHub();
    state.token = token;
    let user;
    try {
      user = await ghFetch("/user");
    } catch (error) {
      const userError = /** @type {BackgroundError} */ (error instanceof Error ? error : new Error(String(error)));
      userError.oauthStage = "github_user";
      throw userError;
    }
    const oauthUser = /** @type {GHUser|null} */ (user);
    if (!oauthUser || typeof oauthUser.login !== "string") {
      const error = /** @type {BackgroundError} */ (new Error(t("oauthConnectError")));
      error.oauthStage = "github_user";
      throw error;
    }
    await setStorage(TOKEN_KEY, token);
    return { ok: true, user: oauthUser };
  } catch (error) {
    state.token = null;
    throw error;
  } finally {
    oauthLoginInProgress = false;
  }
}

/** @param {unknown} actionType @param {unknown} pendingLogins */
async function startMassAction(actionType, pendingLogins) {
  if (actionType !== "follow" && actionType !== "unfollow") {
    return { ok: false, error: "Invalid mass action." };
  }
  if (!Array.isArray(pendingLogins)) {
    return { ok: false, error: "Invalid user list." };
  }

  const logins = [...new Set(pendingLogins.filter(
    (login) => typeof login === "string" && /^[a-zA-Z0-9-]{1,39}$/.test(login),
  ))];
  if (!logins.length) return { ok: false, error: "There are no users to process." };

  const existing = await getStorage(MASS_ACTION_KEY);
  if (existing?.status === "running") {
    return { ok: false, error: "A mass action is already running." };
  }

  const token = await getStorage(TOKEN_KEY);
  if (!token) return { ok: false, error: "Connect your GitHub account before starting." };
  const accountId = await getStorage(STORAGE_KEYS.accountId);

  const job = {
    actionType,
    accountId: accountId === null ? null : String(accountId),
    totalCount: logins.length,
    pendingLogins: logins,
    processedCount: 0,
    succeededLogins: [],
    attemptedLogins: [],
    unfollowableLogins: [],
    failedLogins: [],
    failures: [],
    cancelRequested: false,
    currentLogin: null,
    nextAttemptAt: null,
    status: "running",
    updatedAt: Date.now(),
  };
  massActionCancelRequested = false;
  await setStorage(MASS_ACTION_KEY, job);
  chrome.alarms.create(MASS_ACTION_ALARM, { periodInMinutes: 1 });
  if (massActionRunnerActive) {
    massActionRunnerRestartRequested = true;
  } else {
    runPersistedMassAction().catch(console.error);
  }
  return { ok: true, job };
}

async function cancelMassAction() {
  const job = await getStorage(MASS_ACTION_KEY);
  if (!job || job.status !== "running") return { ok: false };
  massActionCancelRequested = true;
  await setStorage(MASS_ACTION_KEY, { ...job, cancelRequested: true, updatedAt: Date.now() });
  return { ok: true };
}

async function recoverMassAction() {
  const job = await getStorage(MASS_ACTION_KEY);
  if (job?.status === "running") {
    chrome.alarms.create(MASS_ACTION_ALARM, { periodInMinutes: 1 });
    runPersistedMassAction().catch(console.error);
  }
  return { ok: true, job };
}

async function runPersistedMassAction() {
  if (massActionRunnerActive) return;
  massActionRunnerActive = true;

  try {
    state.token = await getStorage(TOKEN_KEY);
    if (!state.token) {
      const job = await getStorage(MASS_ACTION_KEY);
      if (job?.status === "running") {
        await setStorage(MASS_ACTION_KEY, { ...job, status: "failed", failureReason: "auth", updatedAt: Date.now() });
      }
      chrome.alarms.clear(MASS_ACTION_ALARM);
      return;
    }

    const user = await bgFetch("/user", state.token);
    if (!user || !Number.isSafeInteger(user.id)) {
      const job = await getStorage(MASS_ACTION_KEY);
      if (job?.status === "running") {
        await setStorage(MASS_ACTION_KEY, { ...job, status: "failed", failureReason: "auth", updatedAt: Date.now() });
      }
      chrome.alarms.clear(MASS_ACTION_ALARM);
      return;
    }
    const currentAccountId = String(user.id);
    const pendingJob = await getStorage(MASS_ACTION_KEY);
    if (pendingJob?.status === "running") {
      const savedAccountId = await getStorage(STORAGE_KEYS.accountId);
      const expectedAccountId = pendingJob.accountId ?? savedAccountId;
      if (expectedAccountId && String(expectedAccountId) !== currentAccountId) {
        await setStorage(MASS_ACTION_KEY, {
          ...pendingJob,
          currentLogin: null,
          nextAttemptAt: null,
          status: "cancelled",
          failureReason: "account_changed",
          updatedAt: Date.now(),
        });
        chrome.alarms.clear(MASS_ACTION_ALARM);
        return;
      }
      if (!pendingJob.accountId) {
        await setStorage(MASS_ACTION_KEY, { ...pendingJob, accountId: currentAccountId });
      }
    }

    while (true) {
      const job = await getStorage(MASS_ACTION_KEY);
      if (!job || job.status !== "running") break;

      if ((job.cancelRequested || massActionCancelRequested) && job.pendingLogins.length && !job.currentLogin) {
        await setStorage(MASS_ACTION_KEY, {
          ...job,
          currentLogin: null,
          nextAttemptAt: null,
          cancelRequested: true,
          status: "cancelled",
          updatedAt: Date.now(),
        });
        chrome.alarms.clear(MASS_ACTION_ALARM);
        massActionCancelRequested = false;
        break;
      }

      if (!job.pendingLogins.length) {
        await setStorage(MASS_ACTION_KEY, {
          ...job,
          currentLogin: null,
          nextAttemptAt: null,
          status: "completed",
          updatedAt: Date.now(),
        });
        chrome.alarms.clear(MASS_ACTION_ALARM);
        break;
      }

      const waitMs = Math.max(0, (job.nextAttemptAt || 0) - Date.now());
      if (waitMs > 0) {
        await sleep(waitMs);
        continue;
      }

      const login = job.pendingLogins[0];
      await setStorage(MASS_ACTION_KEY, {
        ...job,
        currentLogin: login,
        nextAttemptAt: null,
        updatedAt: Date.now(),
      });

      const result = await performMassAction(job.actionType, login);
      const actionJob = await getStorage(MASS_ACTION_KEY);
      if (!actionJob || actionJob.status !== "running") break;

      if (result.fatal) {
        await setStorage(MASS_ACTION_KEY, {
          ...actionJob,
          currentLogin: null,
          nextAttemptAt: null,
          status: "failed",
          failureReason: "auth",
          updatedAt: Date.now(),
        });
        chrome.alarms.clear(MASS_ACTION_ALARM);
        massActionCancelRequested = false;
        break;
      }

      await persistMassActionOutcome(job.actionType, login, result);
      const latest = await getStorage(MASS_ACTION_KEY);
      if (!latest || latest.status !== "running") break;

      const updatedJob = {
        ...latest,
        pendingLogins: latest.pendingLogins.slice(1),
        processedCount: (latest.processedCount || 0) + 1,
        attemptedLogins: [...new Set([...(latest.attemptedLogins || []), login])],
        succeededLogins: result.succeeded
          ? [...new Set([...(latest.succeededLogins || []), login])]
          : latest.succeededLogins || [],
        unfollowableLogins: result.unfollowable
          ? [...new Set([...(latest.unfollowableLogins || []), login])]
          : latest.unfollowableLogins || [],
        failedLogins: !result.succeeded && !result.unfollowable
          ? [...new Set([...(latest.failedLogins || []), login])]
          : latest.failedLogins || [],
        failures: !result.succeeded && !result.unfollowable
          ? [
            ...(latest.failures || []).filter((/** @type {MassActionFailure} */ failure) => failure.login !== login),
            { login, httpStatus: result.httpStatus || 0, message: result.message || "" },
          ]
          : latest.failures || [],
        currentLogin: null,
        cancelRequested: latest.cancelRequested || massActionCancelRequested,
        updatedAt: Date.now(),
      };

      if (updatedJob.pendingLogins.length && !updatedJob.cancelRequested) {
        const delay = Math.max(getRateLimitDelay(), 200);
        updatedJob.nextAttemptAt = Date.now() + delay;
      } else {
        updatedJob.nextAttemptAt = null;
      }
      await setStorage(MASS_ACTION_KEY, updatedJob);

      if (updatedJob.nextAttemptAt) await sleep(Math.max(0, updatedJob.nextAttemptAt - Date.now()));
    }
  } catch (error) {
    console.error("Mass action runner failed:", error);
  } finally {
    massActionRunnerActive = false;
    if (massActionRunnerRestartRequested) {
      massActionRunnerRestartRequested = false;
      runPersistedMassAction().catch(console.error);
    }
  }
}

/**
 * @param {"follow"|"unfollow"} actionType
 * @param {string} login
 * @returns {Promise<MassActionResult>}
 */
async function performMassAction(actionType, login) {
  const path = `/user/following/${encodeURIComponent(login)}`;

  if (actionType === "unfollow") {
    try {
      await ghFetch(path, "DELETE");
      return { succeeded: true, unfollowable: false };
    } catch (error) {
      const actionError = /** @type {BackgroundError} */ (error instanceof Error ? error : new Error(String(error)));
      if (actionError.httpStatus === 401) {
        return { succeeded: false, unfollowable: false, fatal: true };
      }
      if (actionError.httpStatus === 404) return { succeeded: true, unfollowable: false };
      return { succeeded: false, unfollowable: false, httpStatus: actionError.httpStatus, message: actionError.message };
    }
  }

  try {
    await ghFetch(path, "PUT");
  } catch (error) {
    const actionError = /** @type {BackgroundError} */ (error instanceof Error ? error : new Error(String(error)));
    if (actionError.httpStatus === 401) return { succeeded: false, unfollowable: false, fatal: true };
    return {
      succeeded: false,
      unfollowable: [403, 404, 422].includes(actionError.httpStatus ?? 0),
      httpStatus: actionError.httpStatus,
      message: actionError.message,
    };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await sleep(1500);
    try {
      await ghFetch(path);
      break;
    } catch (error) {
      const actionError = /** @type {BackgroundError} */ (error instanceof Error ? error : new Error(String(error)));
      if (actionError.httpStatus === 401) return { succeeded: false, unfollowable: false, fatal: true };
      if (actionError.httpStatus === 404 && attempt === 0) continue;
      if (actionError.httpStatus === 404) return { succeeded: false, unfollowable: true };
      break;
    }
  }

  return { succeeded: true, unfollowable: false };
}

/** @param {"follow"|"unfollow"} actionType @param {string} login @param {MassActionResult} result */
async function persistMassActionOutcome(actionType, login, result) {
  const cached = /** @type {{following?:GHUser[],followers?:GHUser[],unfollowers?:GHUser[],notFollowingBack?:GHUser[],mutuals?:GHUser[]}|null} */ (await getStorage(cachedLists));
  /** @type {{following:GHUser[],followers:GHUser[],unfollowers:GHUser[],notFollowingBack:GHUser[],mutuals:GHUser[]}} */
  const lists = {
    following: Array.isArray(cached?.following) ? cached.following : [],
    followers: Array.isArray(cached?.followers) ? cached.followers : [],
    unfollowers: Array.isArray(cached?.unfollowers) ? cached.unfollowers : [],
    notFollowingBack: Array.isArray(cached?.notFollowingBack) ? cached.notFollowingBack : [],
    mutuals: Array.isArray(cached?.mutuals) ? cached.mutuals : [],
  };
  const user = (
    actionType === "follow"
      ? lists.notFollowingBack.find((/** @type {GHUser} */ item) => item.login === login)
      : lists.following.find((/** @type {GHUser} */ item) => item.login === login)
  ) || lists.unfollowers.find((/** @type {GHUser} */ item) => item.login === login)
    || /** @type {GHUser} */ ({ id: 0, login, avatar_url: "" });

  if (result.succeeded && actionType === "follow") {
    lists.following = addUniqueUser(lists.following, user);
    lists.mutuals = addUniqueUser(lists.mutuals, user);
    lists.notFollowingBack = lists.notFollowingBack.filter((/** @type {GHUser} */ item) => item.login !== login);
    await addEvent({ type: "followed", login, avatar_url: user.avatar_url || "" });
  } else if (result.succeeded) {
    const follower = lists.followers.find((/** @type {GHUser} */ item) => item.login === login);
    lists.following = lists.following.filter((/** @type {GHUser} */ item) => item.login !== login);
    lists.unfollowers = lists.unfollowers.filter((/** @type {GHUser} */ item) => item.login !== login);
    lists.mutuals = lists.mutuals.filter((/** @type {GHUser} */ item) => item.login !== login);
    if (follower) lists.notFollowingBack = addUniqueUser(lists.notFollowingBack, follower);
    await addEvent({ type: "unfollowed", login, avatar_url: user.avatar_url || "" });
  } else if (result.unfollowable) {
    const raw = await getStorage(STORAGE_KEYS.unfollowableLogins);
    const unfollowable = new Set(Array.isArray(raw) ? raw : []);
    unfollowable.add(login);
    await setStorage(STORAGE_KEYS.unfollowableLogins, [...unfollowable]);
    if (typeof state.token === "string" && state.token) {
      try {
        await addAccountUnfollowable([login], state.token);
      } catch (error) {
        console.error("Could not sync inaccessible account:", error);
      }
    }
    await addEvent({ type: "unfollowable", login, avatar_url: user.avatar_url || "" });
  }

  if (result.succeeded) {
    await setStorage(cachedLists, { ...lists, ts: Date.now() });
  }
}

/** @param {GHUser[]} users @param {GHUser} user @returns {GHUser[]} */
function addUniqueUser(users, user) {
  return users.some((/** @type {GHUser} */ item) => item.login === user.login) ? users : [...users, user];
}
