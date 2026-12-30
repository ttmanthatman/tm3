(function () {
  let failed = false;
  function showFailure() {
    if (!failed) return;
    const status = document.getElementById("app-resource-status");
    const retry = document.getElementById("app-resource-retry");
    if (!status || !retry) return;
    retry.onclick = function () { window.location.reload(); };
    status.hidden = false;
  }

  function resourceError(event) {
    const target = event.target;
    if (!(event instanceof ErrorEvent) && !(target instanceof HTMLScriptElement) && !(target instanceof HTMLLinkElement && target.rel === "stylesheet")) return;
    failed = true;
    showFailure();
  }
  window.addEventListener("error", resourceError, true);
  document.addEventListener("readystatechange", showFailure);
  window.addEventListener("team-chat:mounted", function () {
    window.removeEventListener("error", resourceError, true);
    document.removeEventListener("readystatechange", showFailure);
  }, { once: true });
})();
