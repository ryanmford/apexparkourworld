import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function detectIOSBrowserState(
  rawUserAgent: string,
  isStandalone = false,
  options?: { platform?: string; maxTouchPoints?: number },
): { isIOS: boolean; isIOSNonSafari: boolean } {
  const ua = (rawUserAgent || "").toLowerCase();
  const platform = (options?.platform || "").toLowerCase();
  const maxTouchPoints = options?.maxTouchPoints ?? 0;
  const isIPadOSDesktopUA =
    maxTouchPoints > 1 && (platform === "macintel" || /macintosh|mac os x/.test(ua));
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOSDesktopUA;
  if (!isIOS || isStandalone) {
    return { isIOS, isIOSNonSafari: false };
  }
  const isEmbeddedOrAltBrowser =
    /crios|fxios|edgios|opios|fban|fbav|instagram|line\/|twitter|micromessenger|tiktok|skool|gsa\/|duckduckgo|wv\)/.test(
      ua,
    ) || !/safari/.test(ua);
  return { isIOS, isIOSNonSafari: isEmbeddedOrAltBrowser };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isIOSNonSafari, setIsIOSNonSafari] = useState(false);

  useEffect(() => {
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    const iosStandalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (iosStandalone) {
      document.documentElement.dataset.iosPwa = "true";
    }
    const isStandalone = Boolean(mq?.matches) || iosStandalone;
    setIsInstalled(isStandalone);

    const detected = detectIOSBrowserState(window.navigator.userAgent, isStandalone, {
      platform: window.navigator.platform,
      maxTouchPoints: window.navigator.maxTouchPoints,
    });
    setIsIOS(detected.isIOS);
    setIsIOSNonSafari(detected.isIOSNonSafari);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const handleStandaloneChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        if (detected.isIOS) {
          document.documentElement.dataset.iosPwa = "true";
        }
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    if (mq) {
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", handleStandaloneChange);
      } else if (typeof mq.addListener === "function") {
        mq.addListener(handleStandaloneChange);
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (mq) {
        if (typeof mq.removeEventListener === "function") {
          mq.removeEventListener("change", handleStandaloneChange);
        } else if (typeof mq.removeListener === "function") {
          mq.removeListener(handleStandaloneChange);
        }
      }
    };
  }, []);

  const install = async () => {
    const promptEvent = deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setDeferredPrompt((curr) => (curr === promptEvent ? null : curr));
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isIOSNonSafari,
    install,
  };
}
