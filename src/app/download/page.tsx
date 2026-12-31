"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Smartphone, Share, Monitor, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const APK_URL = (process.env.NEXT_PUBLIC_ANDROID_APK_URL || "").trim();

export default function DownloadAppPage() {
  const [promptEvt, setPromptEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) setInstalled(true);

    if (window.__xoverInstallPrompt) {
      setPromptEvt(window.__xoverInstallPrompt);
    }

    const onReady = () => {
      if (window.__xoverInstallPrompt) setPromptEvt(window.__xoverInstallPrompt);
    };
    const onBefore = (e: Event) => {
      e.preventDefault();
      window.__xoverInstallPrompt = e as BeforeInstallPromptEvent;
      setPromptEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);

    window.addEventListener("xover:install-ready", onReady);
    window.addEventListener("beforeinstallprompt", onBefore);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("xover:install-ready", onReady);
      window.removeEventListener("beforeinstallprompt", onBefore);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const triggerInstall = async () => {
    const evt = promptEvt || window.__xoverInstallPrompt;
    if (evt) {
      await evt.prompt();
      const res = await evt.userChoice;
      if (res.outcome === "accepted") setInstalled(true);
      window.__xoverInstallPrompt = null;
      setPromptEvt(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-5">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Login
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icon-192.png?v=2"
              alt="XOVER UNIFORM STORE"
              className="h-24 w-24 rounded-2xl border border-slate-200 bg-white shadow-xs object-contain"
            />
            <div>
              <h1 className="text-2xl font-bold text-[#0f2042]">XOVER UNIFORM STORE</h1>
              <p className="text-xs text-slate-500 mt-1">
                Install the app on your Android phone, iPhone, tablet, or computer.
              </p>
            </div>
          </div>

          {installed ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm font-semibold text-emerald-800 flex items-center justify-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              XOVER Store App is already installed on this device!
            </div>
          ) : (
            <div className="space-y-3">
              {promptEvt && (
                <Button variant="primary" size="lg" className="w-full h-12 text-base" onClick={triggerInstall}>
                  <Download className="h-5 w-5" />
                  Install App Directly
                </Button>
              )}

              {APK_URL && (
                <a href={APK_URL} className="block">
                  <Button variant="success" size="lg" className="w-full h-12 text-base">
                    <Smartphone className="h-5 w-5" />
                    Download Android .APK
                  </Button>
                </a>
              )}

              {!promptEvt && !APK_URL && (
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900">
                  Your browser is ready — follow your device step below to add the XOVER icon directly to your Home Screen.
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 text-left text-xs pt-2 border-t border-slate-100">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="font-bold text-[#0f2042] flex items-center gap-1.5 mb-1">
                <Smartphone className="h-4 w-4 text-blue-700" />
                Android (Chrome / Edge / Samsung Internet)
              </div>
              <p className="text-slate-600">
                Tap browser menu <strong>⋮</strong> (top-right) → tap <strong>&ldquo;Install app&rdquo;</strong> or{" "}
                <strong>&ldquo;Add to Home screen&rdquo;</strong> → confirm <strong>Install</strong>.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="font-bold text-[#0f2042] flex items-center gap-1.5 mb-1">
                <Share className="h-4 w-4 text-blue-700" />
                iPhone / iPad (Safari)
              </div>
              <p className="text-slate-600">
                Tap <strong>Share</strong> at the bottom → scroll down → tap{" "}
                <strong>&ldquo;Add to Home Screen&rdquo;</strong> → <strong>Add</strong>.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="font-bold text-[#0f2042] flex items-center gap-1.5 mb-1">
                <Monitor className="h-4 w-4 text-blue-700" />
                Windows / Mac (Chrome / Edge)
              </div>
              <p className="text-slate-600">
                Click the <strong>Install icon</strong> on the right side of the browser address bar and confirm.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
