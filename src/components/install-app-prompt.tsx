"use client";

import React, { useEffect, useState } from "react";
import { Download, X, Smartphone, Share } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    // Register minimal SW so Android/Chrome enables native app install
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    // Hide automatically when already running as an installed standalone app
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));

    if (sessionStorage.getItem("xover_install_dismissed") === "1") {
      setDismissed(true);
    } else {
      setDismissed(false);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (sessionStorage.getItem("xover_install_dismissed") !== "1") {
        setDismissed(false);
      }
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowHelp(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isInstalled || dismissed) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowHelp((v) => !v);
  };

  const handleDismiss = () => {
    setDismissed(true);
    setShowHelp(false);
    try {
      sessionStorage.setItem("xover_install_dismissed", "1");
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 no-print max-w-[calc(100vw-2rem)]">
      {showHelp && (
        <div className="w-64 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl text-xs text-slate-700 space-y-2">
          <div className="flex items-center justify-between font-bold text-[#0f2042]">
            <span className="flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5 text-blue-700" />
              Install XOVER App
            </span>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Close install instructions"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {isIos ? (
            <p className="leading-relaxed">
              Tap the <Share className="inline h-3.5 w-3.5 text-blue-700 mx-0.5" />{" "}
              <strong>Share</strong> button in Safari, then choose{" "}
              <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
            </p>
          ) : (
            <p className="leading-relaxed">
              Open your browser menu (<strong>⋮</strong>) and tap{" "}
              <strong>&ldquo;Install app&rdquo;</strong> or{" "}
              <strong>&ldquo;Add to Home screen&rdquo;</strong> for instant Android/desktop access.
            </p>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 rounded-full bg-[#0f2042] text-white shadow-lg border border-white/15 pl-3.5 pr-1.5 py-1.5">
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex items-center gap-2 text-xs font-semibold hover:text-blue-200 transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-blue-300" />
          <span>Download App</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="ml-1 rounded-full p-1 text-blue-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          aria-label="Dismiss download prompt"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
