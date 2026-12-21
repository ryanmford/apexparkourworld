const copyTextViaExecCommandSync = (text: string): boolean => {
  if (typeof document === "undefined" || !text) return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
};

/**
 * Shared clipboard copy helper with off-screen textarea fallback for restricted/iOS contexts.
 * Pass `{ syncFirst: true }` when copying right before opening an external tab (`<a target="_blank">`)
 * so iOS Safari/WebViews execute the synchronous copy while the page still holds user-gesture focus.
 */
export const copyTextWithFallback = async (
  text: string,
  options?: { syncFirst?: boolean },
): Promise<boolean> => {
  if (!text) return false;
  if (options?.syncFirst) {
    const syncOk = copyTextViaExecCommandSync(text);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Synchronous copy already executed while tab held user-gesture focus
    }
    return syncOk;
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy execCommand copy
  }
  return copyTextViaExecCommandSync(text);
};

export type ShareOrCopyResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Uses the native Web Share API when available on touch/mobile browsers, falling back
 * to copyTextWithFallback on desktop or when navigator.share is unsupported.
 */
export async function shareOrCopyUrl(payload: {
  title: string;
  text?: string;
  url: string;
}): Promise<ShareOrCopyResult> {
  const isCoarsePointer =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  if (
    isCoarsePointer &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to clipboard copy if native share fails for non-cancellation reasons
    }
  }

  const copied = await copyTextWithFallback(payload.url);
  return copied ? "copied" : "failed";
}
