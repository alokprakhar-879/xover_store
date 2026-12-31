"use client";

import React, { useEffect, useState } from "react";
import { Download, X, Smartphone, Share, Monitor } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type DeviceType = "android" | "ios" | "desktop";

export function InstallAppPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [device, setDevice] = useState<DeviceType>("desktop");
  const [inAppBrowser, setInAppBrowser] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) setDevice("ios");
    else if (/android/.test(ua)) setDevice("android");
    else setDevice("desktop");

    setInAppBrowser(/wv|fbav|fban|instagram|whatsapp|line|snapchat/.test(ua));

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
        <div className="w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl text-xs text-slate-700 space-y-2.5">
          <div className="flex items-center justify-between gap-2 font-bold text-[#0f2042]">
            <div className="flex items-center gap-2 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png?v=2"
                alt="XOVER App Icon"
                className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-contain shrink-0"
              />
              <span className="flex items-center gap-1 truncate">
                {device === "desktop" ? (
                  <Monitor className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                )}
                Install XOVER App
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              aria-label="Close install instructions"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {device === "ios" ? (
            <ol className="list-decimal list-inside space-y-1 leading-relaxed">
              <li>Open this page in <strong>Safari</strong>.</li>
              <li>
                Tap <Share className="inline h-3.5 w-3.5 text-blue-700 mx-0.5" />{" "}
                <strong>Share</strong> at the bottom.
              </li>
              <li>Tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> → <strong>Add</strong>.</li>
            </ol>
          ) : device === "android" ? (
            inAppBrowser ? (
              <p className="leading-relaxed">
                Open this link in <strong>Google Chrome</strong>, tap the menu (<strong>⋮</strong>),
                and choose <strong>&ldquo;Install app&rdquo;</strong> or{" "}
                <strong>&ldquo;Add to Home screen&rdquo;</strong>.
              </p>
            ) : (
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>Tap your browser menu (<strong>⋮</strong> or <strong>≡</strong>).</li>
                <li>Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.</li>
                <li>Confirm <strong>Install</strong> to place XOVER on your home screen.</li>
              </ol>
            )
          ) : (
            <p className="leading-relaxed">
              Click the <strong>Install icon</strong> in the Chrome / Edge address bar (top-right), or open the browser menu → <strong>Save and share → Install XOVER Store</strong>.
            </p>
          )}
        </div>
      )}

      {/* Corner Download App Popup Pill with real XOVER Logo */}
      <div className="flex items-center gap-2 rounded-2xl bg-white text-[#0f2042] shadow-xl border border-slate-200 pl-2 pr-1.5 py-1.5">
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icon-192.png?v=2"
            alt="XOVER App"
            className="h-9 w-9 rounded-xl border border-slate-200 bg-white object-contain shrink-0"
          />
          <div className="leading-tight pr-1">
            <div className="text-xs font-bold flex items-center gap-1 text-[#0f2042]">
              <Download className="h-3 w-3 text-blue-700" />
              Download App
            </div>
            <div className="text-[10px] text-slate-500">
              {device === "android" ? "Android & Web" : device === "ios" ? "iPhone & iPad" : "XOVER Store"}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          aria-label="Dismiss download prompt"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
