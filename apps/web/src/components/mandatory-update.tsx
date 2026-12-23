"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { createPortal } from "react-dom";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { hasPendingWrites, subscribeToWrites } from "@/lib/api";
import {
  acceptedKey,
  currentVersion,
  consumeRefresh,
  needsUpdate,
  readVersion,
  reloadVersion,
  updateWorker,
} from "@/lib/release";
import { publicPath } from "@/lib/base-path";
import styles from "./mandatory-update.module.css";

function editedForm(fields: WeakSet<Element>) {
  return Array.from(
    document.querySelectorAll("form input, form textarea, form select"),
  ).some((field) => fields.has(field) && field.getClientRects().length > 0);
}

export function MandatoryUpdate() {
  const [release, setRelease] = useState("");
  const [applying, setApplying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [french, setFrench] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [formDialog, setFormDialog] = useState<Element | null>(null);
  const [usedGrace, setUsedGrace] = useState(false);
  const [edited, setEdited] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const writes = useSyncExternalStore(
    subscribeToWrites,
    hasPendingWrites,
    () => false,
  );
  const fields = useRef(new WeakSet<Element>());
  const refresh = useRef<string | undefined>(undefined);
  const applyingNow = useRef(false);

  useEffect(() => {
    document.dispatchEvent(new Event("eden:ready"));
  }, []);

  useEffect(() => {
    if (!currentVersion || applying) return;
    refresh.current ??= consumeRefresh();
    // Remember field identities only. No journal text or credentials enter storage.
    function changed(event: Event) {
      if (event.target instanceof Element && event.target.closest("form"))
        fields.current.add(event.target);
    }
    let active = true;
    let controller: AbortController | undefined;
    function report(status: "current" | "required" | "unavailable") {
      window.dispatchEvent(
        new CustomEvent("eden:release-result", { detail: status }),
      );
    }
    function clearRequirement() {
      setFinishing(false);
      setConfirmed(false);
      setFailed(false);
      setUsedGrace(false);
      setRelease("");
      report("current");
    }
    function acceptedElsewhere(event: StorageEvent) {
      if (event.key !== acceptedKey || !event.newValue || applyingNow.current)
        return;
      // A confirmation in another tab applies only to matching loaded code.
      if (release === currentVersion && event.newValue === release) {
        controller?.abort();
        clearRequirement();
      } else if (
        event.newValue !== currentVersion &&
        event.newValue !== "legacy"
      ) {
        void check();
      }
    }
    function disconnected() {
      controller?.abort();
      controller = undefined;
      report("unavailable");
    }
    async function check() {
      if (document.hidden || applyingNow.current) return;
      if (!navigator.onLine) return disconnected();
      controller?.abort();
      const request = new AbortController();
      controller = request;
      const timeout = window.setTimeout(() => request.abort(), 10000);
      try {
        const next = await readVersion(request.signal);
        if (!active || controller !== request || applyingNow.current) return;
        if (!next || request.signal.aborted) return report("unavailable");
        const requested = refresh.current;
        const required = needsUpdate(next, requested);
        refresh.current = undefined;
        if (!required) {
          if (release) clearRequirement();
          else report("current");
          return;
        }
        report("required");
        // Keep the user's edit confirmation and retry state while polling.
        if (release === next) return;
        setFrench(document.documentElement.lang === "fr");
        setFailed(requested === next);
        setConfirmed(false);
        setEdited(editedForm(fields.current));
        setRelease(next);
      } catch {
        // An unavailable manifest is not evidence that a release changed.
        if (active && controller === request) report("unavailable");
      } finally {
        clearTimeout(timeout);
      }
    }
    document.addEventListener("input", changed, true);
    document.addEventListener("change", changed, true);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    window.addEventListener("offline", disconnected);
    window.addEventListener("storage", acceptedElsewhere);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("eden:check-release", check);
    const timer = window.setInterval(check, 60_000);
    if (!release) void check();
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener("input", changed, true);
      document.removeEventListener("change", changed, true);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("storage", acceptedElsewhere);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("eden:check-release", check);
    };
  }, [release, applying]);

  useEffect(() => {
    if (!finishing) return;
    function resume() {
      setEdited(editedForm(fields.current));
      setConfirmed(false);
      setFinishing(false);
    }
    function blockNavigation(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest("a[href]")) {
        event.preventDefault();
        event.stopPropagation();
        resume();
      }
    }
    const deadline = Date.now() + 120000;
    function onVisible() {
      if (Date.now() >= deadline) resume();
    }
    const timer = window.setTimeout(resume, 120000);
    const observer = new MutationObserver(() => {
      if (formDialog && !formDialog.isConnected) resume();
    });
    if (formDialog) observer.observe(document.body, { childList: true });
    document.addEventListener("click", blockNavigation, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("click", blockNavigation, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [finishing, formDialog]);

  if (!release) return null;
  const tr = (en: string, fr: string) => (french ? fr : en);
  if (finishing) {
    const reminder = (
      <div role="status" className={styles.reminder}>
        {tr(
          "Finish saving within two minutes.",
          "Terminez votre sauvegarde dans les deux minutes.",
        )}
        <button
          type="button"
          onClick={() => {
            setEdited(editedForm(fields.current));
            setConfirmed(false);
            setFinishing(false);
          }}
        >
          {tr("Return to update", "Revenir à la mise à jour")}
        </button>
      </div>
    );
    return formDialog ? createPortal(reminder, formDialog) : reminder;
  }

  async function apply() {
    if (applyingNow.current || hasPendingWrites() || (edited && !confirmed))
      return;
    applyingNow.current = true;
    setApplying(true);
    setFailed(false);
    try {
      const next = await readVersion(AbortSignal.timeout(10000));
      if (!next) throw new Error("Missing release");
      if (next !== release && next !== currentVersion) {
        // The target changed between the prompt and the user's click.
        setRelease(next);
        setConfirmed(false);
        applyingNow.current = false;
        setApplying(false);
        return;
      }
      await updateWorker();
      if (hasPendingWrites()) throw new Error("Save in progress");
      reloadVersion(next);
    } catch {
      applyingNow.current = false;
      setApplying(false);
      setFailed(true);
    }
  }

  return (
    <Dialog.Root open modal>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content
          data-update-required=""
          className={styles.panel}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className={styles.mark}>
            <img width="40" height="40" alt="" src={publicPath("/icon.svg?v=ufalme-2")} />
            UFALME Group
          </div>
          <Dialog.Title>
            {tr("Update required", "Mise à jour obligatoire")}
          </Dialog.Title>
          <Dialog.Description>
            {release === currentVersion
              ? tr(
                  "A new version has been downloaded. Confirm the update to finish and return to this page.",
                  "Une nouvelle version a été téléchargée. Confirmez la mise à jour pour terminer et revenir à cette page.",
                )
              : tr(
                  "A new version of UFALME Group is available. Update to continue on this page.",
                  "Une nouvelle version d’UFALME Group est disponible. Mettez à jour l’application pour continuer sur cette page.",
                )}
          </Dialog.Description>
          <div className={styles.version}>Version {release.slice(0, 8)}</div>
          {edited && (
            <label className={styles.confirm}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {tr(
                "I have saved my work or agree to discard unsaved changes.",
                "J’ai sauvegardé mon travail ou j’accepte de perdre mes modifications non enregistrées.",
              )}
            </label>
          )}
          <div role="status" aria-live="polite">
            {writes
              ? tr("Saving your changes…", "Enregistrement en cours…")
              : failed
                ? tr(
                    "Update unavailable. Check your connection and try again.",
                    "Mise à jour indisponible. Vérifiez votre connexion puis réessayez.",
                  )
                : null}
          </div>
          <button
            type="button"
            className={styles.action}
            onClick={apply}
            disabled={writes || applying || (edited && !confirmed)}
          >
            <RefreshCw size={17} aria-hidden="true" />
            {applying
              ? tr("Updating…", "Mise à jour en cours…")
              : failed
                ? tr("Try again", "Réessayer")
                : tr("Update now", "Mettre à jour")}
          </button>
          {edited && !usedGrace && (
            <button
              type="button"
              className={styles.finish}
              disabled={applying}
              onClick={() => {
                setUsedGrace(true);
                setFormDialog(document.querySelector(".dialog-content"));
                setFinishing(true);
              }}
            >
              {tr(
                "Finish saving (2 minutes)",
                "Terminer ma saisie (2 minutes)",
              )}
            </button>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
