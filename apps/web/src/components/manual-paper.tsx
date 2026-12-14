"use client";

import { useLayoutEffect, useRef, useState, useEffect } from "react";
import { publicPath } from "@/lib/base-path";
import type { Locale } from "@/lib/api";
import { useLowData } from "./display-controls";
import styles from "./manual.module.css";

type Chapters = Record<Locale, { pages: { title: string; text: string }[] }>;
type Sheet = {
  language: Locale;
  page: number;
  mode: "image" | "text" | "fallback";
  picture?: HTMLImageElement;
};
type Props = {
  guide: Chapters;
  locale: Locale;
  language: Locale;
  page: number;
  zoom: number;
  textMode: boolean;
};
function source(language: Locale, page: number) {
  return publicPath("/manual/" + language + "/" + page + ".webp");
}

// Reuse the exact decoded element, even when the server disallows HTTP caching.
function picture(
  pool: Map<string, HTMLImageElement>,
  url: string,
  preload = false,
) {
  const cached = pool.get(url);
  if (cached) {
    if (!preload) cached.fetchPriority = "high";
    return cached;
  }
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = preload ? "low" : "high";
  image.src = url;
  pool.set(url, image);
  return image;
}

export function ManualPaper({
  guide,
  locale,
  language,
  page,
  zoom,
  textMode,
}: Props) {
  const lowData = useLowData();
  const pool = useRef(new Map<string, HTMLImageElement>());
  const paper = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Sheet | null>(null);
  const [attempt, retry] = useState(0);
  const url = source(language, page);
  const count = guide[language].pages.length;
  const pending =
    !shown ||
    shown.language !== language ||
    shown.page !== page ||
    (shown.mode === "text" && !textMode);

  useLayoutEffect(() => {
    if (textMode) {
      setShown({ language, page, mode: "text" });
      return;
    }
    let live = true;
    const images = pool.current;
    const image = picture(images, url);
    // Keep the previous sheet in place until the requested pixels are ready.
    image.decode().then(
      () => {
        if (live) setShown({ language, page, mode: "image", picture: image });
      },
      () => {
        if (images.get(url) === image) images.delete(url);
        if (live) setShown({ language, page, mode: "fallback" });
      },
    );
    return () => {
      live = false;
    };
  }, [language, page, url, textMode, attempt]);

  // Limit decoded pages to a sliding window. Text and data-saving modes never
  // initiate speculative requests. A failed prefetch can be retried on demand.
  useEffect(() => {
    const images = pool.current;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    const warm = !lowData && !connection?.saveData && !textMode;
    const neighbors = warm
      ? [page + 1, page - 1]
          .filter((n) => n > 0 && n <= count)
          .map((n) => source(language, n))
      : [];
    for (const key of images.keys()) {
      if (key !== url && !neighbors.includes(key)) images.delete(key);
    }
    if (pending || shown?.mode !== "image") return;
    for (const key of neighbors) {
      if (images.has(key)) continue;
      const next = picture(images, key, true);
      next.decode().catch(() => {
        if (images.get(key) === next) images.delete(key);
      });
    }
  }, [count, language, page, url, lowData, textMode, pending, shown]);

  // Swap and reset the viewport within the same paint. The toolbar, keyboard
  // focus and outer document keep their positions, including at high zoom.
  useLayoutEffect(() => {
    if (!shown) return;
    if (shown.picture && canvas.current) {
      const pages = guide[shown.language].pages;
      shown.picture.alt =
        pages[shown.page - 1].title + " · " + shown.page + " / " + pages.length;
      canvas.current.replaceChildren(shown.picture);
    }
    paper.current?.scrollTo({ left: 0, top: 0, behavior: "instant" });
  }, [shown, guide]);

  const chapter = shown && guide[shown.language].pages[shown.page - 1];
  const fr = locale === "fr";
  return (
    <div className={styles.frame}>
      <div
        ref={paper}
        className={styles.paper}
        data-scroll="paper"
        tabIndex={0}
        lang={shown?.language ?? language}
        aria-busy={pending}
        aria-label={fr ? "Page du manuel" : "Manual page"}
        role="group"
      >
        {shown &&
          chapter &&
          (shown.picture ? (
            <>
              <div
                ref={canvas}
                className={styles.canvas}
                style={{ width: zoom + "%" }}
              />
              <span className="sr-only">{chapter.text}</span>
            </>
          ) : (
            <article style={{ fontSize: zoom + "%" }}>
              {shown.mode === "fallback" && (
                <div lang={locale} className={styles.fallback} role="status">
                  {fr
                    ? "Illustration indisponible. Le texte reste accessible."
                    : "Page image unavailable. You can still read the text."}
                  <button type="button" onClick={() => retry((n) => n + 1)}>
                    {fr ? "Réessayer" : "Try again"}
                  </button>
                </div>
              )}
              <h2>{chapter.title}</h2>
              {chapter.text.split("\n\n").map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </article>
          ))}
      </div>
      {pending && (
        <span className={styles.loading} role="status">
          {fr ? "Chargement de la page " : "Loading page "}
          {page}…
        </span>
      )}
    </div>
  );
}
