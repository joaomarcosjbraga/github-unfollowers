import { getStorage, setStorage } from "./storage.js";

const LOCALE_KEY = "locale_v1";
export const SUPPORTED_LOCALES = ["pt", "en"];
const DEFAULT = "pt";
const LOCALE_MAP = {
  pt: "pt-BR",
  en: "en",
};

/**
 * @type {{ [locale: string]: { [key: string]: string } }}
 */
const TRANSLATIONS = {
  pt: {
    // -- Token screen --
    manualTokenTitle: "Conectar com token pessoal",
    tokenStep1Title: "Crie o token no GitHub",
    tokenStep1Desc:
      'As permissões necessárias já vêm selecionadas. Clique em <strong>Generate token</strong>.',
    btnCreateToken: "Criar token no GitHub",
    tokenPageOpened: "Guia do GitHub aberta em segundo plano. Volte aqui para colar o token.",
    tokenPageOpenError: "Não foi possível abrir a página do GitHub. Tente novamente.",
    btnOAuthConnect: "Entrar com GitHub",
    btnManualLogin: "Usar token pessoal manualmente",
    btnManualLoginBack: "Voltar para entrar com GitHub",
    oauthConnectError: "Não foi possível entrar com GitHub. Tente novamente ou use um token pessoal.",
    oauthBackendWakeFailed: "O servidor de autenticação está demorando para iniciar. Aguarde um momento e tente novamente.",
    tokenStep2Title: "Copie o token",
    tokenStep2Desc: "Copie-o logo após criar; o GitHub só o exibe uma vez.",
    tokenStep3Title: "Cole o token abaixo",
    tokenStep3Desc: "Depois, conecte usando o botão abaixo.",
    tokenInputLabel: "Token pessoal",
    tokenInputHint: "Tokens clássicos começam com ghp_.",
    tokenInputPlaceholder: "Cole seu token aqui",
    btnConnectWithToken: "Conectar com token",
    reportProblem: "Reportar problema",

    // -- Header --
    headerFollowers: "seguidores",

    // -- Nav tabs --
    navResults: "Listas",
    navHistory: "Histórico",
    navWhitelist: "Whitelist",

    // -- Result tabs --
    tabAll: "Não Seguidores",
    tabNotFollowingBack: "Não sigo",
    tabMutual: "Mútuos",

    // -- Search --
    searchPlaceholder: "Filtrar por username... (/)",

    // -- List header / labels --
    listLabelUnfollowers: "Não te seguem de volta",
    listLabelMutual: "Seguidores mútuos",
    listLabelNotFollowingBack: "Quem segue você",

    // -- Buttons --
    btnCancel: "Cancelar",
    btnFollowAll: "Seguir todos",
    btnUnfollowAll: "Parar de seguir todos",
    btnShow: "Mostrar",
    btnHide: "Ocultar",

    // -- Empty / success states --
    emptyFiltered: "Nenhum resultado para este filtro.",
    allFollowingBackTitle: "<strong>Tudo certo!</strong>",
    allFollowingBackAll: "<strong>Tudo certo!</strong> Todos que você segue te seguem de volta.",
    allFollowingBackMutual: "<strong>Nenhum seguidor mútuo.</strong>",
    allFollowingBackNotFollowingBack: "<strong>Todos que te seguem, você já segue de volta.</strong>",

    // -- Unfollowable banner --
    unfollowableBanner: "{count} contas não podem ser seguidas automaticamente.",

    // -- History --
    historyTitle: "Histórico",
    historyHint: "30 dias",
    btnClearHistory: "Limpar",
    historyEmpty: "Nenhum evento registrado ainda.",
    historyTimeNow: "agora mesmo",

    // -- Whitelist --
    whitelistTitle: "Whitelist",
    whitelistHint: "Ignorados",
    whitelistEmpty: "Nenhum usuário na whitelist.",

    // -- Modal --
    modalCancel: "Cancelar",
    modalTitleUnfollow: "Deixar de seguir?",
    modalTitleFollow: "Seguir de volta?",
    modalTitleImport: "Importar dados?",
    modalTextUnfollow:
      "Você está prestes a deixar de seguir <strong>{count}</strong> usuário(s) que não te seguem de volta.",
    modalTextFollow: "Você está prestes a seguir <strong>{count}</strong> usuário(s) que te seguem.",
    modalTextResumeFollow: "Você está prestes a seguir <strong>{count}</strong> usuário(s) que te seguem.",
    modalTextResumeUnfollow:
      "Você está prestes a deixar de seguir <strong>{count}</strong> usuário(s) que não te seguem de volta.",
    modalTextImport:
      "Importar <strong>{whitelistCount}</strong> utilizador(es) na whitelist e <strong>{historyCount}</strong> evento(s) de histórico.<br><br>Os dados atuais serão substituídos.",
    modalConfirmUnfollow: "Sim, deixar de seguir",
    modalConfirmFollow: "Sim, seguir",
    modalConfirmImport: "Sim, importar",

    // -- Menu --
    menuOptions: "Opções",
    customizePanel: "Personalizar painel",
    menuRefresh: "Recarregar dados",
    menuExport: "Exportar dados",
    menuImport: "Importar dados",
    importDo: "Importar",
    importFileTitle: "Importar arquivo de backup",
    importFilePick: "Escolher arquivo",
    importFileDragHint: "ou arraste e solte o arquivo .json aqui",
    importFileSelected: "Arquivo selecionado",
    importFileDone: "Importação concluída!",
    importFileSuccessHint: "Os dados foram restaurados. Você pode fechar esta aba e abrir a extensão novamente.",
    importFileClose: "Fechar",
    importFileHint: "Restaura sua whitelist e seu histórico de ações exportados pelo GitHub Unfollowers.",
    importStepFile: "Arquivo",
    importStepConfirm: "Confirmar",
    importStepDone: "Concluído",
    importSuccess: "Dados importados com sucesso.",
    exportSuccess: "Dados exportados com sucesso.",
    menuDev: "Simular erros",
    menuReport: "Reportar problema",
    menuLogout: "Desconectar",
    menuLanguage: "Idioma: {lang}",
    langPickerTitle: "Seleccionar idioma",
    langPickerClose: "Fechar seletor de idioma",
    langPickerSearchPlaceholder: "Buscar idioma...",

    // -- Dev panel --
    devTitle: "Simulação de Erros",
    devDescription: "Selecione um cenário para simular comportamento da API.",
    devClear: "Limpar simulação",
    devHint: "As configurações persistem no armazenamento local.",
    devClose: "Fechar",

    // -- Badges --
    badgeInaccessible: "Inacessível",
    badgeMutual: "Mútuo",
    badgeNew: "Novo",
    badgeWhitelist: "Ignorado",
    badgeFollowed: "Seguiu você",
    badgeNotFollowingBack: "Não segue você",
    badgeUnfollowed: "Deixou de seguir",

    // -- Action buttons on user items --
    actionFollow: "Seguir",
    actionUnfollow: "Parar",
    actionRemove: "Remover",
    actionViewProfile: "Ver perfil",
    actionWhitelistAdd: "Ignorar sempre",
    actionWhitelistRemove: "Remover da whitelist",

    // -- Loading messages --
    loadingProfile: "Obtendo seu perfil...",
    loadingFollowing: "Carregando lista de seguindo...",
    loadingFollowers: "Carregando lista de seguidores...",
    loadingCalculating: "Calculando...",

    // -- Processing --
    processingLabel: "Processando",
    resumingLabel: "Retomando",
    cancelledLabel: "Cancelado ({done}/{total})",
    cancellingLabel: "Cancelando...",

    // -- Connect flow --
    connectChecking: "Verificando...",
    connectWakingBackend: "Acordando servidor...",
    connectErrorNoToken: "Cole seu Personal Access Token acima.",
    connectErrorExpired: "Token inválido ou expirado. Gere um novo token.",
    connectErrorSession:
      "Sessão expirada. Seu token foi removido. Faça login novamente.",
    connectErrorTokenExpired:
      "Token salvo expirou ou foi revogado. Gere um novo.",

    // -- Generic error --
    errorTitle: "Algo deu errado",
    errorRetry: "Tentar novamente",

    // -- Follow / Unfollow errors --
    errorUnfollowInaccessible:
      "Não foi possível deixar de seguir {login}: perfil inacessível.",
    errorRateLimit:
      "Muitas requisições. Aguarde e tente novamente.",
    errorGitHubTemp: "Erro temporário do GitHub. Tente novamente.",
    errorUnfollow: "Erro ao deixar de seguir {login}: {message}",
    errorFollow: "Erro ao seguir {login}: {message}",

    // -- Import errors --
    importErrorFormat: "Formato de ficheiro inválido.",
    importErrorGeneric: "Erro ao importar: {message}",

    // -- HTTP error messages (utils) --
    http400: "Algo foi enviado de forma incorreta. Por favor, tente novamente.",
    http401: "Sua sessão expirou. Por favor, faça login novamente.",
    http403:
      "O GitHub bloqueou esta requisição. Você pode ter atingido o limite de uso ou não tem permissão para este recurso.",
    http404: "Não foi possível encontrar este recurso no GitHub.",
    http422:
      "O GitHub recusou esta operação. Verifique se o perfil é público ou se há alguma restrição.",
    http429:
      "Você fez muitas requisições em pouco tempo. Aguarde alguns minutos e tente novamente.",
    http500:
      "Algo deu errado nos servidores do GitHub. Isso é temporário. Tente novamente em alguns instantes.<br>{statusLink}",
    http502:
      "O GitHub está temporariamente fora do ar. Tente novamente em alguns instantes.<br>{statusLink}",
    http503:
      "O GitHub está temporariamente indisponível, possivelmente em manutenção. Tente novamente em alguns minutos.<br>{statusLink}",
    http504:
      "A conexão com o GitHub demorou demais e foi interrompida. Verifique sua internet e tente novamente.<br>{statusLink}",
    httpUnknown:
      "Ocorreu um erro inesperado no GitHub (HTTP {status}). Tente novamente.",
    httpStatusLink: "Acompanhe o status do GitHub",

    // -- Background worker --
    bgNetworkError: "Falha de rede",

    // -- API errors --
    apiTimeout: "A requisição excedeu o tempo limite. Verifique sua conexão.",
    apiNetworkError: "Sem conexão com a internet. Verifique sua rede.",
  },

  en: {
    manualTokenTitle: "Connect with a personal token",
    tokenStep1Title: "Create a token on GitHub",
    tokenStep1Desc:
      'Required permissions are already selected. Click <strong>Generate token</strong>.',
    btnCreateToken: "Create token on GitHub",
    tokenPageOpened: "GitHub opened in a background tab. Return here to paste the token.",
    tokenPageOpenError: "Could not open the GitHub page. Please try again.",
    btnOAuthConnect: "Continue with GitHub",
    btnManualLogin: "Use a personal access token instead",
    btnManualLoginBack: "Back to GitHub sign-in",
    oauthConnectError: "Could not sign in with GitHub. Try again or use a personal access token.",
    oauthBackendWakeFailed: "The authentication server is taking too long to start. Please wait a moment and try again.",
    tokenStep2Title: "Copy the token",
    tokenStep2Desc: "Copy it right after creating it; GitHub only shows it once.",
    tokenStep3Title: "Paste the token below",
    tokenStep3Desc: "Then connect using the button below.",
    tokenInputLabel: "Personal access token",
    tokenInputHint: "Classic tokens start with ghp_.",
    tokenInputPlaceholder: "Paste your token here",
    btnConnectWithToken: "Connect with token",
    reportProblem: "Report issue",

    headerFollowers: "followers",

    navResults: "Lists",
    navHistory: "History",
    navWhitelist: "Whitelist",

    tabAll: "Non-followers",
    tabNotFollowingBack: "Don't follow",
    tabMutual: "Mutuals",

    searchPlaceholder: "Filter by username... (/)",

    listLabelUnfollowers: "Not following you back",
    listLabelMutual: "Mutual followers",
    listLabelNotFollowingBack: "Who follows you",

    btnCancel: "Cancel",
    btnFollowAll: "Follow all",
    btnUnfollowAll: "Unfollow all",
    btnShow: "Show",
    btnHide: "Hide",

    emptyFiltered: "No results for this filter.",
    allFollowingBackTitle: "<strong>All clear!</strong>",
    allFollowingBackAll:
      "<strong>All clear!</strong> Everyone you follow follows you back.",
    allFollowingBackMutual: "<strong>No mutual followers.</strong>",
    allFollowingBackNotFollowingBack:
      "<strong>You follow back everyone who follows you.</strong>",

    unfollowableBanner:
      "{count} accounts cannot be followed automatically.",

    historyTitle: "History",
    historyHint: "30 days",
    btnClearHistory: "Clear",
    historyEmpty: "No events recorded yet.",
    historyTimeNow: "just now",

    whitelistTitle: "Whitelist",
    whitelistHint: "Ignored",
    whitelistEmpty: "No users in whitelist.",

    modalCancel: "Cancel",
    modalTitleUnfollow: "Unfollow?",
    modalTitleFollow: "Follow back?",
    modalTitleImport: "Import data?",
    modalTextUnfollow:
      "You are about to unfollow <strong>{count}</strong> user(s) who don't follow you back.",
    modalTextFollow:
      "You are about to follow <strong>{count}</strong> user(s) who follow you.",
    modalTextResumeFollow:
      "You are about to follow <strong>{count}</strong> user(s) who follow you.",
    modalTextResumeUnfollow:
      "You are about to unfollow <strong>{count}</strong> user(s) who don't follow you back.",
    modalTextImport:
      "Import <strong>{whitelistCount}</strong> user(s) in whitelist and <strong>{historyCount}</strong> history event(s).<br><br>Current data will be replaced.",
    modalConfirmUnfollow: "Yes, unfollow",
    modalConfirmFollow: "Yes, follow",
    modalConfirmImport: "Yes, import",

    menuOptions: "Options",
    customizePanel: "Customize panel",
    menuRefresh: "Refresh data",
    menuExport: "Export data",
    menuImport: "Import data",
    importDo: "Import",
    importFileTitle: "Import backup file",
    importFilePick: "Choose file",
    importFileDragHint: "or drag and drop the .json file here",
    importFileSelected: "Selected file",
    importFileDone: "Import complete!",
    importFileSuccessHint: "Your data has been restored. You can close this tab and reopen the extension.",
    importFileClose: "Close",
    importFileHint: "Restores your whitelist and action history exported by GitHub Unfollowers.",
    importStepFile: "File",
    importStepConfirm: "Confirm",
    importStepDone: "Done",
    importSuccess: "Data imported successfully.",
    exportSuccess: "Data exported successfully.",
    menuDev: "Simulate errors",
    menuReport: "Report issue",
    menuLogout: "Disconnect",
    menuLanguage: "Language: {lang}",
    langPickerTitle: "Select language",
    langPickerClose: "Close language selector",
    langPickerSearchPlaceholder: "Search language...",

    devTitle: "Error Simulation",
    devDescription: "Select a scenario to simulate API behavior.",
    devClear: "Clear simulation",
    devHint: "Settings persist in local storage.",
    devClose: "Close",

    badgeInaccessible: "Inaccessible",
    badgeMutual: "Mutual",
    badgeNew: "New",
    badgeWhitelist: "Ignored",
    badgeFollowed: "Followed you",
    badgeNotFollowingBack: "Doesn't follow you",
    badgeUnfollowed: "Unfollowed",

    actionFollow: "Follow",
    actionUnfollow: "Unfollow",
    actionRemove: "Remove",
    actionViewProfile: "View profile",
    actionWhitelistAdd: "Always ignore",
    actionWhitelistRemove: "Remove from whitelist",

    loadingProfile: "Fetching your profile...",
    loadingFollowing: "Loading following list...",
    loadingFollowers: "Loading followers list...",
    loadingCalculating: "Calculating...",

    processingLabel: "Processing",
    resumingLabel: "Resuming",
    cancelledLabel: "Cancelled ({done}/{total})",
    cancellingLabel: "Cancelling...",

    connectChecking: "Verifying...",
    connectWakingBackend: "Waking up server...",
    connectErrorNoToken: "Paste your Personal Access Token above.",
    connectErrorExpired: "Invalid or expired token. Generate a new one.",
    connectErrorSession:
      "Session expired. Your token has been removed. Login again.",
    connectErrorTokenExpired:
      "Saved token expired or was revoked. Generate a new one.",

    errorTitle: "Something went wrong",
    errorRetry: "Try again",

    errorUnfollowInaccessible:
      "Could not unfollow {login}: inaccessible profile.",
    errorRateLimit: "Too many requests. Please wait and try again.",
    errorGitHubTemp: "Temporary GitHub error. Please try again.",
    errorUnfollow: "Error unfollowing {login}: {message}",
    errorFollow: "Error following {login}: {message}",

    importErrorFormat: "Invalid file format.",
    importErrorGeneric: "Error importing: {message}",

    http400: "Something was sent incorrectly. Please try again.",
    http401: "Your session expired. Please log in again.",
    http403:
      "GitHub blocked this request. You may have hit a rate limit or lack permission.",
    http404: "Could not find this resource on GitHub.",
    http422:
      "GitHub refused this operation. Check if the profile is public or has restrictions.",
    http429:
      "Too many requests in a short time. Please wait a few minutes and try again.",
    http500:
      "Something went wrong on GitHub's servers. This is temporary. Please try again shortly.<br>{statusLink}",
    http502:
      "GitHub is temporarily down. Please try again shortly.<br>{statusLink}",
    http503:
      "GitHub is temporarily unavailable, possibly under maintenance. Try again in a few minutes.<br>{statusLink}",
    http504:
      "The connection to GitHub timed out. Check your internet and try again.<br>{statusLink}",
    httpUnknown:
      "An unexpected GitHub error occurred (HTTP {status}). Please try again.",
    httpStatusLink: "Check GitHub status",

    bgNetworkError: "Network error",

    apiTimeout: "The request timed out. Check your connection.",
    apiNetworkError: "No internet connection. Check your network.",
  }
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/** @type {string} */
let currentLocale = DEFAULT;

// ---------------------------------------------------------------------------
// Interpolation helper
// ---------------------------------------------------------------------------

/**
 * @param {string} str
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
function interpolate(str, params) {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (_, key) =>
    params[key] != null ? String(params[key]) : `{${key}}`,
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Retorna string traduzida para a locale atual.
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(key, params) {
  const locale = TRANSLATIONS[currentLocale];
  if (locale && key in locale) {
    return interpolate(locale[key], params);
  }
  const fallback = TRANSLATIONS[DEFAULT];
  if (fallback && key in fallback) {
    return interpolate(fallback[key], params);
  }
  return `[${key}]`;
}

/**
 * Igual a t(), mas retorna string adequada para innerHTML (contém HTML).
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function tHtml(key, params) {
  return t(key, params);
}

/** @returns {string} */
export function getLocale() {
  return currentLocale;
}

/** @returns {string} locale adequado para Intl (ex: "pt-BR", "zh-CN") */
export function getIntlLocale() {
  return LOCALE_MAP[currentLocale] || "en";
}

/**
 * Alterna para locale e persiste.
 * @param {string} locale
 */
export async function setLocale(locale) {
  if (!SUPPORTED_LOCALES.includes(locale)) return;
  currentLocale = locale;
  await setStorage(LOCALE_KEY, locale);
  applyI18nToDOM();
  document.documentElement.lang = LOCALE_MAP[currentLocale] || "en";
}

/**
 * Detecta locale preferida: storage > navigator > default.
 * @returns {Promise<string>}
 */
export async function initI18n() {
  const saved = await getStorage(LOCALE_KEY);
  if (saved && SUPPORTED_LOCALES.includes(saved)) {
    currentLocale = saved;
  } else {
    const browserLang = (navigator.language || "").slice(0, 2).toLowerCase();
    currentLocale = SUPPORTED_LOCALES.includes(browserLang) ? browserLang : DEFAULT;
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = LOCALE_MAP[currentLocale] || "en";
  }
  return currentLocale;
}

// ---------------------------------------------------------------------------
// DOM scanner: aplica traduções a elementos estáticos no HTML
// ---------------------------------------------------------------------------

/**
 * Varre o DOM por atributos data-i18n e aplica as traduções.
 * - data-i18n → element.textContent (ou innerHTML se contiver HTML)
 * - data-i18n-placeholder → element.placeholder
 * - data-i18n-title → element.title
 * - data-i18n-aria-label → element.ariaLabel
 */
export function applyI18nToDOM() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (!key) return;
    const text = t(key);
    if (el.getAttribute("data-i18n-html") === "true" || /<[^>]+>/.test(text)) {
      el.innerHTML = text;
    } else {
      el.textContent = text;
    }
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.placeholder = t(key);
  });

  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.title = t(key);
  });

  document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria-label");
    if (key) el.setAttribute("aria-label", t(key));
  });

  document.querySelectorAll("[data-i18n-value]").forEach((el) => {
    const key = el.getAttribute("data-i18n-value");
    if (key) el.value = t(key);
  });
}
