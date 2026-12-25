/**
 * @typedef {HTMLElement & {
 *   href: string,
 *   src: string,
 *   value: string,
 *   disabled: boolean,
 *   checked: boolean,
 *   dataset: DOMStringMap,
 *   alt: string,
 *   name: string,
 *   open: boolean,
 * }} AppElement
 */

/** @param {string} id @returns {AppElement} */
export function $(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Required DOM element not found: ${id}`);
  return /** @type {AppElement} */ (element);
}
