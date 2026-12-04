window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.__squareInstallPrompt = event;
  window.dispatchEvent(new Event("square:install-prompt-available"));
});

window.addEventListener("appinstalled", () => {
  window.__squareInstallPrompt = null;
});

window.__squareInstallPromptCaptureReady = true;
