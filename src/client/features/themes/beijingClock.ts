/** China Standard Time is UTC+08:00, independent of the device timezone. */
export function beijingClockTime(epoch: number) {
  const date = new Date(epoch + 8 * 60 * 60 * 1000);
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = date.getUTCSeconds();
  return {
    hour: (hours % 12) * 30 + minutes / 2 + seconds / 120,
    minute: minutes * 6 + seconds / 10,
    second: seconds * 6,
    label: [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":")
  };
}

interface ClockScheduler {
  now: () => number;
  set: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clear: (timer: ReturnType<typeof setTimeout>) => void;
}
export function createBeijingClock(update: (time: ReturnType<typeof beijingClockTime>) => void, scheduler: ClockScheduler = {
  now: Date.now, set: (callback, delay) => setTimeout(callback, delay), clear: timer => clearTimeout(timer)
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = false;
  const tick = () => {
    if (!active) return;
    const now = scheduler.now();
    update(beijingClockTime(now));
    timer = scheduler.set(tick, 1000 - now % 1000);
  };
  const setActive = (next: boolean) => {
    if (timer !== undefined) scheduler.clear(timer);
    timer = undefined;
    active = next;
    if (active) tick();
  };
  return { setActive, dispose: () => setActive(false) };
}
