"use client";

import { useSyncExternalStore } from "react";
import {
  Check,
  Leaf,
  Moon,
  Sun,
  PanelLeftOpen,
  PanelLeftClose,
} from "lucide-react";
import type { Locale } from "@/lib/api";

function subscribe(refresh: () => void) {
  document.addEventListener("eden:display", refresh);
  return () => document.removeEventListener("eden:display", refresh);
}
function initial() {
  return false;
}

export function useLowData() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.lowData === "true",
    initial,
  );
}

export function useDarkMode() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme === "dark",
    initial,
  );
}

export function HeaderTheme({ locale }: { locale: Locale }) {
  const dark = useDarkMode();
  const label = locale === "fr"
    ? dark ? "Mode clair" : "Mode sombre"
    : dark ? "Light mode" : "Dark mode";
  return (
    <button className="header-theme" type="button" data-eden-setting="theme"
      aria-label={label} title={label}>
      <Sun size={19} aria-hidden="true" />
      <Moon size={19} aria-hidden="true" />
    </button>
  );
}

// RootLayout handles these native button clicks even before hydration.
export function DisplayControls({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const dark = useDarkMode();
  const lowData = useLowData();
  const themeLabel = dark
    ? fr
      ? "Activer le mode clair"
      : "Use light mode"
    : fr
      ? "Activer le mode sombre"
      : "Use dark mode";
  const dataLabel = fr ? "Économie de données" : "Low data";
  return (
    <div className="sidebar-controls">
      <button
        type="button"
        data-eden-setting="theme"
        aria-label={themeLabel}
        title={themeLabel}
        aria-pressed={dark}
      >
        <span className="when-light">
          <Moon size={17} />
          {fr ? "Mode sombre" : "Dark mode"}
        </span>
        <span className="when-dark">
          <Sun size={17} />
          {fr ? "Mode clair" : "Light mode"}
        </span>
      </button>
      <button
        type="button"
        data-eden-setting="lowData"
        aria-label={dataLabel}
        aria-pressed={lowData}
        title={
          fr
            ? "Limiter les animations et le préchargement audio"
            : "Limit animation and audio preloading"
        }
      >
        <Leaf size={16} />
        <span>{fr ? "Économie" : "Low data"}</span>
        <Check className="data-check" size={13} />
      </button>
    </div>
  );
}

export function DesktopMenuToggle({ locale }: { locale: Locale }) {
  const compact = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.sidebar === "compact",
    initial,
  );
  const label = compact
    ? locale === "fr"
      ? "Développer la navigation"
      : "Expand navigation"
    : locale === "fr"
      ? "Réduire la navigation"
      : "Collapse navigation";
  return (
    <button
      type="button"
      className="desktop-menu"
      aria-expanded={!compact}
      aria-controls="eden-sidebar"
      aria-label={label}
      title={label}
      data-eden-setting="sidebar"
    >
      {compact ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
    </button>
  );
}
