/**
 * Módulo de tema claro/escuro.
 * Salva a preferência do usuário no storage e aplica ao <html>.
 */

import { getStorage, setStorage } from "./storage.js";

const STORAGE_KEY = "theme_v1";
const CUSTOMIZATION_KEY = "customization_v1";

export const CUSTOM_SCENES = [
  { id: "classic", label: "Bela da noite" },
  { id: "desert", label: "Deserto" },
  { id: "desert2", label: "Deserto 2" },
  { id: "fish", label: "Peixes" },
  { id: "cable", label: "Teleférico" },
];

export const DEFAULT_CUSTOMIZATION = {
  scene: "cable",
};

export async function loadCustomization() {
  const saved = await getStorage(CUSTOMIZATION_KEY);
  if (!saved || typeof saved !== "object") return { ...DEFAULT_CUSTOMIZATION };
  return {
    scene: CUSTOM_SCENES.some((item) => item.id === saved.scene) ? saved.scene : DEFAULT_CUSTOMIZATION.scene,
  };
}

export async function saveCustomization(customization) {
  await setStorage(CUSTOMIZATION_KEY, customization);
  applyCustomization(customization);
}

export function applyCustomization(customization) {
  document.documentElement.setAttribute("data-scene", customization.scene || DEFAULT_CUSTOMIZATION.scene);
}

/** @returns {Promise<"dark"|"light">} */
async function loadTheme() {
  const saved = await getStorage(STORAGE_KEY);
  if (saved === "light" || saved === "dark") return saved;
  // Respeita a preferência do sistema como padrão
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** @param {"dark"|"light"} theme */
export async function saveTheme(theme) {
  await setStorage(STORAGE_KEY, theme);
}

/** @param {"dark"|"light"} theme */
export function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

export async function initTheme() {
  const theme = await loadTheme();
  applyTheme(theme);
  return theme;
}

/** @param {"dark"|"light"} current */
export function toggleTheme(current) {
  return current === "dark" ? "light" : "dark";
}
