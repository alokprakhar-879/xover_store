"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, X, Smartphone, Share, Monitor, ExternalLink } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __xoverInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

type DeviceType = "android" | "ios" | "desktop";

const APK_URL = (process.env.NEXT_PUBLIC_ANDROID_APK_URL || "").trim();

export function InstallAppPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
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

    // Grab prompt captured early in <head> before React finished hydrating
    if (window.__xoverInstallPrompt) {
      setDeferredPrompt(window.__xoverInstallPrompt);
    }

    const onReady = () => {
      if (window.__xoverInstallPrompt) {
        setDeferredPrompt(window.__xoverInstallPrompt);
        setDismissed(false);
      }
    };

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__xoverInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setDismissed(false);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      window.__xoverInstallPrompt = null;
      setDeferredPrompt(null);
      setShowHelp(false);
    };

    window.addEventListener("xover:install-ready", onReady);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("xover:install-ready", onReady);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isInstalled || dismissed) return null;

  const handleInstallClick = async () => {
    const promptEvent = deferredPrompt || window.__xoverInstallPrompt;
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
      }
      window.__xoverInstallPrompt = null;
      setDeferredPrompt(null);
      return;
    }
    if (APK_URL && device === "android") {
      window.location.href = APK_URL;
      return;
    }
    setShowHelp((v) => !v);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 no-print max-w-[calc(100vw-2rem)]">
      {showHelp && (
        <div className="w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xl text-xs text-slate-700 space-y-2.5">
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
              <li>Open in <strong>Safari</strong>.</li>
              <li>
                Tap <Share className="inline h-3.5 w-3.5 text-blue-700 mx-0.5" />{" "}
                <strong>Share</strong>.
              </li>
              <li>Tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> → <strong>Add</strong>.</li>
            </ol>
          ) : device === "android" ? (
            inAppBrowser ? (
              <p className="leading-relaxed">
                Open this link in <strong>Google Chrome</strong>, tap <strong>⋮</strong>, and choose{" "}
                <strong>&ldquo;Install app&rdquo;</strong>.
              </p>
            ) : (
              <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                <li>Tap browser menu (<strong>⋮</strong> or <strong>≡</strong>).</li>
                <li>Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.</li>
                <li>Confirm <strong>Install</strong>.</li>
              </ol>
            )
          ) : (
            <p className="leading-relaxed">
              Click the <strong>Install icon</strong> in the Chrome / Edge address bar, or open menu →{" "}
              <strong>Install XOVER Store</strong>.
            </p>
          )}

          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
            <Link
              href="/download"
              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
            >
              Full Install Page <ExternalLink className="h-3 w-3" />
            </Link>
            {APK_URL && (
              <a
                href={APK_URL}
                className="font-semibold text-emerald-700 hover:underline"
              >
                Download .APK
              </a>
            )}
          </div>
        </div>
      )}

      {/* Corner Download App Popup Pill with real XOVER Logo */}
      <div className="flex items-center gap-2 rounded-2xl bg-white text-[#0f2042] shadow-2xl border border-blue-200 pl-2 pr-1.5 py-1.5 ring-1 ring-blue-600/10">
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
              {deferredPrompt ? "Install App Now" : "Download App"}
            </div>
            <div className="text-[10px] text-slate-500">
              {device === "android" ? "Tap to install" : device === "ios" ? "iPhone & iPad" : "XOVER Store"}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          aria-label="Dismiss download prompt"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
