"use client";
import { Citation } from "./citation";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  FileText,
  LockKeyhole,
  NotebookPen,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  api,
  ApiError,
  localize,
  type Locale,
  type Page,
  type Resource,
} from "@/lib/api";
import css from "./private-library.module.css";

type Reader = {
  userId: string;
  locale: Locale;
  tr: (en: string, fr: string) => string;
};
type Card = Resource & {
  author: string;
  revision: string | null;
  bookmarked: boolean;
  annotated: boolean;
};
type Entry = {
  resource: Resource & { author: string };
  revision: string | null;
  annotation: string | null;
  bookmarked: boolean;
};
type Filter = "all" | "saved" | "notes";
const path = (id: string) => "/library/" + id + "/";
const privateQuery = {
  gcTime: 0,
  staleTime: 0,
  refetchOnWindowFocus: true,
  retry: false,
};

function failure(error: unknown, tr: Reader["tr"]) {
  if (error instanceof ApiError && error.status === 409)
    return tr(
      "Another session changed this item. Review the latest version before saving.",
      "Une autre session a modifié cet élément. Vérifiez la dernière version avant d’enregistrer.",
    );
  if (error instanceof ApiError && [403, 404].includes(error.status))
    return tr(
      "Access unavailable. Check your sign-in and permissions.",
      "Accès indisponible. Vérifiez votre connexion et vos droits.",
    );
  return tr(
    "Could not reach the library. Please try again.",
    "La bibliothèque est inaccessible. Réessayez.",
  );
}

export function PrivateLibrary({
  search,
  ...reader
}: Reader & { search: string }) {
  const { userId, locale, tr } = reader;
  const cache = useQueryClient();
  const [mode, setMode] = useState<Filter>("all");
  const [cursor, setCursor] = useState({ search, page: 1 });
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const page = cursor.search === search ? cursor.page : 1;
  const query = new URLSearchParams({
    filter: mode,
    search: search.trim().slice(0, 200),
    page: String(page),
  });
  const books = useQuery({
    ...privateQuery,
    queryKey: ["shelf", userId, query.toString()],
    queryFn: ({ signal }) =>
      api<Page<Card>>("/library/?" + query.toString(), { signal }),
  });
  const tabs = [
    ["all", tr("All resources", "Toutes les ressources"), BookOpen],
    ["saved", tr("Bookmarks", "Favoris"), Bookmark],
    ["notes", tr("My notes", "Mes notes"), NotebookPen],
  ] as const;
  function choose(filter: Filter) {
    setMode(filter);
    setCursor({ search, page: 1 });
    setError("");
  }
  async function refresh() {
    // A removal can also remove the last item on a filtered page.
    if (mode !== "all" && page > 1 && books.data?.results.length === 1)
      setCursor({ search, page: page - 1 });
    await cache.invalidateQueries({ queryKey: ["shelf", userId] });
  }
  async function bookmark(book: Card) {
    setBusy(book.id);
    setError("");
    try {
      await api<void>(path(book.id), {
        method: "PATCH",
        body: JSON.stringify({
          revision: book.revision,
          bookmarked: !book.bookmarked,
        }),
      });
    } catch (e) {
      setError(failure(e, tr));
    } finally {
      await refresh();
      setBusy("");
    }
  }
  return (
    <>
      <header className="page-title">
        <span className="eyebrow">
          {tr("UFALME LIBRARY", "BIBLIOTHÈQUE UFALME")}
        </span>
        <h1>{tr("Your reading room", "Votre espace de lecture")}</h1>
        <p>
          {tr(
            "Bookmark resources and keep a private note alongside each text.",
            "Ajoutez des ressources à vos favoris et gardez une note privée à côté de chaque texte.",
          )}
        </p>
      </header>
      <div
        className={css.filters}
        role="group"
        aria-label={tr("Filter resources", "Filtrer les ressources")}
      >
        {tabs.map(([value, label, Icon]) => (
          <button
            key={value}
            aria-pressed={mode === value}
            onClick={() => choose(value)}
          >
            <Icon size={16} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className={css.message}>
          {error}
        </p>
      )}
      {books.isPending ? (
        <p aria-busy="true" role="status" className={css.message}>
          {tr("Loading resources…", "Chargement des ressources…")}
        </p>
      ) : books.isError ? (
        <div className={css.message} role="alert">
          <p>{failure(books.error, tr)}</p>
          <Button
            variant="outline"
            onClick={() => (page > 1 ? choose(mode) : books.refetch())}
          >
            {tr("Try again", "Réessayer")}
          </Button>
        </div>
      ) : (
        <>
          {!books.data.results.length && (
            <div className={css.message} role="status">
              <p>
                {search.trim()
                  ? tr(
                      "No resources match your search.",
                      "Aucune ressource ne correspond à votre recherche.",
                    )
                  : mode === "saved"
                    ? tr(
                        "Bookmark a resource to find it here.",
                        "Ajoutez une ressource aux favoris pour la retrouver ici.",
                      )
                    : mode === "notes"
                      ? tr(
                          "Open a resource and save a private note to see it here.",
                          "Ouvrez une ressource et enregistrez une note privée pour la retrouver ici.",
                        )
                      : tr(
                          "No resources available yet.",
                          "Aucune ressource disponible pour le moment.",
                        )}
              </p>
              {mode !== "all" && (
                <Button variant="outline" onClick={() => choose("all")}>
                  {tr("Explore all resources", "Voir toutes les ressources")}
                </Button>
              )}
            </div>
          )}
          <div className="resource-grid">
            {books.data.results.map((book, i) => (
              <article className="resource-card" key={book.id}>
                <div
                  className={"resource-cover resource-cover-" + (i % 3)}
                  aria-hidden="true"
                >
                  <FileText size={42} strokeWidth={1} />
                  <span>
                    UFALME
                    <br />
                    COLLECTION
                  </span>
                </div>
                <div className={css.card}>
                  <div className={css.meta}>
                    <span>{book.author}</span>
                    <button
                      aria-label={
                        book.bookmarked
                          ? tr("Remove bookmark", "Retirer des favoris")
                          : tr("Add bookmark", "Ajouter aux favoris")
                      }
                      disabled={Boolean(busy)}
                      aria-busy={busy === book.id}
                      onClick={() => bookmark(book)}
                    >
                      <Bookmark
                        size={19}
                        fill={book.bookmarked ? "currentColor" : "none"}
                        aria-hidden
                      />
                    </button>
                  </div>
                  <h2>{localize(book, locale)}</h2>
                  <p>
                    {locale === "fr" ? book.description_fr : book.description}
                  </p>
                  <div className="resource-license">
                    <ShieldCheck size={15} aria-hidden />
                    {book.license}
                  </div>
                  <div className={css.actions}>
                    <Button
                      variant="outline"
                      onClick={() => setSelected(book.id)}
                      disabled={busy === book.id}
                    >
                      {tr("Read resource", "Lire la ressource")}
                      <ArrowUpRight size={16} aria-hidden />
                    </Button>
                    {book.annotated && (
                      <span className={css.tag}>
                        <NotebookPen size={14} aria-hidden />
                        {tr("Note", "Note")}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {(books.data.previous || books.data.next) && (
            <nav
              className={css.actions}
              aria-label={tr("Library pages", "Pages de la bibliothèque")}
            >
              <Button
                variant="outline"
                disabled={!books.data.previous}
                onClick={() => setCursor({ search, page: page - 1 })}
              >
                {tr("Previous", "Précédente")}
              </Button>
              <span aria-current="page">
                {tr("Page", "Page")} {page}
              </span>
              <Button
                variant="outline"
                disabled={!books.data.next}
                onClick={() => setCursor({ search, page: page + 1 })}
              >
                {tr("Next", "Suivante")}
              </Button>
            </nav>
          )}
        </>
      )}
      {selected && (
        <ReadingDialog
          {...reader}
          id={selected}
          close={() => setSelected("")}
          refresh={refresh}
        />
      )}
    </>
  );
}

function ReadingDialog({
  id,
  userId,
  locale,
  tr,
  close,
  refresh,
}: Reader & {
  id: string;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<{
    text: string;
    revision: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const entry = useQuery({
    ...privateQuery,
    queryKey: ["reading", userId, id],
    queryFn: ({ signal }) => api<Entry>(path(id), { signal }),
  });
  const data = entry.isSuccess ? entry.data : null;
  const text = draft?.text ?? data?.annotation ?? "";
  const stale = draft && data && draft.revision !== data.revision;
  const dirty = draft && text !== (data?.annotation ?? "");
  function discard() {
    return (
      !dirty ||
      window.confirm(
        tr(
          "Discard your unsaved note?",
          "Abandonner les modifications de votre note ?",
        ),
      )
    );
  }
  async function save(value: string | null) {
    if (!data || busy || stale) return;
    if (
      value === null &&
      !window.confirm(
        tr(
          "Permanently delete this note?",
          "Supprimer définitivement cette note ?",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api<void>(path(id), {
        method: "PATCH",
        body: JSON.stringify({ revision: data.revision, annotation: value }),
      });
      await Promise.all([entry.refetch(), refresh()]);
      setDraft(null);
      setNotice(
        value === null
          ? tr("Note deleted", "Note supprimée")
          : tr("Note saved", "Note enregistrée"),
      );
    } catch (e) {
      setError(failure(e, tr));
      if (e instanceof ApiError && [403, 404, 409].includes(e.status))
        await Promise.all([entry.refetch(), refresh()]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && discard()) close();
      }}
      title={
        data
          ? localize(data.resource, locale)
          : tr("Reading room", "Espace de lecture")
      }
      description={
        data
          ? data.resource.author + " · " + data.resource.license
          : tr("Personal library", "Bibliothèque personnelle")
      }
    >
      {data ? (
        <>
          <div className={"prose resource-reading " + css.reading} tabIndex={0}>
            {(locale === "fr" ? data.resource.body_fr : data.resource.body)
              ?.split("\n\n")
              .map((p, i) => (
                <p key={i}>{p}</p>
              ))}
          </div>
          <Citation book={data.resource} locale={locale} />
          <form
            className={css.note}
            onSubmit={(event) => {
              event.preventDefault();
              void save(text.trim());
            }}
          >
            <label htmlFor="reading-note">
              <LockKeyhole size={16} aria-hidden />
              {tr("Private note", "Note privée")}
            </label>
            <textarea
              id="reading-note"
              value={text}
              rows={5}
              maxLength={5000}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              aria-describedby="reading-limit"
              placeholder={tr(
                "What would you like to remember?",
                "Que souhaitez-vous retenir ?",
              )}
              onChange={(e) => {
                setDraft({
                  text: e.target.value,
                  revision: draft ? draft.revision : data.revision,
                });
                setNotice("");
                setError("");
              }}
            />
            <span id="reading-limit">{text.length} / 5 000</span>
            {stale ? (
              <div role="alert">
                <p>
                  {tr(
                    "This note changed elsewhere. Copy your draft before loading the latest version.",
                    "Cette note a changé ailleurs. Copiez votre brouillon avant de charger la dernière version.",
                  )}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (discard()) {
                      setDraft(null);
                      setError("");
                    }
                  }}
                >
                  {tr("Load latest version", "Charger la dernière version")}
                </Button>
              </div>
            ) : (
              error && <p role="alert">{error}</p>
            )}
            <div className={css.actions}>
              <Button
                type="submit"
                disabled={busy || !dirty || !text.trim() || Boolean(stale)}
              >
                {tr("Save note", "Enregistrer la note")}
              </Button>
              {data.annotation && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || Boolean(stale)}
                  onClick={() => save(null)}
                >
                  {tr("Delete note", "Supprimer la note")}
                </Button>
              )}
            </div>
            <p role="status">{notice}</p>
          </form>
        </>
      ) : entry.isError ? (
        <div className={css.message} role="alert">
          <p>{failure(entry.error, tr)}</p>
          <Button variant="outline" onClick={() => entry.refetch()}>
            {tr("Try again", "Réessayer")}
          </Button>
        </div>
      ) : (
        <p role="status" aria-busy="true">
          {tr("Opening resource…", "Ouverture de la ressource…")}
        </p>
      )}
    </Dialog>
  );
}
