"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { CheckCircle2, ChevronDown, Download, Share } from "lucide-react";
import styles from "./install-app.module.css";
import { Dialog } from "./ui/dialog";

type Locale = "en" | "fr";
type Choice = { outcome: "accepted" | "dismissed" };
interface InstallEvent extends Event {
  prompt(): Promise<Choice | void>;
  userChoice: Promise<Choice>;
}
type Phase =
  | "manual"
  | "ready"
  | "waiting"
  | "requested"
  | "dismissed"
  | "error"
  | "installed";

// The auth dialog may mount long after the one-shot install event. Keep it in
// this document's memory only, without persisting device or install information.
let deferred: InstallEvent | undefined;
let phase: Phase = "manual";
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function update(next: Phase) {
  phase = next;
  listeners.forEach((notify) => notify());
}
function installed() {
  deferred = undefined;
  update("installed");
}

export function useInstallPrompt() {
  useEffect(() => {
    const display = window.matchMedia(
      "(display-mode: standalone), (display-mode: window-controls-overlay)",
    );
    function checkDisplay() {
      if (
        display.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone
      )
        installed();
    }
    function capture(event: Event) {
      const prompt = event as InstallEvent;
      if (typeof prompt.prompt !== "function" || display.matches) return;
      event.preventDefault();
      deferred = prompt;
      update("ready");
    }
    checkDisplay();
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    display.addEventListener("change", checkDisplay);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
      display.removeEventListener("change", checkDisplay);
    };
  }, []);
}

async function promptOnce(prompt: InstallEvent) {
  deferred = undefined;
  update("waiting");
  try {
    const choice = (await prompt.prompt()) ?? (await prompt.userChoice);
    // appinstalled can fire before the user's choice promise settles.
    if (phase === "waiting")
      update(choice.outcome === "accepted" ? "requested" : "dismissed");
  } catch {
    if (phase === "waiting") update("error");
  }
}

function installationSteps(locale: Locale) {
  const fr = locale === "fr";
  const agent = navigator.userAgent;
  if (!window.isSecureContext)
    return fr
      ? "Ouvrez le site en HTTPS dans votre navigateur pour l’installer."
      : "Open the site over HTTPS in your browser to install it.";
  if (
    /iPad|iPhone|iPod/.test(agent) ||
    (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
  )
    return (
      <>
        {fr ? "Dans Safari, touchez Partager " : "In Safari, tap Share "}
        <Share size={15} aria-hidden="true" />
        {fr
          ? ", puis Sur l’écran d’accueil. Activez « Ouvrir comme app web » si proposé, puis touchez Ajouter."
          : ", then Add to Home Screen. Turn on “Open as Web App” if available and tap Add."}
      </>
    );
  if (/Android/.test(agent))
    return fr
      ? "Ouvrez le menu du navigateur. Choisissez Installer l’application ou Ajouter à l’écran d’accueil, puis confirmez."
      : "Open the browser menu. Choose Install app or Add to Home screen, then confirm.";
  if (
    /Macintosh/.test(agent) &&
    /Safari/.test(agent) &&
    !/Chrome|Chromium|Edg/.test(agent)
  )
    return fr
      ? "Dans Safari sur macOS 14 ou ultérieur, choisissez Fichier → Ajouter au Dock, puis cliquez sur Ajouter."
      : "In Safari on macOS 14 or later, choose File → Add to Dock, then click Add.";
  return fr
    ? "Dans Chrome ou Edge, sélectionnez l’icône d’installation dans la barre d’adresse, puis Installer. Si elle est absente, vérifiez si UFALME Group figure déjà dans vos applications."
    : "In Chrome or Edge, select the install icon in the address bar, then Install. If it’s missing, check whether UFALME Group is already in your apps.";
}

function useInstallPhase() {
  return useSyncExternalStore(
    subscribe,
    () => phase,
    (): Phase => "manual",
  );
}

// Share the one-use browser prompt with the sign-in dialog. Installation
// stays available to guests and members without opening the login form.
export function InstallShortcut({ locale }: { locale: Locale }) {
  const state = useInstallPhase();
  const [showHelp, setShowHelp] = useState(false);
  const fr = locale === "fr";
  const title = fr ? "Installer UFALME Group" : "Install UFALME Group";
  const complete = state === "installed" || state === "requested";
  const heading = complete ? (fr ? "Installation de UFALME Group" : "UFALME Group installation") : title;
  const native = state === "ready" || state === "waiting";
  return (
    <>
      <button className={styles.shortcut} data-install-app="" type="button"
        title={heading} aria-label={heading} disabled={state === "waiting"}
        aria-haspopup={native ? undefined : "dialog"}
        onClick={() => {
          if (deferred) void promptOnce(deferred);
          setShowHelp(true);
        }}>
        {complete ? <CheckCircle2 size={18} aria-hidden /> : <Download size={18} aria-hidden />}
        <span>{state === "installed" ? (fr ? "Installée" : "Installed") : state === "requested" ? (fr ? "Acceptée" : "Accepted") : (fr ? "Installer" : "Install")}</span>
      </button>
      {showHelp && !native && (
        <Dialog open onOpenChange={setShowHelp} title={heading}
          description={complete ? (state === "installed"
            ? (fr ? "Vous utilisez déjà l’application UFALME Group." : "You are already using the UFALME Group app.")
            : (fr ? "Votre demande d’installation est acceptée." : "Your installation request was accepted."))
            : (fr ? "Ajoutez l’application à votre appareil." : "Add the app to your device.")}>
          <div className={styles.install}>
            {state === "error" && <p role="status">{fr ? "Installation automatique indisponible." : "The install prompt is unavailable."}</p>}
            {state === "dismissed" && <p role="status">{fr ? "Installation annulée." : "Installation dismissed."}</p>}
            {!complete && <p>{installationSteps(locale)}</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}

export function InstallApp({ locale }: { locale: Locale }) {
  const state = useInstallPhase();
  const [expanded, setExpanded] = useState(false);
  const instructions = useId();
  const fr = locale === "fr";
  const complete = state === "installed" || state === "requested";
  const busy = state === "waiting";
  const manual =
    state === "manual" || state === "dismissed" || state === "error";
  const open = manual && expanded;

  return (
    <div className={styles.install} lang={locale}>
      {!complete && (
        <button
          type="button"
          className={styles.action}
          aria-controls={manual ? instructions : undefined}
          aria-expanded={manual ? open : undefined}
          disabled={busy}
          onClick={() => {
            if (!deferred) return setExpanded((value) => !value);
            setExpanded(true);
            void promptOnce(deferred);
          }}
        >
          <Download size={17} aria-hidden="true" />
          {fr ? "Installer UFALME Group" : "Install UFALME Group"}
          {manual && <ChevronDown size={16} aria-hidden="true" />}
        </button>
      )}
      <div role="status" aria-atomic="true">
        {complete && (
          <div className={styles.success}>
            <CheckCircle2 size={17} aria-hidden="true" />
            {state === "installed"
              ? fr
                ? "UFALME Group est installé."
                : "UFALME Group is installed."
              : fr
                ? "Demande d’installation acceptée."
                : "Installation request accepted."}
          </div>
        )}
        {busy && (
          <p>
            {fr
              ? "Confirmez dans votre navigateur."
              : "Confirm in your browser."}
          </p>
        )}
        <div id={instructions} hidden={!open}>
          {open && (
            <p>
              {state === "dismissed" &&
                (fr ? "Installation annulée. " : "Installation dismissed. ")}
              {state === "error" &&
                (fr
                  ? "Installation automatique indisponible. "
                  : "The install prompt is unavailable. ")}
              {installationSteps(locale)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
