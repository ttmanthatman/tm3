const scene = document.querySelector('#scene');
const wallpaper = document.querySelector('#wallpaper');
const motionButton = document.querySelector('#motion');
const messagesButton = document.querySelector('#messages');
const status = document.querySelector('#motion-status');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let motionEnabled = true;
let visible = true;
let suspended = false;

function syncMotion() {
  const paused = !motionEnabled || !visible || suspended || document.hidden || reducedMotion.matches;
  scene.dataset.paused = String(paused);
  status.textContent = reducedMotion.matches ? '跟随系统设置：减少动态' : motionEnabled ? '微动已开启' : '微动已暂停';
}
function chooseFormat(format) {
  scene.dataset.format = format;
  wallpaper.src = `assets/home-${format}.png`;
  document.querySelectorAll('[data-format]').forEach(button => {
    if (button.tagName === 'BUTTON') button.setAttribute('aria-pressed', String(button.dataset.format === format));
  });
}
const events = new AbortController();
const listen = (target, name, handler) => target.addEventListener(name, handler, { signal: events.signal });
document.querySelectorAll('button[data-format]').forEach(button => listen(button, 'click', () => chooseFormat(button.dataset.format)));
listen(motionButton, 'click', () => {
  motionEnabled = !motionEnabled;
  motionButton.setAttribute('aria-pressed', String(motionEnabled));
  motionButton.textContent = `微动：${motionEnabled ? '开' : '关'}`;
  syncMotion();
});
listen(messagesButton, 'click', () => {
  const hidden = scene.dataset.messages !== 'hidden';
  scene.dataset.messages = hidden ? 'hidden' : 'visible';
  messagesButton.setAttribute('aria-pressed', String(!hidden));
  messagesButton.textContent = `聊天消息：${hidden ? '隐藏' : '显示'}`;
});
listen(document, 'visibilitychange', syncMotion);
listen(reducedMotion, 'change', syncMotion);
const observer = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; syncMotion(); });
observer.observe(scene);
listen(window, 'pagehide', event => {
  suspended = true;
  syncMotion();
  observer.disconnect();
  if (!event.persisted) events.abort();
});
listen(window, 'pageshow', () => { suspended = false; observer.observe(scene); syncMotion(); });
chooseFormat(window.innerWidth <= 600 ? 'portrait' : 'landscape');
syncMotion();
