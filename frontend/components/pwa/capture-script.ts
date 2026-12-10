/**
 * Runs inline before hydration: Chrome can offer installation before React is ready, so the
 * event is kept on `window` for useInstall to pick up.
 */
export const CAPTURE_INSTALL_PROMPT = `
addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  window.__installPrompt = e;
  dispatchEvent(new Event("installchange"));
});
addEventListener("appinstalled", function () {
  window.__installPrompt = null;
  dispatchEvent(new Event("installchange"));
});`;
