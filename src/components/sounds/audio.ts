const SILENT =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

let audio: HTMLAudioElement | null = null;
let op = 0;

export type PlayStatus = "ok" | "blocked" | "cancelled" | "error";

function element() {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "true");
  }
  return audio;
}

export function unlockAudio() {
  const mine = ++op;
  const node = element();
  node.src = SILENT;
  void node
    .play()
    ?.then(() => {
      if (op === mine) node.pause();
    })
    .catch(() => {});
}

export function stopAudio() {
  op += 1;
  audio?.pause();
}

function waitFor(node: HTMLAudioElement, event: string, ms: number, mine: number) {
  return new Promise<void>((resolve, reject) => {
    if (op !== mine) {
      reject(new Error("cancelled"));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, ms);
    const on = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("media"));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      node.removeEventListener(event, on);
      node.removeEventListener("error", onErr);
    };
    node.addEventListener(event, on);
    node.addEventListener("error", onErr);
  });
}

export async function playFive(
  clipId: string,
  hooks?: { onStarted?: () => void; onProgress?: (left: number) => void },
): Promise<PlayStatus> {
  const mine = ++op;
  const node = element();
  node.pause();
  node.src = `/api/audio/${clipId}`;
  node.load();
  try {
    if (node.readyState < 2) await waitFor(node, "canplay", 12000, mine);
  } catch {
    return op === mine ? "error" : "cancelled";
  }
  if (op !== mine) return "cancelled";
  try {
    await node.play();
  } catch (err) {
    if (op !== mine) return "cancelled";
    if (err instanceof DOMException && err.name === "NotAllowedError") return "blocked";
    return "error";
  }
  if (op !== mine) return "cancelled";
  hooks?.onStarted?.();
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      if (op !== mine) return resolve();
      const left = Math.max(0, 5 - (performance.now() - started) / 1000);
      hooks?.onProgress?.(left);
      if (left <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  if (op !== mine) return "cancelled";
  node.pause();
  hooks?.onProgress?.(0);
  return "ok";
}
