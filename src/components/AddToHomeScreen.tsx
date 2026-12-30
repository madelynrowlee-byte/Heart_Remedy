"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isIosDevice() {
  const ua = window.navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua);
  const iPadOs = window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
  return iOS || iPadOs;
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function AddToHomeScreen() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    setIos(isIosDevice());
    setStandalone(isStandalone());

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setStandalone(true);
      setStatus("Heart Remedy is on your home screen.");
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      setInstallEvent(null);
      setStatus(choice.outcome === "accepted" ? "Heart Remedy is on your home screen." : "You can add Heart Remedy anytime from this card.");
      return;
    }
    setShowHelp(true);
  }

  return (
    <section id="install" className="card mb-6 flex flex-col items-center gap-4 p-5 text-center">
      <img
        src="/icons/icon-192.png"
        alt="Heart Remedy home screen icon"
        className="mx-auto h-20 w-20 rounded-[1.35rem] object-cover shadow-[0_10px_24px_rgba(142,74,85,0.16)]"
      />
      <div className="w-full">
        <h2 className="serif text-2xl">Add Heart Remedy to your home screen</h2>
        <p className="mt-1 text-sm leading-6 muted">
          Download the URL for easy access to your information from your home screen.
        </p>
        {standalone ? (
          <p className="mt-3 text-sm text-[var(--sage-deep)]">You are already using Heart Remedy from your home screen.</p>
        ) : (
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button className="btn btn-primary" type="button" onClick={() => void install()}>
              {installEvent ? "Install Heart Remedy" : "Add to Home Screen"}
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setShowHelp((value) => !value)}>
              {showHelp ? "Hide steps" : "Show steps"}
            </button>
          </div>
        )}
        {showHelp && !standalone ? (
          <div className="mt-3 rounded-2xl bg-[var(--cream)] p-4 text-left text-sm leading-6">
            {ios || !installEvent ? (
              <>
                <p className="font-medium">On iPhone:</p>
                <p>1. Tap the Share button.</p>
                <p>2. Tap Add to Home Screen.</p>
                {!ios ? (
                  <p className="mt-2 muted">On Android or Chrome, tap Install Heart Remedy when the browser offers it, or use the browser menu and choose Install app / Add to Home screen.</p>
                ) : null}
              </>
            ) : (
              <p>Tap Install Heart Remedy and confirm the browser prompt.</p>
            )}
          </div>
        ) : null}
        {status ? <p className="mt-2 text-sm text-[var(--sage-deep)]">{status}</p> : null}
      </div>
    </section>
  );
}
