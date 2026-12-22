"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, Flag, PenLine, Send, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  api,
  ApiError,
  localize,
  type Locale,
  type Page,
  type User,
} from "@/lib/api";
import css from "./teachers.module.css";
import { isPages } from "@/lib/base-path";

type Translate = (en: string, fr: string) => string;
type Props = { locale: Locale; tr: Translate; user?: User; onAuth: () => void };
type View = "published" | "mine" | "pending" | "reports";
type Material = {
  id: string;
  title: string;
  title_fr: string;
  description: string;
  description_fr: string;
  body: string;
  body_fr: string;
  author: string;
  kind: "worksheet" | "lesson-plan" | "reading";
  license: string;
};
type Publication = Material & {
  average: number | null;
  votes: number;
  my_score: number | null;
  mine: boolean;
};
type Revision = Material & {
  status:
    "draft" | "approved" | "rejected" | "pending" | "replaced" | "withdrawn";
  number: number;
  latest: boolean;
  review_note: string;
};
type Report = { id: string; reason: string; resource: Material };
type Queue = Page<Publication | Revision | Report> & {
  can_write: boolean;
  can_review: boolean;
};
type Action = {
  path: string;
  payload?: Record<string, unknown>;
  confirmation: string;
  redirect?: View;
};

function kindLabels(tr: Translate) {
  return {
    "lesson-plan": tr("Lesson plan", "Plan de leçon"),
    worksheet: tr("Worksheet", "Fiche d’exercices"),
    reading: tr("Reading", "Lecture"),
  };
}

function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}

function DraftForm({
  tr,
  base,
  save,
  busy,
  cancel,
}: {
  tr: Translate;
  base: Revision | null;
  save: (action: Action) => void;
  busy: boolean;
  cancel: () => void;
}) {
  return (
    <form
      className={css.draft}
      onSubmit={(event) =>
        save({
          path: "",
          redirect: "mine",
          confirmation: tr("Draft saved.", "Brouillon enregistré."),
          payload: { ...fields(event), based_on: base?.id },
        })
      }
    >
      <h2>
        {base
          ? tr("Revise material", "Réviser la ressource")
          : tr("New teaching material", "Nouvelle ressource pédagogique")}
      </h2>
      <p>
        {tr(
          "Use a public pen name. Keep learners’ identities, contact details and private information out of submissions.",
          "Utilisez un pseudonyme public. Évitez les identités des élèves, coordonnées et données privées.",
        )}
      </p>
      <div className={css.columns}>
        <label>
          {tr("Public byline", "Signature publique")}
          <input
            name="author"
            required
            maxLength={100}
            defaultValue={base?.author}
          />
        </label>
        <label>
          {tr("Material type", "Type de ressource")}
          <select name="kind" defaultValue={base?.kind}>
            {Object.entries(kindLabels(tr)).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={css.columns}>
        {(["en", "fr"] as const).map((lang) => {
          const french = lang === "fr";
          return (
            <fieldset key={lang}>
              <legend>
                {french
                  ? tr("French edition", "Version française")
                  : tr("English edition", "Version anglaise")}
              </legend>
              <label>
                {tr("Title", "Titre")}
                <input
                  lang={lang}
                  name={french ? "title_fr" : "title"}
                  required
                  maxLength={200}
                  defaultValue={french ? base?.title_fr : base?.title}
                />
              </label>
              <label>
                {tr("Short description", "Description courte")}
                <textarea
                  lang={lang}
                  name={french ? "description_fr" : "description"}
                  rows={3}
                  required
                  maxLength={500}
                  defaultValue={
                    french ? base?.description_fr : base?.description
                  }
                />
              </label>
              <label>
                {tr("Material and instructions", "Contenu et consignes")}
                <textarea
                  lang={lang}
                  name={french ? "body_fr" : "body"}
                  rows={8}
                  required
                  maxLength={30000}
                  defaultValue={french ? base?.body_fr : base?.body}
                />
              </label>
            </fieldset>
          );
        })}
      </div>
      <label>
        {tr("Public license", "Licence publique")}
        <select name="license" defaultValue={base?.license}>
          <option>CC BY 4.0</option>
          <option>CC BY-SA 4.0</option>
          <option>CC0 1.0</option>
        </select>
      </label>
      <a
        className={css.link}
        href="https://creativecommons.org/share-your-work/cclicenses/"
        rel="noopener noreferrer"
        target="_blank"
      >
        {tr(
          "Compare Creative Commons terms",
          "Comparer les licences Creative Commons",
        )}{" "}
        ↗
      </a>
      <label className={css.check}>
        <input type="checkbox" required name="rights_confirmed" value="true" />
        {tr(
          "I have permission to publish both editions under this license.",
          "J’ai le droit de publier les deux versions sous cette licence.",
        )}
      </label>
      <div className={css.row}>
        <Button type="submit" disabled={busy}>
          {tr("Save draft", "Enregistrer le brouillon")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          disabled={busy}
        >
          {tr("Cancel", "Annuler")}
        </Button>
      </div>
    </form>
  );
}

export function TeachersPage(props: Props) {
  // Remount on a session change so no editor state can pass to the next account.
  return <Hub key={props.user?.id ?? "guest"} {...props} />;
}

function Hub({ locale, tr, user, onAuth }: Props) {
  const [view, setView] = useState<View>("published");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Revision | null | undefined>();
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const client = useQueryClient();
  const queue = useQuery({
    queryKey: ["teachers", user?.id, view, page],
    queryFn: () => api<Queue>("/teachers/?view=" + view + "&page=" + page),
    retry: false,
  });

  function choose(next: View, number = 1) {
    setView(next);
    setPage(number);
    setExpanded(null);
    setNotice("");
    setDraft(undefined);
  }

  const mutation = useMutation({
    mutationFn: ({ path, payload }: Action) =>
      api("/teachers/" + path, {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      }),
    onMutate: () => setNotice(""),
    onSuccess: async (_result, action) => {
      if (action.redirect) choose(action.redirect);
      setNotice(action.confirmation);
      await Promise.all(
        ["teachers", "resources"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 403) {
        setNotice(
          tr(
            "Access denied. Check your account permissions.",
            "Accès refusé. Vérifiez vos autorisations.",
          ),
        );
      } else {
        setNotice(
          tr(
            "Unable to save. Check the fields and reload the queue to see recent changes.",
            "Enregistrement impossible. Vérifiez les champs puis actualisez la liste pour voir les changements récents.",
          ),
        );
      }
    },
  });
  const send = mutation.mutate;
  const busy = mutation.isPending;
  const tabs: Record<View, string> = {
    published: tr("Shared resources", "Ressources partagées"),
    mine: tr("My versions", "Mes versions"),
    pending: tr("Review queue", "À vérifier"),
    reports: tr("Reports", "Signalements"),
  };
  const states = {
    draft: tr("Draft", "Brouillon"),
    pending: tr("In review", "En révision"),
    approved: tr("Published", "Publié"),
    rejected: tr("Changes needed", "Révision demandée"),
    replaced: tr("Previous version", "Version précédente"),
    withdrawn: tr("Withdrawn", "Retiré"),
  };
  const data = queue.data;
  const enabled: View[] = ["published"];
  if (data?.can_write) enabled.push("mine");
  if (data?.can_review) enabled.push("pending", "reports");

  return (
    <section className={css.hub}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("UFALME · TEACHERS HUB", "UFALME · ESPACE ENSEIGNANTS")}
        </span>
        <h1>
          {tr(
            "Materials for your classroom",
            "Des ressources pour votre classe",
          )}
        </h1>
        <p>
          {tr(
            "Find a lesson to adapt or a reading to discuss. Check the license before sharing a copy.",
            "Trouvez une leçon à adapter ou une lecture à discuter. Vérifiez la licence avant de partager un exemplaire.",
          )}
        </p>
      </div>
      {notice && (
        <p className={css.notice} role={mutation.isError ? "alert" : "status"}>
          {notice}
        </p>
      )}
      {draft !== undefined ? (
        <DraftForm
          base={draft}
          save={send}
          tr={tr}
          busy={busy}
          cancel={() => setDraft(undefined)}
        />
      ) : (
        <>
          <div className={css.toolbar}>
            <div className={css.row}>
              {enabled.map((key) => (
                <button
                  className={css.tab}
                  key={key}
                  aria-pressed={view === key}
                  disabled={busy}
                  onClick={() => choose(key)}
                >
                  {tabs[key]}
                </button>
              ))}
            </div>
            {data?.can_write && (
              <Button
                disabled={busy}
                onClick={() => {
                  setNotice("");
                  setDraft(null);
                }}
              >
                <PenLine size={16} />
                {tr("Create material", "Créer une ressource")}
              </Button>
            )}
            {!user && !isPages && (
              <Button variant="outline" onClick={onAuth}>
                {tr("Sign in to contribute", "Se connecter pour participer")}
              </Button>
            )}
          </div>
          {queue.isPending && (
            <p role="status">
              {tr("Loading materials…", "Chargement des ressources…")}
            </p>
          )}
          {queue.isError && (
            <div role="alert">
              <p>
                {tr(
                  "This list is unavailable.",
                  "Cette liste est indisponible.",
                )}
              </p>
              <Button
                onClick={() => (page > 1 ? choose(view) : queue.refetch())}
              >
                {tr("Reload list", "Actualiser la liste")}
              </Button>
            </div>
          )}
          {data && !data.count && (
            <p className={css.notice}>
              {tr(
                "There are no items in this list yet.",
                "Cette liste est vide pour le moment.",
              )}
            </p>
          )}
          {data?.results.map((item) => {
            const material = "resource" in item ? item.resource : item;
            const open = expanded === item.id;
            return (
              <article key={item.id} className={css.card}>
                <div className={css.row}>
                  <span className={css.kind}>
                    {kindLabels(tr)[material.kind]}
                  </span>
                  <span>{material.license}</span>
                  {"status" in item && (
                    <span>
                      {states[item.status]} · v{item.number}
                    </span>
                  )}
                  {"votes" in item && (
                    <span className={css.score}>
                      <Star size={15} />
                      {item.votes
                        ? new Intl.NumberFormat(locale, {
                            maximumFractionDigits: 1,
                          }).format(item.average ?? 0) +
                          " / 5 (" +
                          item.votes +
                          ")"
                        : tr("No ratings", "Aucune note")}
                    </span>
                  )}
                </div>
                <h2>{localize(material, locale)}</h2>
                <p>
                  {locale === "fr"
                    ? material.description_fr
                    : material.description}
                </p>
                <p className={css.byline}>
                  {tr("By ", "Par ")}
                  {material.author}
                </p>
                {"review_note" in item && item.review_note && (
                  <p className={css.note}>
                    {tr("Reviewer feedback", "Avis du comité")} ·{" "}
                    {item.review_note}
                  </p>
                )}
                {"reason" in item && (
                  <p className={css.note}>
                    {tr("Reported concern", "Motif du signalement")} ·{" "}
                    {item.reason}
                  </p>
                )}
                <Button
                  variant="ghost"
                  aria-expanded={open}
                  onClick={() => setExpanded(open ? null : item.id)}
                >
                  <BookOpen size={16} />
                  {open
                    ? tr("Close material", "Fermer la ressource")
                    : tr("Read material", "Lire la ressource")}
                  <ChevronDown size={15} />
                </Button>
                {open && (
                  <div className={css.reader}>
                    <p>{locale === "fr" ? material.body_fr : material.body}</p>
                    <details>
                      <summary>
                        {tr("Read in French", "Lire en anglais")}
                      </summary>
                      <div lang={locale === "fr" ? "en" : "fr"}>
                        <h3>
                          {locale === "fr" ? material.title : material.title_fr}
                        </h3>
                        <p>
                          {locale === "fr"
                            ? material.description
                            : material.description_fr}
                        </p>
                        <p>
                          {locale === "fr" ? material.body : material.body_fr}
                        </p>
                      </div>
                    </details>
                    {"votes" in item && user && (
                      <>
                        {!item.mine && (
                          <form
                            className={css.row}
                            onSubmit={(event) =>
                              send({
                                path: item.id + "/rate/",
                                payload: fields(event),
                                confirmation: tr(
                                  "Rating saved.",
                                  "Note enregistrée.",
                                ),
                              })
                            }
                          >
                            <label>
                              {tr("Your rating", "Votre note")}
                              <select
                                name="score"
                                defaultValue={item.my_score ?? ""}
                                required
                              >
                                <option value="">
                                  {tr("Choose", "Choisir")}
                                </option>
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <option key={n} value={n}>
                                    {n} / 5
                                  </option>
                                ))}
                              </select>
                            </label>
                            <Button
                              disabled={busy}
                              variant="outline"
                              type="submit"
                            >
                              {tr("Save rating", "Enregistrer la note")}
                            </Button>
                          </form>
                        )}
                        <details>
                          <summary>
                            <Flag size={14} />
                            {tr("Report a problem", "Signaler un problème")}
                          </summary>
                          <form
                            onSubmit={(event) =>
                              send({
                                path: item.id + "/report/",
                                payload: fields(event),
                                confirmation: tr(
                                  "Report sent for review.",
                                  "Signalement transmis.",
                                ),
                              })
                            }
                          >
                            <label>
                              {tr(
                                "Describe the issue without personal details",
                                "Indiquez le problème sans données personnelles",
                              )}
                              <textarea
                                required
                                maxLength={500}
                                rows={3}
                                name="reason"
                              />
                            </label>
                            <Button disabled={busy} type="submit">
                              {tr("Send report", "Envoyer le signalement")}
                            </Button>
                          </form>
                        </details>
                      </>
                    )}
                    {view === "pending" && (
                      <form
                        onSubmit={(event) =>
                          send({
                            path: item.id + "/review/",
                            payload: fields(event),
                            confirmation: tr(
                              "Review saved.",
                              "Décision enregistrée.",
                            ),
                            redirect: "pending",
                          })
                        }
                      >
                        <label>
                          {tr("Decision", "Décision")}
                          <select name="decision" required defaultValue="">
                            <option value="">
                              {tr(
                                "Choose after reviewing both editions",
                                "Choisir après vérification des deux versions",
                              )}
                            </option>
                            <option value="reject">
                              {tr(
                                "Request changes",
                                "Demander des modifications",
                              )}
                            </option>
                            <option value="approve">
                              {tr(
                                "Approve and publish in the library",
                                "Approuver et publier dans la bibliothèque",
                              )}
                            </option>
                          </select>
                        </label>
                        <label>
                          {tr(
                            "Feedback for the author",
                            "Commentaire pour l’auteur",
                          )}
                          <textarea
                            name="note"
                            rows={3}
                            required
                            maxLength={500}
                          />
                        </label>
                        <Button type="submit" disabled={busy}>
                          {tr("Confirm decision", "Confirmer la décision")}
                        </Button>
                      </form>
                    )}
                    {view === "reports" && (
                      <form
                        onSubmit={(event) =>
                          send({
                            path: item.id + "/resolve/",
                            payload: fields(event),
                            confirmation: tr(
                              "Report resolved.",
                              "Signalement traité.",
                            ),
                            redirect: "reports",
                          })
                        }
                      >
                        <label>
                          {tr("Action", "Action")}
                          <select name="decision" required defaultValue="">
                            <option value="">
                              {tr(
                                "Choose a resolution",
                                "Choisissez une décision",
                              )}
                            </option>
                            <option value="dismiss">
                              {tr(
                                "Dismiss this report",
                                "Classer ce signalement",
                              )}
                            </option>
                            <option value="remove">
                              {tr(
                                "Withdraw from Hub and library",
                                "Retirer de l’espace et de la bibliothèque",
                              )}
                            </option>
                          </select>
                        </label>
                        <Button type="submit" disabled={busy}>
                          {tr("Confirm action", "Confirmer l’action")}
                        </Button>
                      </form>
                    )}
                  </div>
                )}
                {view === "mine" &&
                  "status" in item &&
                  item.latest &&
                  item.status !== "pending" && (
                    <div className={css.row}>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setNotice("");
                          setDraft(item);
                        }}
                      >
                        <PenLine size={15} />
                        {tr(
                          "Create a new version",
                          "Créer une nouvelle version",
                        )}
                      </Button>
                      {item.status === "draft" && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            send({
                              path: item.id + "/submit/",
                              confirmation: tr(
                                "Sent for review.",
                                "Envoyé pour révision.",
                              ),
                            })
                          }
                        >
                          <Send size={15} />
                          {tr(
                            "Submit for review",
                            "Soumettre pour vérification",
                          )}
                        </Button>
                      )}
                    </div>
                  )}
              </article>
            );
          })}
          {data && (data.previous || data.next) && (
            <div className={css.row}>
              <Button
                variant="outline"
                disabled={!data.previous || busy}
                onClick={() => choose(view, page - 1)}
              >
                {tr("Previous", "Précédent")}
              </Button>
              <span>Page {page}</span>
              <Button
                variant="outline"
                disabled={!data.next || busy}
                onClick={() => choose(view, page + 1)}
              >
                {tr("Next", "Suivant")}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
