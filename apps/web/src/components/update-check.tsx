"use client";

import { useEffect, useId, useState } from "react";
import { CheckCircle2, RefreshCw, WifiOff } from "lucide-react";
import type { Locale } from "@/lib/api";
import { currentVersion } from "@/lib/release";
import styles from "./update-check.module.css";

type Result = "checking" | "current" | "unavailable" | "required";

export function UpdateCheck({ locale, className }: { locale: Locale; className?: string }) {
  const fr = locale === "fr";
  const [status, setStatus] = useState<Result>();
  const description = useId();
  useEffect(() => {
    function result(event: Event) {
      const next = (event as CustomEvent<string>).detail;
      if (next === "current" || next === "unavailable" || next === "required")
        setStatus(next);
    }
    window.addEventListener("eden:release-result", result);
    return () => window.removeEventListener("eden:release-result", result);
  }, []);

  if (!currentVersion) return null;
  const title = fr ? "Vérifier les mises à jour" : "Check for updates";
  const message = {
    checking: fr ? "Vérification…" : "Checking…",
    current: fr ? "Application à jour" : "App is up to date",
    unavailable: fr ? "Vérification impossible. Réessayez en ligne." : "Could not check. Try again online.",
    required: fr ? "Mise à jour obligatoire" : "Update required",
  };
  const version = currentVersion.slice(0, 8);
  const checking = status === "checking";
  const icon = status === "current" ? <CheckCircle2 size={14} aria-hidden />
    : status === "unavailable" ? <WifiOff size={14} aria-hidden /> : null;
  return (
    <div className={className ?? styles.sidebar} data-release-check="">
      <button
        type="button"
        aria-label={title}
        title={title}
        aria-describedby={description + " " + description + "-version"}
        aria-disabled={checking}
        onClick={() => {
          if (checking) return;
          setStatus("checking");
          window.dispatchEvent(new Event("eden:check-release"));
        }}
      >
        <RefreshCw size={16} aria-hidden />
        <span>{title}</span>
      </button>
      <span role="status" aria-live="polite" id={description}>
        {!className && icon}
        <span data-label={title}>{status && message[status]}</span>
      </span>
      <span id={description + "-version"}><span>Version </span>{version}</span>
    </div>
  );
}
