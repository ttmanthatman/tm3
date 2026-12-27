(function () {
  let failed = false;
  let mounted = false;
  let slow = false;
  function render() {
    const status = document.getElementById("app-resource-status");
    const message = document.getElementById("app-resource-message");
    const retry = document.getElementById("app-resource-retry");
    if (!status || !message || !retry) return;
    retry.onclick = function () { window.location.reload(); };
    status.hidden = mounted && !failed;
    if (status.hidden) return;
    if (failed) {
      message.textContent = "聊天室资源没有加载完成，请检查网络后重新加载。";
      status.setAttribute("role", "alert");
    } else if (slow) message.textContent = "网络较慢，仍在下载聊天室…";
    retry.hidden = !failed && !slow;
    if (mounted) status.setAttribute("data-mounted", "");
  }
  const timer = window.setTimeout(function () { slow = true; render(); }, 15000);
  function resourceError(event) {
    const target = event.target;
    if (!(event instanceof ErrorEvent) && !(target instanceof HTMLScriptElement) && !(target instanceof HTMLLinkElement && target.rel === "stylesheet")) return;
    failed = true;
    window.clearTimeout(timer);
    render();
  }
  window.addEventListener("error", resourceError, true);
  document.addEventListener("readystatechange", render);
  window.addEventListener("team-chat:mounted", function () {
    mounted = true;
    window.clearTimeout(timer);
    window.removeEventListener("error", resourceError, true);
    document.removeEventListener("readystatechange", render);
    render();
  }, { once: true });
  window.addEventListener("online", function () {
    if (!mounted) { slow = true; render(); }
  });
})();
