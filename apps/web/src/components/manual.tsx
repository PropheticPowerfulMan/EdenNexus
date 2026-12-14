"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
  BookOpenText,
} from "lucide-react";
import { publicPath } from "@/lib/base-path";
import type { Locale } from "@/lib/api";
import { InstallApp } from "./install-app";
import styles from "./manual.module.css";

type Edition = { bytes: number; pages: { title: string; text: string }[] };
type Guides = Record<Locale, Edition>;
const names = { en: "English", fr: "Français" };
const pdf = (language: Locale) =>
  publicPath("/manual/eden-nexus-" + language + ".pdf");

export function ManualPage({ locale }: { locale: Locale }) {
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  const [language, choose] = useState<Locale | null>(null);
  const [page, move] = useState(1);
  const [zoom, scale] = useState(100);
  const [textMode, showText] = useState(false);
  const [failed, markFailed] = useState("");
  const reader = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const guide = useQuery({
    queryKey: ["published-manual"],
    queryFn: async ({ signal }) => {
      const response = await fetch(publicPath("/manual/index.json"), {
        signal,
        credentials: "omit",
      });
      if (!response.ok) throw Error("Manual");
      return response.json() as Promise<Guides>;
    },
  });
  const pages = language && guide.data?.[language].pages;
  const current = pages?.[page - 1];
  const image = publicPath("/manual/" + language + "/" + page + ".webp");
  useEffect(() => {
    if (language) {
      reader.current?.scrollIntoView({ block: "start", behavior: "instant" });
      reader.current?.focus({ preventScroll: true });
    }
  }, [language]);
  const close = () => {
    choose(null);
    opener.current?.focus();
  };
  const editions: Locale[] = locale === "fr" ? ["fr", "en"] : ["en", "fr"];
  return (
    <div className={styles.guide}>
      <div className="page-title">
        <span className="eyebrow">
          EDEN NEXUS · {tr("Help centre", "Centre d’aide")}
        </span>
        <h1>{tr("User manual", "Manuel d’utilisation")}</h1>
        <p>
          {tr(
            "Choose your edition to read here or download a copy for later.",
            "Choisissez votre édition pour la lire ici ou garder une copie hors ligne.",
          )}
        </p>
      </div>
      <div className={styles.editions}>
        {editions.map((code) => {
          const edition = guide.data?.[code];
          return (
            <article key={code} className={styles.edition}>
              <img
                src={publicPath("/manual/" + code + "/1.webp")}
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
                    className={styles.read}
                    disabled={!edition}
                    aria-label={
                      tr("Read online", "Lire en ligne") + " · " + names[code]
                    }
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      move(1);
                      scale(100);
                      showText(false);
                      choose(code);
                      if (code === language) reader.current?.scrollIntoView();
                    }}
                  >
                    <BookOpen size={16} />
                    {tr("Read online", "Lire en ligne")}
                  </button>
                  <a
                    href={pdf(code)}
                    download={"EDEN-NEXUS-" + code + ".pdf"}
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
      {language && pages && current && (
        <section
          ref={reader}
          tabIndex={-1}
          className={styles.reader}
          aria-label={tr("Online reader", "Lecteur en ligne")}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            if (e.target instanceof HTMLSelectElement) return;
            if (e.key === "ArrowRight" && page < pages.length) move(page + 1);
            if (e.key === "ArrowLeft" && page > 1) move(page - 1);
          }}
        >
          <div className={styles.tools}>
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
            <div className={styles.zoom}>
              <button
                disabled={zoom <= 75}
                aria-label={tr("Zoom out", "Réduire")}
                onClick={() => scale(zoom - 25)}
              >
                <ZoomOut size={17} />
              </button>
              <button
                aria-label={tr("Reset zoom", "Réinitialiser le zoom")}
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
            <button aria-pressed={textMode} onClick={() => showText(!textMode)}>
              {textMode ? <BookOpenText size={16} /> : <FileText size={16} />}
              {textMode
                ? tr("Illustrated", "Illustrations")
                : tr("Text", "Texte")}
            </button>
            <a
              href={pdf(language)}
              download={"EDEN-NEXUS-" + language + ".pdf"}
              aria-label={tr(
                "Download this edition",
                "Télécharger cette édition",
              )}
            >
              <ArrowDownToLine size={18} />
            </a>
            <button
              onClick={close}
              aria-label={tr("Close reader", "Fermer le lecteur")}
            >
              <X size={19} />
            </button>
          </div>
          <div
            className={styles.paper}
            key={image}
            lang={language}
            tabIndex={0}
          >
            {textMode || failed === image ? (
              <article style={{ fontSize: zoom + "%" }}>
                <h2>{current.title}</h2>
                {current.text.split("\n\n").map((s, i) => (
                  <p key={i}>{s}</p>
                ))}
              </article>
            ) : (
              <>
                <img
                  src={image}
                  style={{ width: zoom + "%" }}
                  alt={current.title + " · " + page + " / " + pages.length}
                  onError={() => markFailed(image)}
                />
                <span className="sr-only">{current.text}</span>
              </>
            )}
          </div>
        </section>
      )}
      <aside className={styles.install}>
        <div>
          <h2>{tr("Take Eden with you", "Emportez Eden avec vous")}</h2>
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
