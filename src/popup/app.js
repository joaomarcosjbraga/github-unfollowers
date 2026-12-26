import * as api from "../api/github.js";
import { $ } from "../shared/dom.js";
import { resetState, state } from "../core/store.js";
import { setStorageMulti, removeStorage, getStorage, setStorage } from "../core/storage.js";
import * as ui from "./ui.js";
import { computeRelationshipLists, sleep } from "../shared/utils.js";
import { STORAGE_KEYS, AUTO_REFRESH_MS } from "../core/constants.js";
import { addEvent, loadHistory, clearHistory } from "../services/history.js";
import {
  loadAccountState,
  importLegacyAccountData,
  updateAccountPreferences,
  addAccountWhitelist,
  removeAccountWhitelist,
  addAccountUnfollowable,
  removeAccountUnfollowable,
} from "../api/account.js";
import {
  loadCustomization,
  applyCustomization,
  DEFAULT_CUSTOMIZATION,
  CUSTOMIZATION_STORAGE_KEY,
} from "../services/theme.js";
import { t, tHtml, setLocale, getLocale, initI18n, applyI18nToDOM, getIntlLocale, SUPPORTED_LOCALES } from "../shared/i18n.js";

/** @typedef {Error & {isAuthError?:boolean,httpStatus?:number}} ApiError */
/** @typedef {{whitelist:string[],unfollowable:string[],scene:string,locale:string,legacyImported:boolean}} AccountState */
/** @typedef {{status?: string, actionType?: "follow"|"unfollow", cancelRequested?: boolean, totalCount?: number, processedCount?: number, succeededLogins?: string[], failures?: Array<{login:string,httpStatus?:number,message?:string}>, updatedAt?: number, failureReason?: string}} MassActionProgress */
/** @typedef {{scene?: string}} CustomizationElementDataset */
/** @typedef {{ok?:boolean,error?:string,user?:GHUser|null,oauthStage?:string,httpStatus?:number,oauthDetail?:string,job?:MassActionProgress|null}} BackgroundResponse */

const {
  snapshots: SNAP,
  pending: PEND,
  cachedLists: CACHED_LISTS_KEY,
  massActionProgress: MASS_ACTION_KEY,
  unfollowableLogins: UNFOLLOWABLE_KEY,
} = STORAGE_KEYS;
const MANUAL_LOGIN_OPEN_KEY = "manual_login_open_v1";

const tokenInput = $("token-input");
const btnConnect = $("btn-connect");
const btnOAuthConnect = $("btn-oauth-connect");
const btnCreateToken = $("btn-create-token");
const manualLogin = /** @type {HTMLDetailsElement} */ ($("manual-login"));
const searchInput = $("search-input");
const btnUnfollowAll = $("btn-unfollow-all");
const btnFollowAll = $("btn-follow-all");
const btnCancelMass = $("btn-cancel-mass");
const massProgress = $("mass-progress");
const massProgressLabel = $("mass-progress-label");
const massProgressCount = $("mass-progress-count");
const massProgressTrack = $("mass-progress-track");
const massProgressFill = $("mass-progress-fill");
const modalOverlay = $("modal-overlay");
const modalConfirm = $("modal-confirm");
const modalCancel = $("modal-cancel");
const modalTitle = $("modal-title");
const modalText = $("modal-text");
const modalIcon = document.querySelector(".modal-icon");

state.whitelist = new Set();
let currentCustomization = { ...DEFAULT_CUSTOMIZATION };
let savedCustomizationScene = DEFAULT_CUSTOMIZATION.scene;
let customizationSaveQueue = Promise.resolve();
let customizationSelectionRevision = 0;

/** @type {number|null} */
let refreshTimer = null;
/** @type {number|null} */
let searchTimeout = null;
/** @type {Promise<void>|null} */
let oauthLoginCompletion = null;
/** @type {string|null} */
let oauthLoginCompletedToken = null;

function clearAutoRefresh() {
  if (refreshTimer !== null) { clearInterval(refreshTimer); refreshTimer = null; }
}

function scheduleAutoRefresh() {
  clearAutoRefresh();
  refreshTimer = window.setInterval(async () => {
    if (!state.token || !state.user || state.isProcessing) return;
    await refreshUserData({ silent: true }).catch(() => {});
  }, AUTO_REFRESH_MS);
}

/** @param {string[]} logins */
async function addUnfollowable(logins) {
  if (!logins.length) return;
  const normalized = [...new Set(logins.map((login) => login.trim().toLowerCase()).filter(Boolean))];
  for (const login of normalized) state.unfollowable.add(login);
  await setStorage(UNFOLLOWABLE_KEY, [...state.unfollowable]);
  try {
    await addAccountUnfollowable(normalized);
  } catch (error) {
    console.error("Could not sync inaccessible accounts:", error);
    ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
  }
}

async function loadUnfollowable() {
  const raw = await getStorage(UNFOLLOWABLE_KEY);
  const logins = normalizeStoredLogins(raw);
  const missing = logins.filter((login) => !state.unfollowable.has(login));
  if (missing.length && state.token) {
    try {
      await addAccountUnfollowable(missing);
    } catch (error) {
      console.error("Could not sync inaccessible accounts:", error);
      ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
    }
  }
  state.unfollowable = new Set([...state.unfollowable, ...logins]);
}

async function removeUnfollowableNoLongerFollowing() {
  const followerLogins = new Set(state.followers.map((user) => user.login.toLowerCase()));
  const staleLogins = [...state.unfollowable].filter((login) => !followerLogins.has(login.toLowerCase()));
  if (!staleLogins.length) return;

  try {
    await removeAccountUnfollowable(staleLogins);
    const staleSet = new Set(staleLogins);
    state.unfollowable = new Set([...state.unfollowable].filter((login) => !staleSet.has(login)));
    await setStorage(UNFOLLOWABLE_KEY, [...state.unfollowable]);
  } catch (error) {
    console.error("Could not remove accounts that no longer follow:", error);
    ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
  }
}

/** @param {unknown} value */
function normalizeStoredLogins(value) {
  return Array.isArray(value)
    ? [...new Set(value
      .filter((login) => typeof login === "string" && login.trim())
      .map((login) => login.trim().toLowerCase()))]
    : [];
}

async function syncAccountData() {
  if (!state.user?.id) throw new Error(t("accountSyncError"));
  const currentAccountId = String(state.user.id);
  const [previousAccountId, storedWhitelist, storedUnfollowable, storedCustomization] = await Promise.all([
    getStorage(STORAGE_KEYS.accountId),
    getStorage(STORAGE_KEYS.whitelist),
    getStorage(UNFOLLOWABLE_KEY),
    loadCustomization(),
  ]);
  const accountChanged = previousAccountId !== null && String(previousAccountId) !== currentAccountId;
  const legacyWhitelist = accountChanged ? [] : normalizeStoredLogins(storedWhitelist);
  const legacyUnfollowable = accountChanged ? [] : normalizeStoredLogins(storedUnfollowable);
  const legacyCustomization = accountChanged ? DEFAULT_CUSTOMIZATION : storedCustomization;
  const legacyLocale = accountChanged ? "pt" : getLocale();
  /** @type {AccountState} */
  let account = await loadAccountState();
  if (!account.legacyImported) {
    await importLegacyAccountData({
      whitelist: legacyWhitelist,
      unfollowable: legacyUnfollowable,
      scene: legacyCustomization.scene,
      locale: legacyLocale,
    });
    account = await loadAccountState();
  } else {
    const missingUnfollowable = legacyUnfollowable
      .filter((login) => !account.unfollowable.includes(login));
    if (missingUnfollowable.length) {
      await addAccountUnfollowable(missingUnfollowable);
      account = await loadAccountState();
    }
  }

  const obsoleteLocalKeys = [STORAGE_KEYS.whitelist, CUSTOMIZATION_STORAGE_KEY];
  if (accountChanged) {
    obsoleteLocalKeys.push(
      UNFOLLOWABLE_KEY,
      CACHED_LISTS_KEY,
      SNAP.unfollowers,
      SNAP.notFollowingBack,
      SNAP.mutuals,
      SNAP.initialized,
      PEND.unfollowers,
      PEND.notFollowingBack,
      PEND.mutuals,
    );
  }
  await removeStorage(obsoleteLocalKeys);
  await setStorage(UNFOLLOWABLE_KEY, account.unfollowable);
  await setStorage(STORAGE_KEYS.accountId, currentAccountId);
  state.whitelist = new Set(account.whitelist.map((login) => login.toLowerCase()));
  state.unfollowable = new Set(account.unfollowable.map((login) => login.toLowerCase()));
  currentCustomization = { scene: account.scene };
  savedCustomizationScene = account.scene;
  customizationSelectionRevision++;
  applyCustomization(currentCustomization);
  if (getLocale() !== account.locale) {
    await setLocale(account.locale);
    applyI18nToDOM();
    refreshHistoryTypePicker();
  }
  $("menu-language-label").textContent = t("menuLanguage", { lang: LANG_LABELS[getLocale()] });
}

async function persistState() {
  await setStorageMulti({
    [CACHED_LISTS_KEY]: {
      following: state.following, followers: state.followers,
      unfollowers: state.unfollowers, notFollowingBack: state.notFollowingBack,
      mutuals: state.mutuals, ts: Date.now(),
    },
  });
}

/** @param {GHUser} user */
function setUserHeader(user, reloadAvatar = false) {
  const locale = getIntlLocale();
  $("header-user").href = `https://github.com/${user.login}`;
  $("header-login").textContent = user.login;
  const avatar = $("header-avatar");
  avatar.alt = `@${user.login}`;
  avatar.onerror = () => {
    avatar.removeAttribute("src");
  };
  const separator = user.avatar_url.includes("?") ? "&" : "?";
  avatar.src = reloadAvatar
    ? `${user.avatar_url}${separator}refresh=${Date.now()}`
    : user.avatar_url;
  $("header-followers").textContent = (user.followers ?? 0).toLocaleString(locale);
}

/** @param {HTMLElement} container @param {HTMLElement} activeEl */
function setTabSelected(container, activeEl) {
  container.querySelectorAll("[role='tab']").forEach((element) => {
    const tab = /** @type {HTMLElement} */ (element);
    const isActive = tab === activeEl;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });
}

function resetViewState() {
  state.activeTab = "all";
  state.query = "";
  state.sortBy = "default";
  searchInput.value = "";
  $("list-label").textContent = t("listLabelUnfollowers");
  const tabsContainer = $("results-state").querySelector(".tabs");
  if (tabsContainer) setTabSelected(/** @type {HTMLElement} */ (tabsContainer), $("tab-all"));
  showMainTab("results");
}

/** @param {"results"|"history"|"whitelist"} tab */
function showMainTab(tab) {
  $("results-state").classList.toggle("hidden", tab !== "results");
  $("history-state").classList.toggle("hidden", tab !== "history");
  $("whitelist-state").classList.toggle("hidden", tab !== "whitelist");
  $("loading-state").classList.add("hidden");
  $("error-state").classList.add("hidden");

  setTabSelected($("nav-bar"), $(`nav-tab-${tab}`));

  if (tab === "history") renderHistoryTab().catch(() => {});
  if (tab === "whitelist") renderWhitelistTab().catch(() => {});
}

function refreshHistoryTypePicker() {
  const select = /** @type {HTMLSelectElement} */ ($("history-type"));
  const trigger = $("history-type-trigger");
  const label = $("history-type-label");
  const options = $("history-type-options");
  if (!select || !trigger || !label || !options) return;

  const selectedOption = select.selectedOptions[0];
  label.textContent = selectedOption?.textContent || "";
  trigger.setAttribute("aria-valuetext", selectedOption?.textContent || "");

  options.querySelectorAll("[role='option']").forEach((element) => {
    const option = /** @type {HTMLElement} */ (element);
    const sourceOption = [...select.options].find((item) => item.value === option.dataset.value);
    if (sourceOption) option.textContent = sourceOption.textContent || "";
    option.setAttribute("aria-selected", String(option.dataset.value === select.value));
  });
}

function setupHistoryTypePicker() {
  const select = /** @type {HTMLSelectElement} */ ($("history-type"));
  const picker = $("history-type-picker");
  const trigger = $("history-type-trigger");
  const listbox = $("history-type-options");
  if (!select || !picker || !trigger || !listbox) return;

  const choices = [...select.options].map((sourceOption) => {
    const option = document.createElement("div");
    option.className = "history-type-option";
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.tabIndex = -1;
    option.dataset.value = sourceOption.value;
    option.textContent = sourceOption.textContent || "";
    option.addEventListener("click", () => {
      select.value = sourceOption.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      closePicker(true);
    });
    return option;
  });
  listbox.replaceChildren(...choices);

  /** @param {number} index */
  function setActive(index) {
    const options = [...listbox.querySelectorAll("[role='option']")];
    const boundedIndex = Math.max(0, Math.min(index, options.length - 1));
    options.forEach((option, optionIndex) => {
      option.classList.toggle("is-active", optionIndex === boundedIndex);
      option.tabIndex = optionIndex === boundedIndex ? 0 : -1;
    });
    options[boundedIndex]?.focus();
  }

  function openPicker() {
    const options = [...listbox.querySelectorAll("[role='option']")];
    const selectedIndex = options.findIndex((option) => option.dataset.value === select.value);
    listbox.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    setActive(selectedIndex < 0 ? 0 : selectedIndex);
  }

  function closePicker(returnFocus = false) {
    listbox.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    listbox.querySelectorAll(".is-active").forEach((option) => option.classList.remove("is-active"));
    if (returnFocus) trigger.focus();
  }

  trigger.addEventListener("click", () => {
    if (listbox.hidden) openPicker();
    else closePicker();
  });
  trigger.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (listbox.hidden) openPicker();
  });
  listbox.addEventListener("keydown", (event) => {
    const options = [...listbox.querySelectorAll("[role='option']")];
    const activeElement = document.activeElement;
    const activeIndex = activeElement ? options.indexOf(activeElement) : -1;
    let nextIndex = activeIndex;
    if (event.key === "ArrowDown") nextIndex = Math.min(activeIndex + 1, options.length - 1);
    else if (event.key === "ArrowUp") nextIndex = Math.max(activeIndex - 1, 0);
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePicker(true);
      return;
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      /** @type {HTMLElement|null} */ (document.activeElement)?.click();
      return;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setActive(nextIndex);
  });
  listbox.addEventListener("focusout", (event) => {
    if (!(event.relatedTarget instanceof Node) || !picker.contains(event.relatedTarget)) closePicker();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!(event.target instanceof Node) || !picker.contains(event.target)) {
      if (!listbox.hidden) closePicker();
    }
  });
  select.addEventListener("change", refreshHistoryTypePicker);
  refreshHistoryTypePicker();
}

async function renderHistoryTab() {
  const events = await loadHistory();
  const search = /** @type {HTMLInputElement} */ ($("history-search")).value.trim().toLowerCase();
  const type = /** @type {HTMLSelectElement} */ ($("history-type")).value;
  const filtered = events.filter((event) =>
    (type === "all" || event.type === type) && event.login.toLowerCase().includes(search),
  );
  ui.renderHistory(filtered, events.length > 0 && filtered.length === 0);
}

async function renderWhitelistTab() {
  const allUsers = [...state.following, ...state.followers];
  ui.renderWhitelistManager(state.whitelist, allUsers);

  $("whitelist-list").querySelectorAll("[data-remove]").forEach((element) => {
    const btn = /** @type {AppElement} */ (element);
    btn.addEventListener("click", () => {
      const login = btn.dataset.remove;
      if (!login) return;
      removeAccountWhitelist(login).then(() => {
        state.whitelist.delete(login.toLowerCase());
        renderWhitelistTab();
        ui.renderList(state, makeListActions());
      }).catch((error) => {
        console.error("Could not remove account from whitelist:", error);
        ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
      });
    });
  });
}

/**
 * @param {{title:string,message:string,confirmText:string,confirmClass?:string,iconColor?:string}} options
 * @returns {Promise<boolean>}
 */
function showConfirmModal({ title, message, confirmText, confirmClass = "btn-primary", iconColor }) {
  return new Promise((resolve) => {
    modalTitle.textContent = title;
    modalText.innerHTML = message;
    modalConfirm.textContent = confirmText;
    modalConfirm.className = `btn ${confirmClass} modal-confirm`;
    if (modalIcon) /** @type {HTMLElement} */ (modalIcon).style.color = iconColor || "";

    modalOverlay.classList.remove("hidden");
    modalConfirm.disabled = false;
    modalCancel.disabled = false;

    const focusable = [modalCancel, modalConfirm];
    const trapTab = (/** @type {KeyboardEvent} */ e) => {
      if (e.key !== "Tab") return;
      e.preventDefault();
      const active = /** @type {AppElement|null} */ (document.activeElement);
      const idx = active ? focusable.indexOf(active) : -1;
      const next = focusable[(idx + (e.shiftKey ? -1 : 1) + 2) % 2];
      next.focus();
    };
    document.addEventListener("keydown", trapTab);
    modalCancel.focus();

    const cleanup = () => {
      modalConfirm.removeEventListener("click", onConfirm);
      modalCancel.removeEventListener("click", onCancel);
      document.removeEventListener("keydown", trapTab);
      modalOverlay.classList.add("hidden");
    };
    const onConfirm = () => { cleanup(); resolve(true); };
    const onCancel = () => { cleanup(); resolve(false); };
    modalConfirm.addEventListener("click", onConfirm);
    modalCancel.addEventListener("click", onCancel);
  });
}

function makeListActions() {
  return {
    followUser: handleFollowUser,
    unfollowUser,
    onWhitelistToggle: handleWhitelistToggle,
    whitelist: state.whitelist,
  };
}

/** @param {string} login */
async function handleFollowUser(login) {
  const result = await followUser(login);
  if (!result.succeeded) return;

  const userData = state.notFollowingBack.find((u) => u.login === login);
  state.notFollowingBack = state.notFollowingBack.filter((u) => u.login !== login);
  if (userData) {
    state.following = [...state.following, userData];
    state.mutuals = [...state.mutuals, userData];
    await addEvent({ type: "followed", login: userData.login, avatar_url: userData.avatar_url });
  }
  ui.updateStats(state);
  ui.renderList(state, makeListActions());
  await persistState();
}

/** @param {string} login */
async function handleWhitelistToggle(login) {
  const normalizedLogin = login.toLowerCase();
  try {
    if (state.whitelist.has(normalizedLogin)) {
      await removeAccountWhitelist(normalizedLogin);
      state.whitelist.delete(normalizedLogin);
    } else {
      await addAccountWhitelist(normalizedLogin);
      state.whitelist.add(normalizedLogin);
    }
    ui.updateStats(state);
    ui.renderList(state, makeListActions());
  } catch (error) {
    console.error("Could not update account whitelist:", error);
    ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
  }
}

let refreshInProgress = false;

async function refreshUserData({ silent = false, reloadAvatar = false } = {}) {
  if (refreshInProgress) return;
  refreshInProgress = true;

  if (!silent) {
    ui.showLoading(t("loadingProfile"));
    ui.setProgress(5);
  }

  try {
    const user = await api.fetchUser();
    state.user = user;
    setUserHeader(user, reloadAvatar);
    if (!silent) ui.setProgress(15);

    if (!silent) ui.showLoading(t("loadingFollowing"));
    state.following = await api.fetchFollowing(user.login);
    if (!silent) ui.setProgress(50);

    if (!silent) ui.showLoading(t("loadingFollowers"));
    state.followers = await api.fetchFollowers(user.login);
    if (!silent) ui.setProgress(90);

    if (!silent) ui.showLoading(t("loadingCalculating"));
    Object.assign(state, computeRelationshipLists({ followers: state.followers, following: state.following }));

    await loadUnfollowable();
    await removeUnfollowableNoLongerFollowing();

    const [pendingU, pendingN, pendingM, prevU, prevN, prevM, initialized] = await Promise.all([
      getStorage(PEND.unfollowers),
      getStorage(PEND.notFollowingBack),
      getStorage(PEND.mutuals),
      getStorage(SNAP.unfollowers),
      getStorage(SNAP.notFollowingBack),
      getStorage(SNAP.mutuals),
      getStorage(SNAP.initialized),
    ]);

    if (initialized) {
      const prevUSet = new Set(prevU || []);
      const prevNSet = new Set(prevN || []);
      const prevMSet = new Set(prevM || []);

      const ownU = new Set(state.unfollowers.map((u) => u.login).filter((l) => !prevUSet.has(l)));
      const ownN = new Set(state.notFollowingBack.map((u) => u.login).filter((l) => !prevNSet.has(l)));
      const ownM = new Set(state.mutuals.map((u) => u.login).filter((l) => !prevMSet.has(l)));

      const newU = new Set([...(pendingU || []), ...ownU]);
      const newN = new Set([...(pendingN || []), ...ownN]);
      const newM = new Set([...(pendingM || []), ...ownM]);

      state.newUnfollowers = state.unfollowers.filter((u) => newU.has(u.login));
      state.newNotFollowingBack = state.notFollowingBack.filter((u) => newN.has(u.login));
      state.newMutuals = state.mutuals.filter((u) => newM.has(u.login));

      for (const u of state.unfollowers) {
        if (!prevUSet.has(u.login)) {
          await addEvent({ type: "unfollowed", login: u.login, avatar_url: u.avatar_url });
        }
      }
      for (const u of state.notFollowingBack) {
        if (!prevNSet.has(u.login)) {
          await addEvent({ type: "not_following_back", login: u.login, avatar_url: u.avatar_url });
        }
      }
    } else {
      state.newUnfollowers = [];
      state.newNotFollowingBack = [];
      state.newMutuals = [];
    }

    await setStorageMulti({
      [CACHED_LISTS_KEY]: {
        following: state.following, followers: state.followers,
        unfollowers: state.unfollowers, notFollowingBack: state.notFollowingBack,
        mutuals: state.mutuals, ts: Date.now(),
      },
      [PEND.unfollowers]: [], [PEND.notFollowingBack]: [], [PEND.mutuals]: [],
      [SNAP.unfollowers]: state.unfollowers.map((u) => u.login),
      [SNAP.notFollowingBack]: state.notFollowingBack.map((u) => u.login),
      [SNAP.mutuals]: state.mutuals.map((u) => u.login),
      [SNAP.initialized]: true,
    });

    if (!silent) {
      ui.setProgress(100);
      ui.showResults();
    }
    scheduleAutoRefresh();
    ui.updateStats(state);
    ui.renderList(state, makeListActions());
    api.persistCache().catch(() => {});
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    if (err.isAuthError) {
      ui.showConnectError(t("connectErrorSession"));
      ui.showToken();
    } else if (!silent) {
      ui.showError(err.message, { onRetry: () => refreshUserData() });
    }
    throw e;
  } finally {
    refreshInProgress = false;
  }
}

/** @param {string} login @param {{skipSideEffects?:boolean}} [options] */
async function unfollowUser(login, { skipSideEffects = false } = {}) {
  const item = $("user-list").querySelector(`[data-login="${login}"]`);
  const button = /** @type {AppElement|null} */ (item?.querySelector("[data-action='unfollow']"));
  if (button) { button.disabled = true; button.textContent = "..."; }

  try {
    await api.ghFetch(`/user/following/${login}`, "DELETE");

    const userData = state.following.find((u) => u.login === login);
    state.following = state.following.filter((u) => u.login !== login);
    state.unfollowers = state.unfollowers.filter((u) => u.login !== login);
    state.mutuals = state.mutuals.filter((u) => u.login !== login);

    const wasFollower = state.followers.find((u) => u.login === login);
    if (wasFollower && !state.notFollowingBack.some((u) => u.login === login)) {
      state.notFollowingBack = [...state.notFollowingBack, wasFollower];
    }

    if (userData) {
      await addEvent({ type: "unfollowed", login: userData.login, avatar_url: userData.avatar_url });
    }

    if (!skipSideEffects) {
      ui.removeUserItem(login);
      ui.updateStats(state);
      ui.renderList(state, makeListActions());
      await persistState();
    }
    return { succeeded: true, unfollowable: false };
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    if (button) { button.disabled = false; button.textContent = t("actionUnfollow"); }
    if (err.httpStatus === 403 || err.httpStatus === 404) {
      ui.showError(t("errorUnfollowInaccessible", { login }));
    } else if (err.httpStatus === 429) {
      ui.showError(t("errorRateLimit"));
    } else if ((err.httpStatus ?? 0) >= 500) {
      ui.showError(t("errorGitHubTemp"));
    } else {
      ui.showError(t("errorUnfollow", { login, message: err.message }));
    }
    return { succeeded: false, unfollowable: false };
  }
}

/** @param {string} login @param {{skipSideEffects?:boolean}} [options] */
async function followUser(login, { skipSideEffects = false } = {}) {
  const item = $("user-list").querySelector(`[data-login="${login}"]`);
  const button = /** @type {AppElement|null} */ (item?.querySelector("[data-action='follow']"));
  if (button) { button.disabled = true; button.textContent = "..."; }

  try {
    await api.ghFetch(`/user/following/${login}`, "PUT");

    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await sleep(1500);
      try {
        await api.ghFetch(`/user/following/${login}`);
        break;
      } catch (e) {
        const verifyErr = /** @type {ApiError} */ (e);
        if (verifyErr.httpStatus === 404 && attempt === 0) continue;
        if (verifyErr.httpStatus === 404) {
          await addUnfollowable([login]);
          if (!skipSideEffects) {
            const userData = state.notFollowingBack.find((u) => u.login === login);
            if (userData) await addEvent({ type: "unfollowable", login: userData.login, avatar_url: userData.avatar_url });
            ui.updateStats(state);
            ui.renderList(state, makeListActions());
          }
          return { succeeded: false, unfollowable: true };
        }
        break;
      }
    }

    if (!skipSideEffects) ui.removeUserItem(login);
    return { succeeded: true, unfollowable: false };
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    if (button) { button.disabled = false; button.textContent = t("actionFollow"); }

    if (err.httpStatus === 403 || err.httpStatus === 404 || err.httpStatus === 422) {
      await addUnfollowable([login]);
      if (!skipSideEffects) {
        const userData = state.notFollowingBack.find((u) => u.login === login);
        if (userData) await addEvent({ type: "unfollowable", login: userData.login, avatar_url: userData.avatar_url });
        ui.updateStats(state);
        ui.renderList(state, makeListActions());
      }
      return { succeeded: false, unfollowable: true };
    }
    if (!state.isProcessing) {
      ui.showError(t("errorFollow", { login, message: err.message }));
    }
    return { succeeded: false, unfollowable: false };
  }
}

function clearMassActionProgress() {
  return removeStorage(MASS_ACTION_KEY);
}

/** @type {number|null} */
let massProgressHideTimer = null;
/** @type {string|null} */
let massActionFailureNoticeKey = null;

/**
 * @param {{type:string,actionType?:string,pendingLogins?:string[]}} message
 * @returns {Promise<BackgroundResponse|undefined>}
 */
function sendBackgroundMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (/** @type {BackgroundResponse|undefined} */ response) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
      resolve(response);
    });
  });
}

/**
 * @param {"follow"|"unfollow"} actionType
 * @param {GHUser[]} items
 * @returns {Promise<boolean>}
 */
async function startMassActionInBackground(actionType, items) {
  try {
    const response = await sendBackgroundMessage({
      type: "mass-action-start",
      actionType,
      pendingLogins: items.map((user) => user.login),
    });
    if (!response?.ok) {
      console.error("Could not start mass action:", response?.error);
      ui.showError(t("apiNetworkError"));
      return false;
    }
    return true;
  } catch (error) {
    console.error("Could not contact the background worker:", error);
    ui.showError(t("apiNetworkError"));
    return false;
  }
}

/** @param {MassActionProgress|null} progress */
async function syncMassActionProgress(progress) {
  if (!progress) {
    if (massProgressHideTimer !== null) {
      clearTimeout(massProgressHideTimer);
      massProgressHideTimer = null;
    }
    state.isProcessing = false;
    massProgress.classList.add("hidden");
    btnFollowAll.disabled = false;
    btnUnfollowAll.disabled = false;
    btnCancelMass.disabled = false;
    return;
  }
  if (!progress.status) return;

  if (progress.status === "running") {
    massActionFailureNoticeKey = null;
    if (massProgressHideTimer !== null) {
      clearTimeout(massProgressHideTimer);
      massProgressHideTimer = null;
    }
    state.isProcessing = true;
    const button = progress.actionType === "follow" ? btnFollowAll : btnUnfollowAll;
    button.classList.add("hidden");
    btnFollowAll.disabled = true;
    btnUnfollowAll.disabled = true;
    massProgress.classList.remove("hidden");
    btnCancelMass.disabled = !!progress.cancelRequested;
    btnCancelMass.textContent = t("btnCancel");
    massProgressLabel.textContent = progress.cancelRequested ? t("cancellingLabel") : t("processingLabel");
    const total = Math.max(0, progress.totalCount || 0);
    const completed = Math.min(total, Math.max(0, progress.processedCount || 0));
    const percentage = total ? Math.round((completed / total) * 100) : 0;
    massProgressCount.textContent = `${completed}/${total}`;
    massProgressFill.style.width = `${percentage}%`;
    massProgressTrack.setAttribute("aria-valuenow", String(percentage));
    massProgressTrack.setAttribute("aria-valuetext", `${completed}/${total}`);
    return;
  }

  if (!["completed", "cancelled", "failed"].includes(progress.status)) return;
  state.isProcessing = false;

  const cached = await getStorage(CACHED_LISTS_KEY);
  if (cached) {
    Object.assign(state, {
      following: cached.following || [],
      followers: cached.followers || [],
      unfollowers: cached.unfollowers || [],
      notFollowingBack: cached.notFollowingBack || [],
      mutuals: cached.mutuals || [],
    });
    await loadUnfollowable();
    ui.updateStats(state);
    ui.renderList(state, makeListActions());
  }
  const currentProgress = await getStorage(MASS_ACTION_KEY);
  if (currentProgress && (
    currentProgress.status !== progress.status ||
    currentProgress.updatedAt > (progress.updatedAt || 0)
  )) {
    await syncMassActionProgress(currentProgress);
    return;
  }

  const total = Math.max(0, progress.totalCount || 0);
  const completed = Math.min(total, Math.max(0, progress.processedCount || 0));
  const percentage = total ? Math.round((completed / total) * 100) : 0;
  massProgress.classList.remove("hidden");
  btnFollowAll.disabled = false;
  btnUnfollowAll.disabled = false;
  btnCancelMass.disabled = true;
  massProgressLabel.textContent = progress.status === "cancelled"
    ? t("cancelledLabel", { done: progress.succeededLogins?.length || 0, total })
    : progress.status === "failed"
      ? t(progress.failureReason === "auth" ? "connectErrorSession" : "apiNetworkError")
      : t("processingLabel");
  const firstFailure = progress.failures?.[0];
  if (firstFailure) {
    const noticeKey = `${progress.updatedAt}:${firstFailure.login}`;
    if (noticeKey !== massActionFailureNoticeKey) {
      massActionFailureNoticeKey = noticeKey;
      const httpStatus = firstFailure.httpStatus ?? 0;
      const message = progress.actionType === "unfollow"
        ? httpStatus === 403 || httpStatus === 404
          ? t("errorUnfollowInaccessible", { login: firstFailure.login })
          : httpStatus === 429
            ? t("errorRateLimit")
            : httpStatus >= 500
              ? t("errorGitHubTemp")
              : t("errorUnfollow", { login: firstFailure.login, message: firstFailure.message || t("apiNetworkError") })
        : t("errorFollow", { login: firstFailure.login, message: firstFailure.message || t("apiNetworkError") });
      ui.showToast(message, { type: "error", duration: 5000 });
    }
  }
  massProgressCount.textContent = `${completed}/${total}`;
  massProgressFill.style.width = `${percentage}%`;
  massProgressTrack.setAttribute("aria-valuenow", String(percentage));
  massProgressTrack.setAttribute("aria-valuetext", `${completed}/${total}`);

  if (massProgressHideTimer !== null) clearTimeout(massProgressHideTimer);
  massProgressHideTimer = window.setTimeout(() => {
    massProgress.classList.add("hidden");
    massProgressFill.style.width = "0%";
    massProgressTrack.setAttribute("aria-valuenow", "0");
    massProgressTrack.removeAttribute("aria-valuetext");
    massProgressHideTimer = null;
  }, 1500);
}

async function handleUnfollowAll() {
  const toUnfollow = state.unfollowers.filter((u) => !state.whitelist.has(u.login.toLowerCase()));
  if (toUnfollow.length === 0) return;

  state.isProcessing = true;
  const confirmed = await showConfirmModal({
    title: t("modalTitleUnfollow"),
    message: tHtml("modalTextUnfollow", { count: toUnfollow.length }),
    confirmText: t("modalConfirmUnfollow"),
    confirmClass: "btn-danger",
    iconColor: "var(--danger-hover)",
  });
  if (!confirmed) {
    state.isProcessing = false;
    return;
  }
  state.isProcessing = false;
  await startMassActionInBackground("unfollow", toUnfollow);
}

async function handleFollowAll() {
  const followable = state.notFollowingBack.filter((u) => !state.unfollowable?.has(u.login.toLowerCase()));
  if (followable.length === 0) return;

  state.isProcessing = true;
  const userConfirmed = await showConfirmModal({
    title: t("modalTitleFollow"),
    message: tHtml("modalTextFollow", { count: followable.length }),
    confirmText: t("modalConfirmFollow"),
    iconColor: "var(--accent-emphasis)",
  });
  if (!userConfirmed) {
    state.isProcessing = false;
    return;
  }

  state.isProcessing = false;
  await startMassActionInBackground("follow", followable);
}

async function resumePendingMassAction() {
  const progress = await getStorage(MASS_ACTION_KEY);
  if (!progress) return;

  if (progress.status) {
    if (progress.status === "running") {
      await sendBackgroundMessage({ type: "mass-action-resume" }).catch((error) => {
        console.error("Could not resume background mass action:", error);
      });
    }
    await syncMassActionProgress(await getStorage(MASS_ACTION_KEY) || progress);
    return;
  }

  if (!progress.pendingLogins?.length) {
    await clearMassActionProgress().catch(() => {});
    return;
  }

  const { actionType, pendingLogins } = progress;
  const isFollow = actionType === "follow";
  const sourceList = isFollow ? state.notFollowingBack : state.unfollowers;
  const pendingSet = new Set(pendingLogins);
  const items = sourceList.filter((u) => pendingSet.has(u.login));

  if (items.length === 0) { await clearMassActionProgress().catch(() => {}); return; }

  state.isProcessing = true;
  const userConfirmed = await showConfirmModal({
    title: isFollow ? t("modalTitleFollow") : t("modalTitleUnfollow"),
    message: isFollow
      ? tHtml("modalTextResumeFollow", { count: items.length })
      : tHtml("modalTextResumeUnfollow", { count: items.length }),
    confirmText: isFollow ? t("modalConfirmFollow") : t("modalConfirmUnfollow"),
    confirmClass: isFollow ? "btn-primary" : "btn-danger",
    iconColor: isFollow ? "var(--accent-emphasis)" : "var(--danger-hover)",
  });
  if (!userConfirmed) {
    state.isProcessing = false;
    await clearMassActionProgress().catch(() => {});
    return;
  }

  state.isProcessing = false;
  await startMassActionInBackground(actionType, items);
}

function handleCancelMassAction() {
  btnCancelMass.disabled = true;
  massProgressLabel.textContent = t("cancellingLabel");
  sendBackgroundMessage({ type: "mass-action-cancel" }).then((response) => {
    if (!response?.ok) btnCancelMass.disabled = false;
  }).catch((error) => {
    console.error("Could not cancel background mass action:", error);
    btnCancelMass.disabled = false;
  });
}

const TAB_LABELS = {
  all: "listLabelUnfollowers",
  mutual: "listLabelMutual",
  "not-following-back": "listLabelNotFollowingBack",
};

/** @param {Event} event */
function handleTabClick(event) {
  const tab = /** @type {HTMLElement} */ (event.currentTarget);
  const tabs = tab.closest(".tabs");
  if (tabs) setTabSelected(/** @type {HTMLElement} */ (tabs), tab);
  const activeTab = tab.dataset.tab;
  if (activeTab !== "all" && activeTab !== "mutual" && activeTab !== "not-following-back") return;
  state.activeTab = activeTab;
  state.query = "";
  searchInput.value = "";
  $("list-label").textContent = t(TAB_LABELS[state.activeTab] ?? "");
  ui.renderList(state, makeListActions());
}

/** @param {Event} event */
function handleSearchInput(event) {
  if (searchTimeout !== null) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    const target = /** @type {HTMLInputElement} */ (event.target);
    state.query = target.value.trim();
    ui.renderList(state, makeListActions());
  }, 200);
}

async function handleRefresh() {
  if (refreshInProgress) return;
  api.clearCache();
  state.user = null;
  resetViewState();
  chrome.action.setBadgeText({ text: "" });
  await refreshUserData({ reloadAvatar: true }).catch(() => {});
}

async function handleLogout() {
  refreshInProgress = false;
  oauthLoginCompletedToken = null;
  await removeStorage([
    STORAGE_KEYS.token,
    UNFOLLOWABLE_KEY,
    CACHED_LISTS_KEY,
    SNAP.unfollowers, SNAP.notFollowingBack, SNAP.mutuals, SNAP.initialized,
    PEND.unfollowers, PEND.notFollowingBack, PEND.mutuals,
  ]);
  await clearMassActionProgress().catch(() => {});
  api.clearCache();
  clearAutoRefresh();
  resetState();
  state.whitelist = new Set();
  state.unfollowable = new Set();
  state.showUnfollowable = false;
  btnCancelMass.classList.add("hidden");
  tokenInput.value = "";
  ui.showToken();
}

/** @type {Record<string, string>} */
/** @type {Record<string,string>} */
const LANG_LABELS = {
  pt: "Português (Brasil)",
  en: "English",
};

// ── Language Picker ──

/** @type {Record<string,string>} */
const LANG_ENGLISH_NAMES = {
  pt: "Brazilian Portuguese",
  en: "English",
};

function openLanguagePicker() {
  $("lang-picker").classList.remove("hidden");
  $("lang-picker-list").innerHTML = "";
  renderLanguageList("");
  $("lang-picker-search").value = "";
  $("lang-picker-search").focus();
}

function closeLanguagePicker() {
  $("lang-picker").classList.add("hidden");
  $("menu-language-label").textContent = t("menuLanguage", { lang: LANG_LABELS[getLocale()] });
}

/** @param {string} query */
function renderLanguageList(query) {
  const container = $("lang-picker-list");
  const current = getLocale();
  const q = query.toLowerCase().trim();
  const filtered = SUPPORTED_LOCALES.filter((code) => {
    if (!q) return true;
    const native = LANG_LABELS[code].toLowerCase();
    const english = LANG_ENGLISH_NAMES[code].toLowerCase();
    return native.includes(q) || english.includes(q) || code.includes(q);
  });
  container.innerHTML = filtered
    .map(
      (code) => `
        <button class="lang-picker-item" data-lang="${code}">
          <span class="lang-picker-item-code">${code}</span>
          <span class="lang-picker-item-native">${LANG_LABELS[code]}</span>
          <span class="lang-picker-item-check${code === current ? " active" : ""}">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
              <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/>
            </svg>
          </span>
        </button>`,
    )
    .join("");
  container.querySelectorAll(".lang-picker-item").forEach((element) => {
    const btn = /** @type {AppElement} */ (element);
    btn.addEventListener("click", async () => {
      const code = btn.dataset.lang;
      if (!code) return;
      try {
        await updateAccountPreferences({ locale: code });
        await setLocale(code);
        applyI18nToDOM();
        refreshHistoryTypePicker();
      } catch (error) {
        console.error("Could not save account language preference:", error);
        ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
        return;
      }
      if (state.user) {
        setUserHeader(state.user);
        ui.updateStats(state);
        ui.renderList(state, makeListActions());
        if (!$("whitelist-state").classList.contains("hidden")) renderWhitelistTab();
        if (!$("history-state").classList.contains("hidden")) renderHistoryTab();
      }
      closeLanguagePicker();
    });
  });
}

function bindKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
      if (e.key === "Escape") /** @type {HTMLElement|null} */ (document.activeElement)?.blur();
      return;
    }

    if (e.key === "Escape") {
      closeMenu();
      if (!modalOverlay.classList.contains("hidden")) { modalCancel.click(); return; }
      if (!$("lang-picker").classList.contains("hidden")) { closeLanguagePicker(); return; }
      if (!$("customize-panel").classList.contains("hidden")) { closeCustomization(); return; }
    }

    if ($("screen-main").classList.contains("hidden")) return;

    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const target = /** @type {Element|null} */ (e.target);
      const tab = target?.closest("[role='tab']");
      if (tab) {
        e.preventDefault();
        const tablist = tab.closest("[role='tablist']");
        if (!tablist) return;
        const tabs = [...tablist.querySelectorAll("[role='tab']")];
        const idx = tabs.indexOf(tab);
        const next = /** @type {HTMLElement} */ (tabs[(idx + (e.key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length]);
        next.click();
        next.focus();
        return;
      }
    }

    if (e.key === "1") /** @type {HTMLElement|null} */ (document.querySelector('.tab[data-tab="all"]'))?.click();
    else if (e.key === "2") /** @type {HTMLElement|null} */ (document.querySelector('.tab[data-tab="not-following-back"]'))?.click();
    else if (e.key === "3") /** @type {HTMLElement|null} */ (document.querySelector('.tab[data-tab="mutual"]'))?.click();
    else if (e.key === "/") { e.preventDefault(); searchInput.focus(); }
    else if (e.key === "h" || e.key === "H") $("nav-tab-history")?.click();
    else if (e.key === "w" || e.key === "W") $("nav-tab-whitelist")?.click();
    else if (e.key === "r" || e.key === "R") $("nav-tab-results")?.click();
  });
}

function getConnectBtnHtml() {
  return `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
    <path d="M1 5.25A2.25 2.25 0 0 1 3.25 3h9.5A2.25 2.25 0 0 1 15 5.25v5.5A2.25 2.25 0 0 1 12.75 13h-9.5A2.25 2.25 0 0 1 1 10.75ZM3.25 4.5a.75.75 0 0 0-.75.75v.128l5.5 3.589 5.5-3.59V5.25a.75.75 0 0 0-.75-.75Zm9.25 2.867-4.215 2.748a1.75 1.75 0 0 1-1.87-.001L2.5 7.367v3.383c0 .414.336.75.75.75h9.5a.75.75 0 0 0 .75-.75Z"/>
  </svg> ${t("btnConnectWithToken")}`;
}

async function handleConnect() {
  const token = tokenInput.value.trim();
  if (!token) return ui.showConnectError(t("connectErrorNoToken"));

  btnConnect.disabled = true;
  btnConnect.textContent = t("connectChecking");
  $("connect-error").classList.add("hidden");

  try {
    state.token = token;
    const user = await api.fetchUser();
    await setStorage(STORAGE_KEYS.token, token);
    removeStorage(MANUAL_LOGIN_OPEN_KEY).catch(console.error);
    state.user = user;
    await syncAccountData();
    ui.showMain();
    await refreshUserData();
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    state.token = null;
    if (err.isAuthError) {
      ui.showConnectError(t("connectErrorExpired"));
      ui.showToken();
    } else {
      ui.showConnectError(err.message);
    }
  } finally {
    btnConnect.disabled = false;
    btnConnect.innerHTML = getConnectBtnHtml();
  }
}

/**
 * @param {string} token
 * @param {GHUser|null} [user]
 * @returns {Promise<void>}
 */
async function completeOAuthLogin(token, user = null) {
  if (oauthLoginCompletedToken === token) return;
  if (oauthLoginCompletion) return oauthLoginCompletion;

  oauthLoginCompletion = (async () => {
    state.token = token;
    state.user = user || await api.fetchUser();
    await syncAccountData();
    ui.showMain();
    await refreshUserData();
    oauthLoginCompletedToken = token;
  })();

  try {
    await oauthLoginCompletion;
  } finally {
    oauthLoginCompletion = null;
  }
}

async function handleOAuthConnect() {
  btnOAuthConnect.disabled = true;
  btnOAuthConnect.textContent = t("connectWakingBackend");
  $("connect-error").classList.add("hidden");
  oauthLoginCompletedToken = null;

  try {
    const response = await sendBackgroundMessage({ type: "oauth-login" });
    if (!response?.ok || !response.user) {
      const stages = new Set([
        "backend_wake", "authorization", "callback_url", "state", "authorization_denied", "ticket",
        "exchange_network", "exchange", "exchange_response", "github_user",
      ]);
      if (response?.oauthStage === "backend_wake") {
        throw new Error(t("oauthBackendWakeFailed"));
      }
      const oauthStage = response?.oauthStage;
      const stage = typeof oauthStage === "string" && stages.has(oauthStage) ? oauthStage : null;
      const httpStatus = response?.httpStatus;
      const status = typeof httpStatus === "number" && Number.isInteger(httpStatus) ? ` HTTP ${httpStatus}` : "";
      const oauthDetail = response?.oauthDetail;
      const detail = typeof oauthDetail === "string" && oauthDetail
        ? ` - ${oauthDetail}`
        : "";
      const diagnostic = stage ? ` [${stage}${status}${detail}]` : "";
      throw new Error(`${t("oauthConnectError")}${diagnostic}`);
    }
    const token = await getStorage(STORAGE_KEYS.token);
    if (!token) throw new Error(t("oauthConnectError"));
    await completeOAuthLogin(token, response.user);
  } catch (e) {
    const savedToken = await getStorage(STORAGE_KEYS.token).catch(() => null);
    if (savedToken) {
      try {
        await completeOAuthLogin(savedToken);
        return;
      } catch (recoveryError) {
        e = recoveryError;
      }
    }
    state.token = null;
    ui.showConnectError(e instanceof Error ? e.message : t("oauthConnectError"));
  } finally {
    btnOAuthConnect.disabled = false;
    btnOAuthConnect.textContent = t("btnOAuthConnect");
  }
}

function toggleMenu() {
  const dropdown = $("menu-dropdown");
  if (dropdown.classList.contains("open")) {
    closeMenu();
  } else {
    dropdown.classList.add("open");
    $("menu-overlay").classList.remove("hidden");
  }
}

function closeMenu() {
  $("menu-dropdown").classList.remove("open");
  $("menu-overlay").classList.add("hidden");
}

function openCustomization() {
  const panel = $("customize-panel");
  panel.classList.remove("hidden");
  syncCustomizationPanel();
}

function closeCustomization() {
  $("customize-panel").classList.add("hidden");
}

function syncCustomizationPanel() {
  document.querySelectorAll(".scene-card").forEach((card) => {
    const sceneCard = /** @type {HTMLElement & {dataset: DOMStringMap}} */ (card);
    const active = sceneCard.dataset.scene === currentCustomization.scene;
    sceneCard.classList.toggle("active", active);
    sceneCard.setAttribute("aria-checked", active ? "true" : "false");
  });
}

/** @param {string} scene */
function persistCustomization(scene) {
  const revision = ++customizationSelectionRevision;
  currentCustomization = { scene };
  applyCustomization(currentCustomization);
  syncCustomizationPanel();

  const save = customizationSaveQueue.then(() => updateAccountPreferences({ scene }));
  customizationSaveQueue = save.then(() => {}, () => {});

  return save.then(() => {
    savedCustomizationScene = scene;
  }).catch((error) => {
    console.error("Could not save account header scene:", error);
    if (revision === customizationSelectionRevision) {
      currentCustomization = { scene: savedCustomizationScene };
      applyCustomization(currentCustomization);
      syncCustomizationPanel();
    }
    ui.showToast(error instanceof Error ? error.message : t("accountSyncError"), { type: "error" });
  });
}

let listenersBound = false;

function bindEventListeners() {
  if (listenersBound) return;
  listenersBound = true;
  chrome.storage.onChanged.addListener((
    /** @type {Record<string,{newValue?:unknown}>} */ changes,
    /** @type {string} */ areaName
  ) => {
    if (areaName !== "local") return;
    if (changes[MASS_ACTION_KEY]) {
      syncMassActionProgress(/** @type {MassActionProgress|null|undefined} */ (changes[MASS_ACTION_KEY].newValue) || null).catch(console.error);
    }

    const newToken = changes[STORAGE_KEYS.token]?.newValue;
    if (typeof newToken === "string" && newToken && state.token !== newToken) {
      completeOAuthLogin(newToken).catch((error) => {
        state.token = null;
        ui.showConnectError(error instanceof Error ? error.message : t("oauthConnectError"));
      });
    }
  });

  btnConnect.addEventListener("click", handleConnect);
  btnOAuthConnect.addEventListener("click", handleOAuthConnect);
  manualLogin.addEventListener("toggle", () => {
    setStorage(MANUAL_LOGIN_OPEN_KEY, manualLogin.open).catch(console.error);
    if (manualLogin.open) {
      $("connect-error").classList.add("hidden");
      $("manual-token-title").focus();
    }
  });
  $("btn-manual-login-back").addEventListener("click", () => {
    manualLogin.open = false;
    btnOAuthConnect.focus();
  });
  tokenInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); handleConnect(); }
  });
  btnCreateToken.addEventListener("click", async () => {
    const status = $("token-page-status");
    status.classList.add("hidden");
    status.classList.remove("is-error");
    try {
      await setStorage(MANUAL_LOGIN_OPEN_KEY, true);
      await chrome.tabs.create({
        url: "https://github.com/settings/tokens/new?description=GitHub+Unfollowers&scopes=read:user,user:follow",
        active: false,
      });
      status.textContent = t("tokenPageOpened");
    } catch (error) {
      console.error("Could not open the GitHub token page:", error);
      status.textContent = t("tokenPageOpenError");
      status.classList.add("is-error");
    }
    status.classList.remove("hidden");
  });

  btnUnfollowAll.addEventListener("click", handleUnfollowAll);
  btnFollowAll.addEventListener("click", handleFollowAll);
  btnCancelMass.addEventListener("click", handleCancelMassAction);

  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", handleTabClick));
  searchInput.addEventListener("input", handleSearchInput);

  // Menu dropdown
  $("btn-menu").addEventListener("click", toggleMenu);
  $("menu-overlay").addEventListener("click", closeMenu);

  $("menu-language").addEventListener("click", () => {
    closeMenu();
    openLanguagePicker();
  });
  $("btn-customize").addEventListener("click", openCustomization);
  $("customize-close").addEventListener("click", closeCustomization);

  document.querySelectorAll(".scene-card").forEach((card) => {
    card.addEventListener("click", () => {
      const sceneCard = /** @type {HTMLElement & {dataset: DOMStringMap}} */ (card);
      const scene = sceneCard.dataset.scene;
      if (scene) persistCustomization(scene).catch(console.error);
    });
  });
  $("customize-reset").addEventListener("click", () => {
    persistCustomization(DEFAULT_CUSTOMIZATION.scene).catch(console.error);
  });

  // Language picker
  $("lang-picker-close").addEventListener("click", closeLanguagePicker);
  $("lang-picker-search").addEventListener("input", (e) => {
    const target = /** @type {HTMLInputElement} */ (e.target);
    renderLanguageList(target.value);
  });

  $("menu-refresh").addEventListener("click", () => { closeMenu(); handleRefresh(); });
  $("menu-report")?.addEventListener("click", () => closeMenu());
  $("menu-logout").addEventListener("click", () => { closeMenu(); handleLogout(); });

  $("nav-tab-results").addEventListener("click", () => showMainTab("results"));
  $("nav-tab-history").addEventListener("click", () => showMainTab("history"));
  $("nav-tab-whitelist").addEventListener("click", () => showMainTab("whitelist"));

  setupHistoryTypePicker();
  $("history-search").addEventListener("input", () => renderHistoryTab().catch(console.error));
  $("history-type").addEventListener("change", () => renderHistoryTab().catch(console.error));

  $("btn-clear-history").addEventListener("click", () => {
    clearHistory().then(() => renderHistoryTab()).catch(console.error);
  });

  $("btn-unfollowable-toggle").addEventListener("click", () => {
    state.showUnfollowable = !state.showUnfollowable;
    ui.updateStats(state);
    ui.renderList(state, makeListActions());
  });

  bindKeyboardShortcuts();
}

async function init() {
  ui.showStartup();
  await initI18n();
  applyI18nToDOM();

  chrome.action.setBadgeText({ text: "" });
  currentCustomization = await loadCustomization();
  applyCustomization(currentCustomization);
  manualLogin.open = (await getStorage(MANUAL_LOGIN_OPEN_KEY)) === true;
  bindEventListeners();
  await api.initCache();

  // Atualiza o rótulo do menu de idioma
  $("menu-language-label").textContent = t("menuLanguage", { lang: LANG_LABELS[getLocale()] });

  const token = await getStorage(STORAGE_KEYS.token);
  if (!token) { ui.showToken(); return; }

  state.token = token;

  try {
    state.user = await api.fetchUser();
    await syncAccountData();
    ui.showMain();

    const cached = await getStorage(CACHED_LISTS_KEY);
    if (cached?.unfollowers) {
      Object.assign(state, {
        following: cached.following || [],
        followers: cached.followers || [],
        unfollowers: cached.unfollowers,
        notFollowingBack: cached.notFollowingBack || [],
        mutuals: cached.mutuals || [],
        newUnfollowers: [],
        newNotFollowingBack: [],
        newMutuals: [],
      });
      ui.updateStats(state);
      ui.renderList(state, makeListActions());
      ui.showResults();
    }

    const massActionProgress = await getStorage(MASS_ACTION_KEY);
    if (massActionProgress?.status === "running") {
      const response = await sendBackgroundMessage({ type: "mass-action-resume" }).catch((error) => {
        console.error("Could not resume background mass action:", error);
        return null;
      });
      await syncMassActionProgress(await getStorage(MASS_ACTION_KEY) || response?.job || massActionProgress);
    } else {
      await refreshUserData({ silent: !!cached });
      resumePendingMassAction().catch(() => {});
    }
  } catch (e) {
    const err = /** @type {ApiError} */ (e);
    state.token = null;
    if (err.isAuthError) {
      ui.showConnectError(t("connectErrorTokenExpired"));
      ui.showToken();
    } else {
      ui.showMain();
      ui.showError(err.message, { onRetry: () => init() });
    }
  }
}

init().catch((error) => {
  console.error("Could not initialize the extension:", error);
  ui.showToken();
  ui.showConnectError(t("extensionInitError"));
});
