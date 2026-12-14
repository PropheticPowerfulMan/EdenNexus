"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, BookOpen, PenLine, Plus, Send } from "lucide-react";
import {
  api,
  ApiError,
  localize,
  type Locale,
  type Page,
  type User,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import css from "./studio.module.css";

export type Translate = (en: string, fr: string) => string;
type Props = { locale: Locale; tr: Translate; user?: User; onAuth: () => void };
type Lesson = {
  title: string;
  title_fr: string;
  body: string;
  body_fr: string;
};
type Question = {
  prompt: string;
  prompt_fr: string;
  first: string;
  first_fr: string;
  second: string;
  second_fr: string;
};
type Submission = {
  id: string;
  slug: string;
  title: string;
  title_fr: string;
  summary: string;
  summary_fr: string;
  category: string;
  duration_minutes: number;
  instructor_name: string;
  enrolled: number;
  feedback: string;
  status: "draft" | "review" | "published" | "archived";
  lessons: Lesson[];
  questions: (Question & { answer: "A" | "B" })[];
};
type Queue = Page<Submission> & { can_create: boolean; can_review: boolean };
type Save = {
  id?: string;
  fields: Record<string, unknown>;
  method?: "POST" | "PUT";
};
type Practice = {
  questions: Question[];
  attempt: { score: number; total: number; answers: string[] } | null;
};

function FormFields({
  tr,
  existing,
  save,
  cancel,
  busy,
}: {
  tr: Translate;
  existing: Submission | null;
  save: (value: Save) => void;
  cancel: () => void;
  busy: boolean;
}) {
  const [lessons, setLessons] = useState(existing?.lessons.length ?? 1);
  const [questions, setQuestions] = useState(existing?.questions.length ?? 0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (names: string[], prefix = "") =>
      Object.fromEntries(names.map((name) => [name, form.get(prefix + name)]));
    save({
      id: existing?.id,
      method: existing ? "PUT" : "POST",
      fields: {
        ...read([
          "title",
          "title_fr",
          "summary",
          "summary_fr",
          "category",
          "duration_minutes",
          "instructor_name",
          "distribution_confirmed",
        ]),
        lessons: Array.from({ length: lessons }, (_, i) =>
          read(["title", "title_fr", "body", "body_fr"], "l" + i),
        ),
        questions: Array.from({ length: questions }, (_, i) =>
          read(
            [
              "prompt",
              "prompt_fr",
              "first",
              "first_fr",
              "second",
              "second_fr",
              "answer",
            ],
            "q" + i,
          ),
        ),
      },
    });
  }

  return (
    <form className={css.card} onSubmit={submit}>
      <h2>
        {existing
          ? tr("Edit draft", "Modifier le brouillon")
          : tr("New public course", "Nouveau cours public")}
      </h2>
      <p>
        {tr(
          "Both editions will be public after approval. Use a public byline and exclude personal information.",
          "Après validation, les deux versions seront publiques. Utilisez une signature publique et évitez les données personnelles.",
        )}
      </p>
      <fieldset disabled={busy}>
        <div className={css.grid}>
          <label>
            {tr("Public instructor name", "Nom public de l’enseignant")}
            <input
              name="instructor_name"
              required
              maxLength={100}
              defaultValue={existing?.instructor_name}
            />
          </label>
          <label>
            {tr("Category", "Catégorie")}
            <select
              name="category"
              defaultValue={existing?.category ?? "academy"}
            >
              <option value="academy">{tr("Academy", "Académie")}</option>
              <option value="discipleship">
                {tr("Discipleship", "Discipulat")}
              </option>
              <option value="heritage">
                {tr("African heritage", "Patrimoine africain")}
              </option>
            </select>
          </label>
          <label>
            {tr("Duration in minutes", "Durée en minutes")}
            <input
              name="duration_minutes"
              type="number"
              min="1"
              max="7200"
              required
              defaultValue={existing?.duration_minutes ?? 30}
            />
          </label>
        </div>
        <div className={css.grid}>
          {(["en", "fr"] as const).map((lang) => (
            <div key={lang}>
              <h3>
                {lang === "en"
                  ? tr("English", "Anglais")
                  : tr("French", "Français")}
              </h3>
              <label>
                {tr("Course title", "Titre du cours")} ({lang.toUpperCase()})
                <input
                  lang={lang}
                  name={lang === "en" ? "title" : "title_fr"}
                  required
                  maxLength={200}
                  defaultValue={
                    lang === "en" ? existing?.title : existing?.title_fr
                  }
                />
              </label>
              <label>
                {tr("Summary", "Résumé")} ({lang.toUpperCase()})
                <textarea
                  lang={lang}
                  name={lang === "en" ? "summary" : "summary_fr"}
                  required
                  rows={3}
                  maxLength={1200}
                  defaultValue={
                    lang === "en" ? existing?.summary : existing?.summary_fr
                  }
                />
              </label>
            </div>
          ))}
        </div>
        {Array.from({ length: lessons }, (_, i) => (
          <fieldset className={css.group} key={"lesson" + i}>
            <legend>
              {tr("Lesson", "Leçon")} {i + 1}
            </legend>
            <div className={css.grid}>
              {(["en", "fr"] as const).map((lang) => (
                <div key={lang}>
                  <label>
                    {tr("Lesson title", "Titre de la leçon")} (
                    {lang.toUpperCase()})
                    <input
                      lang={lang}
                      required
                      name={"l" + i + (lang === "en" ? "title" : "title_fr")}
                      maxLength={200}
                      defaultValue={
                        lang === "en"
                          ? existing?.lessons[i]?.title
                          : existing?.lessons[i]?.title_fr
                      }
                    />
                  </label>
                  <label>
                    {tr("Lesson text", "Contenu de la leçon")} (
                    {lang.toUpperCase()})
                    <textarea
                      lang={lang}
                      required
                      rows={5}
                      name={"l" + i + (lang === "en" ? "body" : "body_fr")}
                      maxLength={12000}
                      defaultValue={
                        lang === "en"
                          ? existing?.lessons[i]?.body
                          : existing?.lessons[i]?.body_fr
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        <div className={css.actions}>
          <Button
            type="button"
            variant="outline"
            disabled={lessons >= 10}
            onClick={() => setLessons(lessons + 1)}
          >
            <Plus size={16} />
            {tr("Add lesson", "Ajouter une leçon")}
          </Button>
          {lessons > 1 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setLessons(lessons - 1)}
            >
              {tr("Remove last lesson", "Retirer la dernière leçon")}
            </Button>
          )}
        </div>
        <h3>{tr("Optional practice", "Exercice facultatif")}</h3>
        <p>
          {tr(
            "Add up to five two-choice questions. Learners can submit once. Scores do not affect completion.",
            "Ajoutez jusqu’à cinq questions à deux choix. Un seul essai est enregistré. La note ne conditionne pas la réussite.",
          )}
        </p>
        {Array.from({ length: questions }, (_, i) => (
          <fieldset className={css.group} key={"question" + i}>
            <legend>
              {tr("Question", "Question")} {i + 1}
            </legend>
            <div className={css.grid}>
              {(["en", "fr"] as const).map((lang) => (
                <div key={lang}>
                  {(["prompt", "first", "second"] as const).map((field) => {
                    const name: keyof Question =
                      lang === "en" ? field : `${field}_fr`;
                    return (
                      <label key={name}>
                        {field === "prompt"
                          ? tr("Question", "Question")
                          : field === "first"
                            ? tr("Choice A", "Choix A")
                            : tr("Choice B", "Choix B")}{" "}
                        ({lang.toUpperCase()})
                        <input
                          lang={lang}
                          required
                          name={"q" + i + name}
                          maxLength={field === "prompt" ? 500 : 180}
                          defaultValue={existing?.questions[i]?.[name]}
                        />
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>
            <label>
              {tr(
                "Correct choice in both languages",
                "Réponse correcte dans les deux langues",
              )}
              <select
                required
                name={"q" + i + "answer"}
                defaultValue={existing?.questions[i]?.answer ?? ""}
              >
                <option value="">{tr("Choose", "Choisir")}</option>
                <option>A</option>
                <option>B</option>
              </select>
            </label>
          </fieldset>
        ))}
        <div className={css.actions}>
          <Button
            type="button"
            variant="outline"
            disabled={questions >= 5}
            onClick={() => setQuestions(questions + 1)}
          >
            <Plus size={16} />
            {tr("Add question", "Ajouter une question")}
          </Button>
          {questions > 0 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setQuestions(questions - 1)}
            >
              {tr("Remove last question", "Retirer la dernière question")}
            </Button>
          )}
        </div>
        <label className={css.choice}>
          <input
            name="distribution_confirmed"
            type="checkbox"
            value="true"
            required
          />
          {tr(
            "I have permission to publish all text in both editions.",
            "J’ai l’autorisation de publier les textes des deux versions.",
          )}
        </label>
        <div className={css.actions}>
          <Button type="submit">
            {tr("Save draft", "Enregistrer le brouillon")}
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            {tr("Cancel", "Annuler")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function StudioPage(props: Props) {
  return <InstructorDesk key={props.user?.id ?? "guest"} {...props} />;
}

function InstructorDesk({ tr, locale, user, onAuth }: Props) {
  const [draft, setDraft] = useState<Submission | null | undefined>();
  const [archiving, setArchiving] = useState<Submission | null>(null);
  const [view, setView] = useState<"mine" | "pending">("mine");
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const courses = useQuery({
    queryKey: ["studio", user?.id, view, page],
    queryFn: () => api<Queue>("/studio/?view=" + view + "&page=" + page),
    enabled: !!user,
    retry: false,
  });
  const save = useMutation({
    mutationFn: (value: Save) =>
      api("/studio/" + (value.id ? value.id + "/" : ""), {
        method: value.method ?? "POST",
        body: JSON.stringify(value.fields),
      }),
    onSuccess: async () => {
      setDraft(undefined);
      setArchiving(null);
      setPage(1);
      await Promise.all(
        ["studio", "courses", "course", "learning", "practice"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const data = courses.data;
  const busy = save.isPending;
  const states = {
    draft: tr("Draft", "Brouillon"),
    review: tr("Pending review", "En attente de validation"),
    published: tr("Published", "Publié"),
    archived: tr("Archived", "Archivé"),
  };
  return (
    <section className={css.studio}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("EDEN ACADEMY · INSTRUCTORS", "EDEN ACADEMY · ENSEIGNANTS")}
        </span>
        <h1>{tr("Course studio", "Atelier de cours")}</h1>
        <p>
          {tr(
            "Write lessons in English and French. A second person reviews each course before publication.",
            "Rédigez des leçons en anglais et en français. Une autre personne vérifie chaque cours avant sa publication.",
          )}
        </p>
      </div>
      {!user && (
        <Button onClick={onAuth}>
          {tr("Sign in to continue", "Se connecter pour continuer")}
        </Button>
      )}
      {user && courses.isPending && (
        <p role="status">{tr("Loading courses…", "Chargement des cours…")}</p>
      )}
      {courses.isError && (
        <Button onClick={() => (page > 1 ? setPage(1) : courses.refetch())}>
          {tr("Reload courses", "Recharger les cours")}
        </Button>
      )}
      {save.isSuccess && (
        <p role="status">{tr("Course updated.", "Cours mis à jour.")}</p>
      )}
      {save.isError && (
        <p role="alert">
          {tr(
            "Unable to save. Check both editions, use distinct quiz choices and confirm your permissions.",
            "Enregistrement impossible. Vérifiez les deux versions, les choix distincts et vos autorisations.",
          )}
        </p>
      )}
      {data && !data.can_create && !data.can_review && (
        <div className={css.card}>
          <BookOpen size={23} />
          <h2>
            {tr(
              "Instructor or reviewer access required",
              "Accès enseignant ou vérificateur requis",
            )}
          </h2>
          <p>
            {tr(
              "A platform administrator assigns course authoring and review permissions.",
              "Un administrateur attribue les droits de rédaction et de validation.",
            )}
          </p>
          <Link href="/">
            {tr("Browse published courses", "Parcourir les cours publiés")} ↗
          </Link>
        </div>
      )}
      {data &&
        (data.can_create || data.can_review) &&
        (draft !== undefined ? (
          <FormFields
            tr={tr}
            busy={busy}
            existing={draft}
            save={save.mutate}
            cancel={() => {
              save.reset();
              setDraft(undefined);
            }}
          />
        ) : (
          <>
            <div className={css.actions}>
              {data.can_create && (
                <>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      save.reset();
                      setDraft(null);
                    }}
                  >
                    <PenLine size={16} />
                    {tr("New course", "Nouveau cours")}
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    aria-pressed={view === "mine"}
                    onClick={() => {
                      setPage(1);
                      setView("mine");
                    }}
                  >
                    {tr("My courses", "Mes cours")}
                  </Button>
                </>
              )}
              {data.can_review && (
                <Button
                  disabled={busy}
                  aria-pressed={view === "pending"}
                  variant="outline"
                  onClick={() => {
                    setPage(1);
                    setView("pending");
                  }}
                >
                  {tr("Review queue", "À vérifier")}
                </Button>
              )}
            </div>
            {!data.count && (
              <p>
                {view === "mine" && !data.can_create
                  ? tr(
                      "Open the review queue to see submissions.",
                      "Ouvrez la liste des cours à vérifier.",
                    )
                  : tr(
                      "This list has no courses yet.",
                      "Cette liste ne contient aucun cours.",
                    )}
              </p>
            )}
            {data.results.map((course) => (
              <article className={css.card} key={course.id}>
                <span className="eyebrow">
                  {states[course.status]} · {course.duration_minutes} min
                </span>
                <h2>{localize(course, locale)}</h2>
                <p>
                  {course.instructor_name} · {course.lessons.length}{" "}
                  {tr("lessons", "leçons")} · {course.enrolled}{" "}
                  {tr("enrolled", "inscriptions")}
                </p>
                {course.feedback && (
                  <p className={css.note}>
                    {tr("Reviewer feedback", "Avis du comité")} ·{" "}
                    {course.feedback}
                  </p>
                )}
                <details>
                  <summary>
                    {tr("Read both editions", "Lire les deux versions")}
                  </summary>
                  <div className={css.grid}>
                    {(["en", "fr"] as const).map((lang) => (
                      <div key={lang} lang={lang}>
                        <h3>{localize(course, lang)}</h3>
                        <p>
                          {lang === "en" ? course.summary : course.summary_fr}
                        </p>
                        {course.lessons.map((lesson, i) => (
                          <div key={i}>
                            <h3>
                              {i + 1}. {localize(lesson, lang)}
                            </h3>
                            <p>
                              {lang === "en" ? lesson.body : lesson.body_fr}
                            </p>
                          </div>
                        ))}
                        {course.questions.map((question, i) => (
                          <div key={i}>
                            <h3>
                              {lang === "en"
                                ? question.prompt
                                : question.prompt_fr}
                            </h3>
                            <p>
                              A.{" "}
                              {lang === "en"
                                ? question.first
                                : question.first_fr}
                            </p>
                            <p>
                              B.{" "}
                              {lang === "en"
                                ? question.second
                                : question.second_fr}
                            </p>
                            <strong>
                              {lang === "en"
                                ? "Correct choice"
                                : "Choix correct"}{" "}
                              · {question.answer}
                            </strong>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  {view === "pending" && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        save.mutate({
                          id: course.id,
                          fields: Object.fromEntries(
                            new FormData(event.currentTarget),
                          ),
                        });
                      }}
                    >
                      <label>
                        {tr("Decision", "Décision")}
                        <select name="action" defaultValue="" required>
                          <option value="">
                            {tr(
                              "Choose after reading both editions",
                              "Choisir après lecture des deux versions",
                            )}
                          </option>
                          <option value="return">
                            {tr(
                              "Request revisions",
                              "Demander des modifications",
                            )}
                          </option>
                          <option value="publish">
                            {tr("Publish publicly", "Rendre public")}
                          </option>
                        </select>
                      </label>
                      <label>
                        {tr(
                          "Feedback to instructor",
                          "Commentaire à l’enseignant",
                        )}
                        <textarea name="feedback" required maxLength={600} />
                      </label>
                      <Button type="submit" disabled={busy}>
                        {tr("Confirm decision", "Confirmer la décision")}
                      </Button>
                    </form>
                  )}
                </details>
                <div className={css.actions}>
                  {course.status === "published" && (
                    <>
                      <Button asChild>
                        <Link href={"/courses/" + course.slug}>
                          {tr("Open course", "Ouvrir le cours")}
                          <ArrowUpRight size={16} />
                        </Link>
                      </Button>
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() => setArchiving(course)}
                      >
                        {tr("Archive", "Archiver")}
                      </Button>
                    </>
                  )}
                  {course.status === "draft" && (
                    <>
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() => {
                          save.reset();
                          setDraft(course);
                        }}
                      >
                        {tr("Edit draft", "Modifier le brouillon")}
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          save.mutate({
                            id: course.id,
                            fields: { action: "submit" },
                          })
                        }
                      >
                        <Send size={16} />
                        {tr("Submit for review", "Soumettre pour vérification")}
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
            {(data.previous || data.next) && (
              <div className={css.actions}>
                <Button
                  variant="outline"
                  disabled={busy || !data.previous}
                  onClick={() => setPage(page - 1)}
                >
                  {tr("Previous", "Précédent")}
                </Button>
                <span>Page {page}</span>
                <Button
                  variant="outline"
                  disabled={busy || !data.next}
                  onClick={() => setPage(page + 1)}
                >
                  {tr("Next", "Suivant")}
                </Button>
              </div>
            )}
          </>
        ))}
      <Dialog
        open={!!archiving}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={tr("Archive this course?", "Archiver ce cours ?")}
        description={tr(
          "This removes the course from discovery and enrolled learners’ dashboards. Their records remain stored.",
          "Le cours disparaîtra du catalogue et des tableaux des inscrits. Leurs résultats seront conservés.",
        )}
      >
        <div className={css.actions}>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setArchiving(null)}
          >
            {tr("Cancel", "Annuler")}
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              archiving &&
              save.mutate({ id: archiving.id, fields: { action: "archive" } })
            }
          >
            {tr("Confirm archive", "Confirmer l’archivage")}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

export function PracticeQuiz({
  slug,
  locale,
  tr,
}: {
  slug: string;
  locale: Locale;
  tr: Translate;
}) {
  const client = useQueryClient();
  const key = ["practice", slug, client.getQueryData<User>(["me"])?.id];
  const path = "/studio/practice/" + slug + "/";
  const practice = useQuery({
    queryKey: key,
    queryFn: async () => (await api<Practice | undefined>(path)) ?? null,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const grade = useMutation({
    mutationFn: (answers: FormDataEntryValue[]) =>
      api<Practice>(path, {
        method: "POST",
        body: JSON.stringify({ answers }),
      }),
    onSuccess: (value) => client.setQueryData(key, value),
    gcTime: 0,
  });
  const data = practice.data;
  if (!data) {
    if (
      !practice.isError ||
      (practice.error instanceof ApiError && practice.error.status === 404)
    )
      return null;
    return (
      <Button variant="outline" onClick={() => practice.refetch()}>
        {tr("Retry loading practice", "Recharger l’exercice")}
      </Button>
    );
  }
  return (
    <form
      className={css.quiz}
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        grade.mutate(data.questions.map((_, i) => values.get("choice" + i)!));
      }}
    >
      <h2>{tr("Optional practice", "Exercice facultatif")}</h2>
      <p>
        {tr(
          "One saved attempt. Your result does not affect course completion.",
          "Un seul essai enregistré. Le résultat ne conditionne pas la réussite du cours.",
        )}
      </p>
      {data.questions.map((q, i) => (
        <fieldset
          key={i}
          className={css.group}
          disabled={!!data.attempt || grade.isPending}
        >
          <legend>
            {i + 1}. {locale === "fr" ? q.prompt_fr : q.prompt}
          </legend>
          {["A", "B"].map((value) => (
            <label key={value} className={css.choice}>
              <input
                type="radio"
                name={"choice" + i}
                value={value}
                required
                defaultChecked={data.attempt?.answers[i] === value}
              />
              {value === "A"
                ? locale === "fr"
                  ? q.first_fr
                  : q.first
                : locale === "fr"
                  ? q.second_fr
                  : q.second}
            </label>
          ))}
        </fieldset>
      ))}
      {grade.isError && (
        <p role="alert">
          {tr(
            "Unable to submit. Reload to check for an existing attempt.",
            "Envoi impossible. Actualisez la page pour vérifier si une réponse a été enregistrée.",
          )}
        </p>
      )}
      {data.attempt ? (
        <p role="status">
          <strong>
            {tr("Saved score", "Résultat enregistré")} · {data.attempt.score} /{" "}
            {data.attempt.total}
          </strong>
        </p>
      ) : (
        <Button type="submit" disabled={grade.isPending}>
          {tr("Submit answers", "Envoyer mes réponses")}
        </Button>
      )}
    </form>
  );
}
