/**
 * 3ENG.s — project files are shared between people, so the `properties` of a
 * component are untrusted. They are assigned as JS properties on a live
 * element: without this check `{ "innerHTML": "<img onerror=…>" }` in a shared
 * project would run in the viewer's session.
 */
const BLOCKED = new Set([
  'innerhtml', 'outerhtml', 'innertext', 'outertext', 'textcontent', 'nodevalue',
  'srcdoc', 'style', 'classname', 'id', 'slot', 'constructor', 'prototype',
  'shadowroot', 'renderroot', 'nonce',
]);

export function isSafeElementProp(key: string): boolean {
  return !key.startsWith('__') && !BLOCKED.has(key.toLowerCase());
}
