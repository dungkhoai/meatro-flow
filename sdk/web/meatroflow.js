/**
 * Meatro Flow SDK for the web (no dependencies; works with React, Vue, Svelte, Angular and plain DOM).
 *
 * Convention: the root element of every screen has the id `screen_<name>`, and every element that navigates has its own id
 * (btn_, tab_, cell_, menu_, link_, card_, fab_, input_). Maestro web reads an element's id in this order:
 * HTML `id` attribute, then aria-label, name, title, for, and finally data-testid. That is why the SDK sets the
 * `id` attribute (plus data-testid for other test tools). If an element already has its own `id`, wrap it in another tag.
 *
 *   // React
 *   <main {...mflowScreen('checkout', { loading })}>
 *     <button {...mflowAction('btn_pay')} onClick={pay}>Place order</button>
 *   </main>
 *   // Vue
 *   <main v-bind="mflowScreen('checkout')"> <button v-bind="mflowAction('btn_pay')">…</button> </main>
 *   // Plain DOM
 *   tagScreen(document.querySelector('#app main'), 'checkout')
 */

export const SCREEN_PREFIX = 'screen_';
export const LOADING_SUFFIX = '__loading';
export const SEED_ARG = 'mflow_seed';
const STORE = 'mflow_args';
const SEEDED = 'mflow_seeded';

export const screenTag = (name) => SCREEN_PREFIX + name;

const attrs = (id) => ({ id, 'data-testid': id });

/**
 * Attributes for a screen's root element. If the screen gets data from an API, pass `loading`: while loading the id is
 * screen_<name>__loading, so Maestro waits for the data before it considers the screen reached (and captures it).
 */
export const mflowScreen = (name, { loading = false } = {}) => attrs(screenTag(name) + (loading ? LOADING_SUFFIX : ''));

/** Attributes for an element that navigates (button, tab, list item...) or the `ready` element of a state. */
export const mflowAction = (id) => attrs(id);

/** Plain DOM: attach the id to an existing element. */
export function tagScreen(el, name, { loading = false } = {}) {
  if (el) for (const [k, v] of Object.entries(mflowScreen(name, { loading }))) el.setAttribute(k, v);
  return el;
}
export function tagAction(el, id) {
  if (el) for (const [k, v] of Object.entries(mflowAction(id))) el.setAttribute(k, v);
  return el;
}

// ---- arguments when the page opens ----
// Maestro web does not pass launch arguments to the page, so mflow sends seeds and app.launchArgs through the URL query
// (?mflow=1&mflow_seed=login,cart_has_item&api=...). Once read they are kept in sessionStorage, so later pages
// (the router changes the URL, openLink to a deep link) still see them. Maestro's clearState clears sessionStorage per origin.

function readArgs() {
  let stored = {};
  try { stored = JSON.parse(sessionStorage.getItem(STORE) ?? '{}') ?? {}; } catch { /* no sessionStorage */ }
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  // Only accept a query added by mflow (marked mflow=1), never the app's own query.
  if (q?.get('mflow') === '1') {
    stored = Object.fromEntries([...q.entries()].filter(([k]) => k !== 'mflow'));
    try { sessionStorage.setItem(STORE, JSON.stringify(stored)); } catch { /* ignore */ }
  }
  return stored;
}

/** Argument passed by mflow when it opens the page (app.launchArgs in screens.yaml), e.g. arg('api') → mock server URL. */
export const arg = (key) => readArgs()[key] ?? null;

export const API_ARG = 'api';

/**
 * API address: while mflow captures (app.mock in screens.yaml) the mock server http://localhost:<port>/_mflow/<sets>,
 * normally `fallback`. Read on every call (cheap), so you can use it where the fetch URL is built:
 *   fetch(`${apiBase('/api')}/orders`)
 */
export function apiBase(fallback) {
  const v = arg(API_ARG);
  if (!v) return fallback;
  return String(fallback).endsWith('/') && !v.endsWith('/') ? v + '/' : v;
}

/** Names of the requested seeds (`seed: true` subflows in screens.yaml). */
export const seeds = () => String(readArgs()[SEED_ARG] ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/**
 * Load test data instead of tapping through the UI. Call once at startup of a dev/staging build, BEFORE rendering the app:
 *
 *   if (import.meta.env.DEV) await seed(async (name) => {
 *     if (name === 'login') await session.signInTestUser();
 *     if (name === 'cart_has_item') await cart.add('DEMO-001');
 *   });
 *   createRoot(el).render(<App />);
 *
 * Each seed runs once per browser session (reloading does not seed again). Returns the seeds that ran.
 */
export async function seed(run) {
  let done = [];
  try { done = JSON.parse(sessionStorage.getItem(SEEDED) ?? '[]'); } catch { /* ignore */ }
  const todo = seeds().filter((s) => !done.includes(s));
  for (const name of todo) await run(name);
  try { sessionStorage.setItem(SEEDED, JSON.stringify([...done, ...todo])); } catch { /* ignore */ }
  return todo;
}
