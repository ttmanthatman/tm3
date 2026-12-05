import { nextTick, onBeforeUnmount, ref } from "vue";
import type { MessageDTO, MessageEffect } from "@shared/types";
import { clamp } from "./effectShared";
import { createEffectClock, EFFECT_MAX_DPR } from "./effectRendering";
import { useEffectActivity } from "./useEffectActivity";

type RainDrop = {
  x: number; y: number; length: number; speed: number; depth: number;
  impact: number; rippleAge: number; rippleX: number; rippleY: number;
};

// Motion blur is faint at the tail and brightest at the falling tip.
// The texture is made once, then scaled for three distances from the viewer.
function rainStreak() {
  const sprite = document.createElement("canvas");
  sprite.width = 18;
  sprite.height = 64;
  const ctx = sprite.getContext("2d")!;
  const light = ctx.createLinearGradient(0, 0, 0, 64);
  light.addColorStop(0, "rgba(194,212,220,0)");
  light.addColorStop(.68, "rgba(113,144,155,.48)");
  light.addColorStop(.91, "rgba(239,250,252,.86)");
  light.addColorStop(1, "rgba(71,91,105,.55)");
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.quadraticCurveTo(7, 48, 3.4, 63);
  ctx.quadraticCurveTo(.5, 65, 1, 60);
  ctx.closePath();
  ctx.fill();
  return sprite;
}

interface UseRainEffectOptions {
  messageEffect: (message: MessageDTO) => MessageEffect | null;
  enabled?: () => boolean;
}

export function useRainEffect(options: UseRainEffectOptions) {
  const rainCanvas = ref<HTMLCanvasElement | null>(null);
  const rainActive = ref(false);
  let rainAnimationFrame: number | undefined;
  let rainUntil = 0;
  let rainDrops: RainDrop[] = [];
  const clock = createEffectClock();
  let resizeObserver: ResizeObserver | undefined;
  let sizeDirty = true;
  let streak: HTMLCanvasElement | undefined;
  let width = 1;
  let height = 1;
  const invalidateSize = () => { sizeDirty = true; };
  const rainDurationMs = 15_000;
  const playedRainEffectIds = new Set<number>();

  function triggerOneShotMessageEffects(message: MessageDTO) {
    if (options.messageEffect(message) === "rain") void startRainForMessage(message.id);
  }

  function hydratePlayedRainEffectIds() {
    playedRainEffectIds.clear();
    for (const id of readPlayedRainEffectIds()) playedRainEffectIds.add(id);
  }

  function readPlayedRainEffectIds() {
    try {
      return JSON.parse(localStorage.getItem("team-chat-played-rain-effects") || "[]")
        .map((value: unknown) => Number(value))
        .filter((value: number) => Number.isFinite(value) && value > 0)
        .slice(-180);
    } catch {
      return [];
    }
  }

  function persistPlayedRainEffectIds() {
    try {
      localStorage.setItem("team-chat-played-rain-effects", JSON.stringify([...playedRainEffectIds].slice(-180)));
    } catch {
      // Private browsing or quota limits should not block chat effects.
    }
  }

  async function startRainForMessage(messageId: number) {
    if (messageId <= 0 || playedRainEffectIds.has(messageId)) return;
    playedRainEffectIds.add(messageId);
    persistPlayedRainEffectIds();
    if (!activity.active.value || rainActive.value) return;
    rainActive.value = true;
    rainUntil = performance.now() + rainDurationMs;
    await nextTick();
    const canvas = rainCanvas.value;
    if (!canvas || !activity.active.value || !rainActive.value) {
      stopRainEffect();
      return;
    }
    sizeDirty = true;
    resizeObserver = new ResizeObserver(invalidateSize);
    resizeObserver.observe(canvas);
    window.addEventListener("resize", invalidateSize, { passive: true });
    clock.reset();
    rainDrops = [];
    rainAnimationFrame = requestAnimationFrame(drawRainFrame);
  }

  function stopRainEffect() {
    if (rainAnimationFrame) window.cancelAnimationFrame(rainAnimationFrame);
    rainAnimationFrame = undefined;
    rainActive.value = false;
    rainUntil = 0;
    streak = undefined;
    rainDrops = [];
    clock.reset();
    resizeObserver?.disconnect();
    resizeObserver = undefined;
    window.removeEventListener("resize", invalidateSize);
    const canvas = rainCanvas.value;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawRainFrame(now: number) {
    const canvas = rainCanvas.value;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !activity.active.value || now >= rainUntil) {
      stopRainEffect();
      return;
    }
    const dt = clock.advance(now);
    if (dt === null) { rainAnimationFrame = requestAnimationFrame(drawRainFrame); return; }
    const dpr = Math.min(EFFECT_MAX_DPR, window.devicePixelRatio || 1);
    if (sizeDirty) {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      sizeDirty = false;
    }
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      rainDrops = [];
    }
    if (!rainDrops.length) rainDrops = makeRainDrops(width, height);
    const remaining = clamp((rainUntil - now) / rainDurationMs, 0, 1);
    context.clearRect(0, 0, width, height);
    const fade = Math.min(1, remaining * 5, (1 - remaining) * 18);
    const texture = streak ??= rainStreak();
    const wind = .23 + .035 * Math.sin(now * .0008);
    for (const drop of rainDrops) {
      const travel = drop.speed * dt;
      drop.y += travel;
      drop.x -= travel * wind;
      if (drop.y >= drop.impact) {
        drop.rippleAge = 0;
        drop.rippleX = drop.x;
        drop.rippleY = drop.impact;
        drop.y = -drop.length;
        drop.x = Math.random() * (width + 32);
      }
      if (drop.x < -16) drop.x += width + 32;
      const trailWidth = drop.length * wind + 2;
      context.globalAlpha = fade * (.36 + drop.depth * .54);
      context.drawImage(texture, drop.x, drop.y - drop.length, trailWidth, drop.length);
      if (drop.depth > .55 && drop.rippleAge < .32) {
        drop.rippleAge += dt;
        const t = Math.min(1, drop.rippleAge / .32);
        const radius = 1 + 10 * drop.depth * t;
        context.globalAlpha = fade * (1 - t) * .48;
        context.strokeStyle = "#819aa6";
        context.lineWidth = .8;
        context.beginPath();
        context.ellipse(drop.rippleX, drop.rippleY, radius, radius * .24, 0, 0, Math.PI * 2);
        context.stroke();
      }
    }
    context.globalAlpha = 1;
    rainAnimationFrame = requestAnimationFrame(drawRainFrame);
  }

  function makeRainDrops(width: number, height: number): RainDrop[] {
    const count = Math.min(144, Math.max(64, Math.floor((width * height) / 5000)));
    return Array.from({ length: count }, () => {
      const depth = Math.random();
      const impact = height * (.72 + depth * .28);
      return {
        depth, impact, x: Math.random() * width, y: Math.random() * impact,
        length: 10 + depth * depth * 36, speed: 440 + depth * 920,
        rippleAge: 1, rippleX: 0, rippleY: 0
      };
    });
  }

  const activity = useEffectActivity({ enabled: options.enabled, onChange: (active) => { if (!active) stopRainEffect(); } });
  onBeforeUnmount(() => stopRainEffect());

  return {
    rainCanvas,
    rainActive,
    hydratePlayedRainEffectIds,
    stopRainEffect,
    triggerOneShotMessageEffects
  };
}
