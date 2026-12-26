"use client";

import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowDownToLine,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Locale } from "@/lib/api";
import { FullscreenButton, ManualWindow } from "./manual-window";
import {
  BookFailure,
  bookError,
  filePath,
  requestBook,
  type Edition,
  type Tr,
} from "./bookshop-access";
import styles from "./manual.module.css";
import css from "./bookshop.module.css";

type ReaderProps = {
  book: Edition;
  locale: Locale;
  tr: Tr;
  opener: RefObject<HTMLButtonElement | null>;
  download: () => void;
  downloadBusy: boolean;
  downloadMessage: string;
  close: () => void;
};

function usePrivatePDF(id: string, attempt: number) {
  const [pdf, setPDF] = useState<PDFDocumentProxy>();
  const [error, setError] = useState<BookFailure>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let task: PDFDocumentLoadingTask | undefined;
    setPDF(undefined);
    setError(undefined);
    async function open() {
      // Load locally hosted PDF.js only for authorized reading. Do not give
      // it a remote URL or let page changes cause additional PDF requests.
      const engine = await import("pdfjs-dist");
      if (signal.aborted) return;
      engine.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const data = await requestBook(id, "read", signal);
      if (signal.aborted) return;
      task = engine.getDocument({
        data,
        useWorkerFetch: false,
        useWasm: false,
        enableXfa: false,
        canvasMaxAreaInBytes: 32 * 1024 * 1024,
        verbosity: engine.VerbosityLevel.ERRORS,
      });
      const doc = await task.promise;
      if (!signal.aborted) setPDF(doc);
    }
    void open().catch((reason) => {
      if (!signal.aborted)
        setError(reason instanceof BookFailure ? reason : new BookFailure(415));
    });
    return () => {
      controller.abort();
      void task?.destroy().catch(() => {});
    };
  }, [id, attempt]);
  return { pdf, error };
}

function PageContent({
  pdf,
  page,
  zoom,
  textMode,
  tr,
}: {
  pdf: PDFDocumentProxy;
  page: number;
  zoom: number;
  textMode: boolean;
  tr: Tr;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const paper = pane.current!;
    const observer = new ResizeObserver(([entry]) =>
      resize(Math.floor(entry.contentRect.width)),
    );
    observer.observe(paper);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    let disposed = false;
    let render: RenderTask | undefined;
    setLoading(true);
    setFailed(false);
    async function paint() {
      const current = await pdf.getPage(page);
      if (disposed) return;
      try {
        let content: HTMLElement;
        if (textMode) {
          const extracted = await current.getTextContent();
          const article = document.createElement("article");
          const paragraph = document.createElement("p");
          paragraph.textContent =
            extracted.items
              .map((item) =>
                "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
              )
              .join("")
              .trim() ||
            tr(
              "No extractable text on this page.",
              "Cette page ne contient pas de texte extractible.",
            );
          article.appendChild(paragraph);
          article.style.fontSize = zoom + "%";
          content = article;
        } else {
          const base = current.getViewport({ scale: 1 });
          // Bound the size of the canvas on high-DPI devices and large zooms.
          const cssWidth = (Math.min(width, 1000) * zoom) / 100;
          const scale = Math.min(
            (cssWidth * Math.min(devicePixelRatio || 1, 2)) / base.width,
            Math.sqrt(5_000_000 / (base.width * base.height)),
            4096 / Math.max(base.width, base.height),
          );
          const viewport = current.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.width = cssWidth + "px";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", tr("Page ", "Page ") + page);
          render = current.render({ canvas, viewport });
          await render.promise;
          content = canvas;
        }
        // Keep the last complete page visible until the new frame is ready.
        if (disposed) return;
        sheet.current?.replaceChildren(content);
        pane.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
      } finally {
        current.cleanup();
      }
    }
    void paint()
      .catch(() => {
        if (!disposed) {
          sheet.current?.replaceChildren();
          setFailed(true);
        }
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
      render?.cancel();
    };
  }, [pdf, page, zoom, width, textMode, tr]);

  return (
    <>
      <div
        ref={pane}
        tabIndex={0}
        data-scroll="paper"
        className={styles.paper}
        role="group"
        aria-label={tr("Book page", "Page du livre")}
        aria-busy={loading}
      >
        <div ref={sheet} className={css.sheet} />
        {failed && (
          <p role="alert" className={css.explanation}>
            {bookError(new BookFailure(415), tr)}
          </p>
        )}
      </div>
      {loading && (
        <div role="status" className={styles.loading}>
          {tr("Loading page ", "Chargement de la page ")}
          {page}…
        </div>
      )}
    </>
  );
}

export function BookReader({
  book,
  locale,
  tr,
  opener,
  close,
  download,
  downloadBusy,
  downloadMessage,
}: ReaderProps) {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [textMode, setTextMode] = useState(false);
  const [attempt, retry] = useState(0);
  const { pdf, error } = usePrivatePDF(book.id, attempt);
  const count = pdf?.numPages ?? book.pages;
  const step = (delta: number) =>
    setPage((n) => Math.max(1, Math.min(count, n + delta)));
  const toggleText = textMode
    ? tr("Illustrated", "Illustrations")
    : tr("Text", "Texte");
  const save = tr("Download PDF", "Télécharger le PDF");
  const openNative = tr(
    "Open with the device’s PDF reader",
    "Ouvrir avec le lecteur PDF de l’appareil",
  );

  // Clear the protected view on navigation, including a trip through bfcache.
  useEffect(() => {
    window.addEventListener("pagehide", close);
    return () => window.removeEventListener("pagehide", close);
  }, [close]);

  return (
    <ManualWindow locale={locale} opener={opener} onStep={step} onClose={close}>
      <div className={styles.tools}>
        <strong
          lang={book.language}
          className={css.readerTitle}
          title={book.title}
        >
          {book.title}
        </strong>
        <div className={styles.pager}>
          <button
            type="button"
            aria-label={tr("Previous page", "Page précédente")}
            disabled={page === 1}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <select
            aria-label={tr("Choose a page", "Choisir une page")}
            value={page}
            onChange={(e) => setPage(Number(e.target.value))}
          >
            {Array.from({ length: count }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / {count}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={tr("Next page", "Page suivante")}
            disabled={page === count}
            onClick={() => step(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <div className={styles.commands}>
          <div className={styles.zoom}>
            <button
              type="button"
              aria-label={tr("Zoom out", "Réduire")}
              disabled={zoom === 75}
              onClick={() => setZoom(zoom - 25)}
            >
              <ZoomOut size={17} />
            </button>
            <button
              type="button"
              aria-label={
                zoom + "% · " + tr("Reset zoom", "Réinitialiser le zoom")
              }
              onClick={() => setZoom(100)}
            >
              {zoom}%
            </button>
            <button
              type="button"
              aria-label={tr("Zoom in", "Agrandir")}
              disabled={zoom === 250}
              onClick={() => setZoom(zoom + 25)}
            >
              <ZoomIn size={17} />
            </button>
          </div>
          <button
            type="button"
            title={toggleText}
            aria-label={toggleText}
            aria-pressed={textMode}
            onClick={() => setTextMode(!textMode)}
          >
            {textMode ? <BookOpenText size={17} /> : <FileText size={17} />}
            <span>{toggleText}</span>
          </button>
          <button
            type="button"
            disabled={downloadBusy}
            title={save}
            aria-label={save}
            onClick={download}
          >
            <ArrowDownToLine size={18} />
          </button>
          <a
            href={filePath(book.id, "read")}
            title={openNative}
            aria-label={openNative}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={17} />
          </a>
          <FullscreenButton locale={locale} />
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={tr("Close reader", "Fermer le lecteur")}
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      <div className={styles.frame}>
        {error ? (
          <div role="alert" className={css.explanation}>
            <p>{bookError(error, tr)}</p>
            <button type="button" onClick={() => retry(attempt + 1)}>
              {tr("Try again", "Réessayer")}
            </button>
            {error.status === 415 && (
              <a
                href={filePath(book.id, "read")}
                target="_blank"
                rel="noopener noreferrer"
              >
                {openNative}
              </a>
            )}
          </div>
        ) : pdf ? (
          <PageContent {...{ pdf, page, zoom, textMode, tr }} />
        ) : (
          <p role="status" className={styles.loading}>
            {tr("Opening PDF…", "Ouverture du PDF…")}
          </p>
        )}
        {downloadMessage && (
          <p role="status" className={styles.notice}>
            {downloadMessage}
          </p>
        )}
      </div>
    </ManualWindow>
  );
}
