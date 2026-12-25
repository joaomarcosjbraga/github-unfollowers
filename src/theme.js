/** Persistência e aplicação das cenas personalizáveis do header. */

import { getStorage } from "./storage.js";

export const CUSTOMIZATION_STORAGE_KEY = "customization_v1";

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

/** @typedef {{scene?: string}} Customization */

export async function loadCustomization() {
  const saved = await getStorage(CUSTOMIZATION_STORAGE_KEY);
  if (!saved || typeof saved !== "object") return { ...DEFAULT_CUSTOMIZATION };
  return {
    scene: CUSTOM_SCENES.some((item) => item.id === saved.scene) ? saved.scene : DEFAULT_CUSTOMIZATION.scene,
  };
}

/** @param {Customization} customization */
export function applyCustomization(customization) {
  document.documentElement.setAttribute("data-scene", customization.scene || DEFAULT_CUSTOMIZATION.scene);
}
