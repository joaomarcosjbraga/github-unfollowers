/** Persistência e aplicação das cenas personalizáveis do header. */

import { getStorage, setStorage } from "./storage.js";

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
