// Authentication UI regression checks without a browser or live patient data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const elements = new Map();
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    value: selector === '#device' ? 'PB01' : '', textContent: '', hidden: selector === '#logout',
    open: selector === '#settings-dialog', disabled: false, handlers: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    click() { if (!this.disabled) return this.handlers.click?.(); },
    setAttribute() {}, showModal() { this.open = true; }, close() { this.open = false; },
    replaceChildren() {}
  });
  return elements.get(selector);
}
let answer, reloaded = 0;
let releaseInitial;
const initial = new Promise(resolve => { releaseInitial = resolve; });
let first = true;
const context = vm.createContext({
  document: {
    querySelector: element, querySelectorAll: () => [], visibilityState: 'visible',
    addEventListener() {}
  },
  location: { hash: '', reload() { reloaded++; } }, history: { replaceState() {} },
  window: { addEventListener() {} },
  setInterval() {}, setTimeout, clearTimeout, AbortController, URLSearchParams,
  fetch: async (url, options) => {
    if (first) { first = false; return initial; }
    if (url === '/auth/login') {
      assert.deepEqual(JSON.parse(options.body), {username:'FAMILY01', password:'test-password'});
      return answer;
    }
    return { ok: true, json: async () => [] };
  }
});
vm.runInContext(await readFile('gateway/static/dashboard.js', 'utf8'), context);
const response = (status, data) => ({ ok: status === 200, status, json: async () => data });
async function login(status) {
  answer = response(status, {});
  element('#username').value = 'FAMILY01';
  element('#password').value = 'test-password';
  await element('#login-form').handlers.submit({preventDefault() {}});
}
releaseInitial(response(401, {error:'authentication required'}));
await new Promise(resolve => setImmediate(resolve));
await login(401);
assert.match(element('#login-result').textContent, /Sai tài khoản/);
assert.equal(element('#password').value, '');
assert.equal(reloaded, 0);
await login(200);
assert.equal(reloaded, 1);
await element('#logout').click();
assert.equal(reloaded, 2);
console.log('UI_AUTH_PASS');
