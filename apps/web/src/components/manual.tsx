"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { publicSections } from "@/lib/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  ExternalLink,
  Moon,
  RefreshCw,
  Sun,
  ZoomIn,
  ZoomOut,
  X,
  BookOpenText,
} from "lucide-react";
import { isPages } from "@/lib/base-path";
import { manualAsset } from "@/lib/manual-asset";
import { currentVersion } from "@/lib/release";
import type { Locale } from "@/lib/api";
import { InstallApp } from "./install-app";
import { ManualPaper } from "./manual-paper";
import { FullscreenButton, ManualWindow } from "./manual-window";
import { useDarkMode } from "./display-controls";
import styles from "./manual.module.css";

type Edition = {
  edition?: "public";
  bytes: number;
  pages: { title: string; text: string }[];
};
type Guides = Record<Locale, Edition>;
const readerHash =
  /^#guide=(en|fr)-([1-9]\d{0,2})(-text)?(?:-z(75|100|125|150|175|200|225|250))?$/;
const names = { en: "English", fr: "Français" };
const pdf = (language: Locale) =>
  manualAsset("eden-nexus-" + language + ".pdf");
const filename = (language: Locale) =>
  "UFALME-Group-" + (isPages ? "public-" : "") + language + ".pdf";

function UpdateCheck({ locale }: { locale: Locale }) {
  const fr = locale === "fr";
  const [status, setStatus] = useState("idle");
  useEffect(() => {
    function result(event: Event) {
      setStatus((event as CustomEvent<string>).detail);
    }
    window.addEventListener("eden:release-result", result);
    return () => window.removeEventListener("eden:release-result", result);
  }, []);
  if (!currentVersion) return null;
  return (
    <div className={styles.check}>
      <button
        type="button"
        disabled={status === "checking"}
        onClick={() => {
          setStatus("checking");
          window.dispatchEvent(new Event("eden:check-release"));
        }}
      >
        <RefreshCw size={15} aria-hidden="true" />
        {fr ? "Vérifier les mises à jour" : "Check for updates"}
      </button>
      <span role="status" aria-live="polite">
        {status === "checking"
          ? fr
            ? "Vérification…"
            : "Checking…"
          : status === "current"
            ? fr
              ? "Application à jour"
              : "App is up to date"
            : status === "unavailable"
              ? fr
                ? "Vérification impossible. Réessayez en ligne."
                : "Could not check. Try again online."
              : status === "required"
                ? fr
                  ? "Mise à jour obligatoire"
                  : "Update required"
                : null}
      </span>
      <span>Version {currentVersion.slice(0, 8)}</span>
    </div>
  );
}

export function ManualPage({ locale }: { locale: Locale }) {
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  const [language, choose] = useState<Locale | null>(null);
  const [page, move] = useState(1);
  const [zoom, scale] = useState(100);
  const [textMode, showText] = useState(false);
  const [showSections, setShowSections] = useState(false);
  const dark = useDarkMode();
  const opener = useRef<HTMLButtonElement | null>(null);
  const guide = useQuery({
    queryKey: ["published-manual", currentVersion],
    queryFn: async ({ signal }) => {
      const response = await fetch(manualAsset("index.json"), {
        signal,
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) throw Error("Manual");
      const guides = (await response.json()) as Guides;
      if (
        [guides.en, guides.fr].some(
          (item) =>
            !Array.isArray(item?.pages) ||
            !item.pages.length ||
            item.pages.some(
              (chapter) =>
                typeof chapter?.title !== "string" ||
                typeof chapter?.text !== "string",
            ) ||
            !Number.isSafeInteger(item.bytes) ||
            item.bytes < 1 ||
            (item.edition === "public") !== isPages,
        ) ||
        guides.en.pages.length !== guides.fr.pages.length
      )
        throw Error("Incompatible manual");
      return guides;
    },
  });
  const pages = language && guide.data?.[language].pages;
  const hash = language
    ? "#guide=" +
      language +
      "-" +
      page +
      (textMode ? "-text" : "") +
      (zoom === 100 ? "" : "-z" + zoom)
    : "";
  // A bookmark contains only reader settings. Loading or updating the app
  // never needs to save the text being read or a private navigation history.
  useEffect(() => {
    const guides = guide.data;
    if (!guides) return;
    function restore() {
      const match = readerHash.exec(location.hash);
      if (!match) {
        choose(null);
        return;
      }
      const code = match[1] as Locale;
      const number = Number(match[2]);
      if (!guides?.[code].pages[number - 1]) {
        choose(null);
        return;
      }
      move(number);
      scale(Number(match[4] || 100));
      showText(Boolean(match[3]));
      choose(code);
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [guide.data]);
  useEffect(() => {
    if (!hash || !pages) return;
    const url = new URL(location.href);
    if (url.hash !== hash) {
      url.hash = hash;
      history.replaceState(history.state, "", url.href);
    }
  }, [hash, pages]);
  const close = () => {
    if (readerHash.test(location.hash)) {
      const url = new URL(location.href);
      url.hash = "";
      history.replaceState(history.state, "", url.href);
    }
    choose(null);
  };
  function openGuide(button: HTMLButtonElement, code: Locale, number: number) {
    opener.current = button;
    move(number);
    scale(100);
    showText(false);
    choose(code);
  }
  const editions: Locale[] = locale === "fr" ? ["fr", "en"] : ["en", "fr"];
  return (
    <div className={styles.guide}>
      <div className="page-title">
        <span className="eyebrow">
          UFALME Group ·{" "}
          {isPages
            ? tr("Public edition", "Édition publique")
            : tr("Connected edition", "Édition connectée")}
        </span>
        <h1>{tr("User manual", "Manuel d’utilisation")}</h1>
        <p>
          {tr(
            "Explore the eight sections of UFALME Group. Read the illustrated guide in English or French, switch to text view or download the PDF for offline use.",
            "Découvrez les huit rubriques d’UFALME Group. Lisez le guide illustré en français ou en anglais, passez en mode texte ou téléchargez le PDF pour le consulter hors ligne.",
          )}
        </p>
      </div>
      <div className={styles.shortcuts}>
        <button
          type="button"
          aria-expanded={showSections}
          aria-controls="guide-navigation"
          onClick={() => setShowSections((visible) => !visible)}
        >
          <BookOpen size={16} aria-hidden="true" />
          {tr("View the 8 menu sections", "Voir les 8 rubriques du menu")}
        </button>
        <UpdateCheck locale={locale} />
      </div>
      <nav
        className="guide-navigation"
        id="guide-navigation"
        aria-label={tr("UFALME Group sections", "Rubriques UFALME Group")}
        hidden={!showSections}
      >
        {publicSections.map(({ href, icon: Icon, ...names }) => (
          <Link href={href} key={href}>
            <Icon size={18} aria-hidden="true" />
            {names[locale]}
          </Link>
        ))}
      </nav>
      <div className={styles.editions}>
        {editions.map((code) => {
          const edition = guide.data?.[code];
          return (
            <article key={code} className={styles.edition}>
              <img
                src={manualAsset(code + "/1.webp")}
                width={135}
                height={191}
                alt=""
              />
              <div>
                <span className="eyebrow" lang={code}>
                  {names[code]}
                </span>
                <h2 lang={code}>
                  {code === "fr" ? "Manuel d’utilisation" : "User manual"}
                </h2>
                <p>
                  PDF{" "}
                  {edition && (
                    <>
                      {" "}
                      · {edition.pages.length} pages ·{" "}
                      {(edition.bytes / 1048576).toLocaleString(locale, {
                        maximumFractionDigits: 2,
                      })}{" "}
                      {tr("MB", "Mo")}
                    </>
                  )}
                </p>
                <div className={styles.actions}>
                  <button
                    type="button"
                    data-read-guide={code}
                    aria-haspopup="dialog"
                    className={styles.read}
                    disabled={!edition}
                    aria-label={
                      tr("Read online", "Lire en ligne") + " · " + names[code]
                    }
                    onClick={(event) => openGuide(event.currentTarget, code, 1)}
                  >
                    <BookOpen size={16} />
                    {tr("Read online", "Lire en ligne")}
                  </button>
                  <a
                    href={pdf(code)}
                    download={filename(code)}
                    aria-label={
                      tr("Download PDF", "Télécharger le PDF") +
                      " · " +
                      names[code]
                    }
                  >
                    <ArrowDownToLine size={16} />
                    {tr("Download PDF", "Télécharger le PDF")}
                  </a>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {guide.isError && (
        <p role="alert">
          {tr(
            "The reader could not load. You can still download the PDF.",
            "Le lecteur est indisponible. Vous pouvez toujours télécharger le PDF.",
          )}{" "}
          <button onClick={() => guide.refetch()}>
            {tr("Try again", "Réessayer")}
          </button>
        </p>
      )}
      {language && guide.data && pages && (
        <ManualWindow
          locale={locale}
          opener={opener}
          onClose={close}
          onStep={(step) =>
            move((n) => Math.max(1, Math.min(pages.length, n + step)))
          }
        >
          <div className={styles.tools}>
            <div className={styles.brand} aria-hidden="true">
              <BookOpen size={22} />
              {tr("User manual", "Manuel d’utilisation")}
            </div>
            <select
              aria-label={tr("Manual language", "Langue du manuel")}
              value={language}
              onChange={(e) => choose(e.target.value as Locale)}
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
            <div className={styles.pager}>
              <button
                aria-label={tr("Previous page", "Page précédente")}
                onClick={() => move(page - 1)}
                disabled={page === 1}
              >
                <ChevronLeft size={19} />
              </button>
              <select
                aria-label={tr("Choose a page", "Choisir une page")}
                value={page}
                onChange={(e) => move(Number(e.target.value))}
              >
                {pages.map((item, i) => (
                  <option value={i + 1} key={i}>
                    {i + 1} · {item.title}
                  </option>
                ))}
              </select>
              <span aria-live="polite">
                {page} / {pages.length}
              </span>
              <button
                aria-label={tr("Next page", "Page suivante")}
                onClick={() => move(page + 1)}
                disabled={page === pages.length}
              >
                <ChevronRight size={19} />
              </button>
            </div>
            <div className={styles.commands}>
              <div className={styles.zoom}>
                <button
                  disabled={zoom <= 75}
                  aria-label={tr("Zoom out", "Réduire")}
                  onClick={() => scale(zoom - 25)}
                >
                  <ZoomOut size={17} />
                </button>
                <button
                  aria-label={`${zoom}% · ${tr("Reset zoom", "Réinitialiser le zoom")}`}
                  title={tr("Reset zoom", "Réinitialiser le zoom")}
                  onClick={() => scale(100)}
                >
                  {zoom}%
                </button>
                <button
                  disabled={zoom >= 250}
                  aria-label={tr("Zoom in", "Agrandir")}
                  onClick={() => scale(zoom + 25)}
                >
                  <ZoomIn size={17} />
                </button>
              </div>
              <button
                aria-pressed={textMode}
                aria-label={
                  textMode
                    ? tr("Illustrated", "Illustrations")
                    : tr("Text", "Texte")
                }
                title={
                  textMode
                    ? tr("Illustrated", "Illustrations")
                    : tr("Text", "Texte")
                }
                onClick={() => showText(!textMode)}
              >
                {textMode ? <BookOpenText size={17} /> : <FileText size={17} />}
                <span>
                  {textMode
                    ? tr("Illustrated", "Illustrations")
                    : tr("Text", "Texte")}
                </span>
              </button>
              <button
                type="button"
                data-eden-setting="theme"
                aria-label={
                  dark
                    ? tr("Use light mode", "Activer le mode clair")
                    : tr("Use dark mode", "Activer le mode sombre")
                }
                title={
                  dark
                    ? tr("Use light mode", "Activer le mode clair")
                    : tr("Use dark mode", "Activer le mode sombre")
                }
              >
                {dark ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <a
                href={pdf(language)}
                download={filename(language)}
                title={tr("Download this edition", "Télécharger cette édition")}
                aria-label={tr(
                  "Download this edition",
                  "Télécharger cette édition",
                )}
              >
                <ArrowDownToLine size={18} />
              </a>
              <a
                href={hash}
                target="_blank"
                rel="noopener noreferrer"
                title={tr("Open in a new tab", "Ouvrir dans un nouvel onglet")}
                aria-label={tr(
                  "Open in a new tab",
                  "Ouvrir dans un nouvel onglet",
                )}
              >
                <ExternalLink size={17} />
              </a>
              <FullscreenButton locale={locale} />
            </div>
            <button
              className={styles.close}
              title={tr("Close reader", "Fermer le lecteur")}
              onClick={close}
              aria-label={tr("Close reader", "Fermer le lecteur")}
            >
              <X size={19} />
            </button>
          </div>
          <ManualPaper
            guide={guide.data}
            {...{ locale, language, page, zoom, textMode }}
          />
        </ManualWindow>
      )}
      <aside className={styles.install}>
        <div>
          <h2>
            {tr(
              "Take UFALME Group with you",
              "Emportez UFALME Group avec vous",
            )}
          </h2>
          <p>
            {tr(
              "Install the app and keep the manual PDF on your device for offline reading.",
              "Installez l’application et téléchargez le manuel PDF pour le lire sans connexion.",
            )}
          </p>
        </div>
        <InstallApp locale={locale} />
      </aside>
    </div>
  );
}
