"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, ShieldCheck } from "lucide-react";
import { api, type User, type Locale } from "@/lib/api";
import { isPages } from "@/lib/base-path";
import {
  linkTo,
  countries,
  translate,
  questions,
  topics,
  type Topic,
  type EventDay,
} from "@/lib/calendar";
import {
  Diaspora,
  EventsExport,
  useSelection,
  YearSelector,
} from "./anniversaries";
import { Button } from "./ui/button";
import s from "./participation.module.css";

type Props = { locale: Locale; user?: User; onJoin?: () => void };
type Prefs = {
  newsletter: boolean;
  reminders: boolean;
  countries: string[];
  locale: Locale;
};
type Post = {
  id: number;
  title: string;
  body: string;
  category: Topic;
  replies: number;
  created_at: string;
};
type Context = {
  day: EventDay;
  year: number;
  category: Topic;
  locale: Locale;
  member: boolean;
};
const base = "/participation/";
const byName = (locale: Locale) =>
  [...countries].sort((a, b) => a[locale].localeCompare(b[locale], locale));

function Adult({ locale }: { locale: Locale }) {
  return (
    <label className={s.check}>
      <input name="adult" type="checkbox" required />
      {translate(locale)(
        "I confirm I am 18 or older.",
        "Je confirme avoir 18 ans ou plus.",
      )}
    </label>
  );
}

function SubscriptionForm({
  initial,
  locale,
  user,
}: {
  initial: Prefs;
  locale: Locale;
  user: User;
}) {
  const t = translate(locale),
    qc = useQueryClient();
  const [value, set] = useState(initial);
  const [original, setOriginal] = useState(initial);
  const [revision, bump] = useState(0);
  const enabling =
    (!original.newsletter && value.newsletter) ||
    (!original.reminders && value.reminders);
  const save = useMutation({
    mutationFn: (patch: Partial<Prefs> & { adult?: boolean }) =>
      api<Prefs>(base + "preferences/", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["subscriptions", user.id], data);
      set(data);
      setOriginal(data);
      bump((v) => v + 1);
    },
  });
  const update = (values: Partial<Prefs>) => {
    save.reset();
    set({ ...value, ...values });
  };
  return (
    <form
      className={s.stack}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        save.mutate({
          ...(original.newsletter !== value.newsletter
            ? { newsletter: value.newsletter }
            : {}),
          ...(original.reminders !== value.reminders
            ? { reminders: value.reminders }
            : {}),
          ...(enabling ? { adult: data.has("adult") } : {}),
          countries: value.reminders ? value.countries : [],
          locale: value.locale,
        });
      }}
    >
      <fieldset className={s.stack} disabled={save.isPending}>
        <legend>{t("Email preferences", "Préférences de messagerie")}</legend>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={value.newsletter}
            onChange={(e) => update({ newsletter: e.target.checked })}
          />
          {t(
            "Send me the UFALME newsletter",
            "Je souhaite recevoir la lettre d’information UFALME",
          )}
        </label>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={value.reminders}
            onChange={(e) => update({ reminders: e.target.checked })}
          />
          {t(
            "Invite me to contribute 30, 7 and 1 day before selected anniversaries",
            "M’inviter à contribuer à J − 30, J − 7 et J − 1 pour les pays choisis",
          )}
        </label>
        {value.reminders && (
          <fieldset className={s.countrylist}>
            <legend>
              {t("Choose at least one country", "Choisissez au moins un pays")}
            </legend>
            {byName(locale).map((c) => (
              <label className={s.check} key={c.code}>
                <input
                  type="checkbox"
                  checked={value.countries.includes(c.code)}
                  onChange={(e) =>
                    update({
                      countries: e.target.checked
                        ? [...value.countries, c.code]
                        : value.countries.filter((code) => code !== c.code),
                    })
                  }
                />
                {c[locale]}
              </label>
            ))}
          </fieldset>
        )}
        <label>
          {t("Email language", "Langue des courriels")}
          <select
            value={value.locale}
            onChange={(e) => update({ locale: e.target.value as Locale })}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </label>
        {enabling && <Adult locale={locale} key={revision} />}
        <small>
          {t(
            "Uncheck a box and save to unsubscribe. Changes apply to your account email.",
            "Décochez une case et enregistrez pour vous désabonner. Les envois utilisent l’adresse de votre compte.",
          )}
        </small>
        <Button
          disabled={value.reminders && !value.countries.length}
          type="submit"
        >
          {t("Save preferences", "Enregistrer mes préférences")}
        </Button>
      </fieldset>
      {save.isSuccess && (
        <p role="status">
          {t("Preferences saved.", "Préférences enregistrées.")}
        </p>
      )}
      {save.isError && (
        <p role="alert">
          {t(
            "Could not save. Check your session and try again.",
            "Échec de l’enregistrement. Vérifiez votre session et réessayez.",
          )}
        </p>
      )}
    </form>
  );
}

function Subscriptions({
  locale,
  user,
  onJoin,
  day,
}: Props & { day: EventDay }) {
  const t = translate(locale);
  const prefs = useQuery({
    queryKey: ["subscriptions", user?.id],
    queryFn: ({ signal }) => api<Prefs>(base + "preferences/", { signal }),
    enabled: !!user && !isPages,
    retry: false,
  });
  useEffect(() => {
    if (location.hash === "#subscriptions")
      document.getElementById("subscriptions")?.scrollIntoView();
  }, []);
  return (
    <section data-uf-fields="forum" className={s.panel} id="subscriptions">
      <span className={s.kicker}>
        <Mail size={17} aria-hidden /> UFALME Group
      </span>
      <h2>
        {t("Newsletter and reminders", "Lettre d’information et rappels")}
      </h2>
      <p>
        {t(
          "Receive publications, learning resources and news from the diaspora. Anniversary invitations are optional and separate.",
          "Recevez les publications, les ressources pédagogiques et les nouvelles de la diaspora. Les invitations à contribuer aux anniversaires se choisissent séparément.",
        )}
      </p>
      {isPages ? (
        <>
          <p>
            {t(
              "Email subscriptions require a connected account. In the meantime, save an annual event for your device’s calendar.",
              "Les abonnements par courriel nécessitent un compte sur le site connecté. Vous pouvez déjà ajouter une alerte annuelle au calendrier de votre appareil.",
            )}
          </p>
          <EventsExport days={[day]} locale={locale} />
        </>
      ) : !user ? onJoin && (
        <Button onClick={onJoin}>
          {t(
            "Create an account to subscribe",
            "Créer un compte pour s’abonner",
          )}
        </Button>
      ) : prefs.data ? (
        <SubscriptionForm initial={prefs.data} {...{ locale, user }} />
      ) : prefs.isError ? (
        <Button onClick={() => prefs.refetch()}>
          {t("Reload preferences", "Recharger les préférences")}
        </Button>
      ) : (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      )}
    </section>
  );
}

function Compose({
  context,
  reply,
  flag,
}: {
  context: Context;
  reply?: number;
  flag?: number;
}) {
  const { locale, day, year, category } = context;
  const t = translate(locale);
  const [revision, bump] = useState(0);
  const send = useMutation({
    mutationFn: (data: FormData) =>
      api(base + "posts/" + (flag ? flag + "/report/" : ""), {
        method: "POST",
        body: JSON.stringify(
          flag
            ? { reason: data.get("body") }
            : {
                adult: data.has("adult"),
                body: data.get("body"),
                ...(reply
                  ? { parent: reply }
                  : {
                      country: day.code,
                      year,
                      category,
                      title: data.get("title"),
                    }),
              },
        ),
      }),
    onSuccess: () => bump((v) => v + 1),
  });
  return (
    <form
      key={revision}
      className={s.stack}
      autoComplete="off"
      onChange={() => {
        if (!send.isPending) send.reset();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate(new FormData(e.currentTarget));
      }}
    >
      {!reply && !flag && (
        <label>
          {t("Discussion title", "Titre de la discussion")}
          <input required name="title" minLength={3} maxLength={140}
            placeholder={t("Give your discussion a title", "Donnez un titre à votre discussion")} />
        </label>
      )}
      <label>
        {flag
          ? t("Reason", "Motif")
          : reply
            ? t("Your reply", "Votre réponse")
            : t("Your contribution", "Votre contribution")}
        <textarea
          name="body"
          placeholder={flag ? t("Explain your concern…", "Expliquez le problème…")
            : reply ? t("Write your reply…", "Écrivez votre réponse…")
            : t("Share an idea, a question or a source…", "Partagez une idée, une question ou une source…")}
          rows={5}
          required
          minLength={flag ? 5 : 10}
          maxLength={flag ? 500 : 3000}
        />
      </label>
      {!flag && (
        <>
          <small>
            {t(
              "10–3,000 characters. Include sources where possible. Omit personal details, email addresses and handles. Once approved, your text will be public and may appear in the report.",
              "10 à 3 000 caractères. Citez vos sources si possible. Évitez les données privées, les adresses et les identifiants. Après modération, votre texte sera public et pourra figurer dans le rapport.",
            )}
          </small>
          <Adult locale={locale} />
        </>
      )}
      <Button type="submit" disabled={send.isPending}>
        {flag
          ? t("Submit report", "Envoyer le signalement")
          : t("Submit for review", "Soumettre à la modération")}
      </Button>
      {send.isSuccess && (
        <p role="status">
          {flag
            ? t("Report received.", "Signalement reçu.")
            : t(
                "Thank you. Your contribution is awaiting review.",
                "Merci. Votre contribution est en attente de modération.",
              )}
        </p>
      )}
      {send.isError && (
        <p role="alert">
          {t(
            "Could not send. Check the length, remove any personal details and check your session before retrying.",
            "Envoi impossible. Vérifiez la longueur, retirez les données personnelles et vérifiez votre session avant de réessayer.",
          )}
        </p>
      )}
    </form>
  );
}

function Thread({
  context,
  post,
  nested,
}: {
  context: Context;
  post: Post;
  nested: boolean;
}) {
  const t = translate(context.locale);
  const [open, setOpen] = useState(false);
  return (
    <article className={s.entry}>
      {!nested && <h3>{post.title}</h3>}
      <small>
        {new Date(post.created_at).toLocaleDateString(context.locale, {
          dateStyle: "medium",
        })}
      </small>
      <p>{post.body}</p>
      {context.member && (
        <details>
          <summary>{t("Report content", "Signaler ce contenu")}</summary>
          <Compose context={context} flag={post.id} />
        </details>
      )}
      {!nested && (
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>
            {t("Replies", "Réponses")} ({post.replies})
          </summary>
          {open && (
            <>
              <Posts context={context} parent={post.id} />
              {context.member && <Compose context={context} reply={post.id} />}
            </>
          )}
        </details>
      )}
    </article>
  );
}

function Posts({ context, parent }: { context: Context; parent?: number }) {
  const { day, year, category, locale } = context,
    t = translate(locale);
  const [page, setPage] = useState(1);
  const query =
    (parent
      ? "parent=" + parent
      : "country=" + day.code + "&year=" + year + "&category=" + category) +
    "&page=" +
    page;
  const posts = useQuery({
    queryKey: ["public-forum", query],
    queryFn: ({ signal }) =>
      api<{ count: number; results: Post[] }>(base + "posts/?" + query, {
        signal,
      }),
    retry: false,
  });
  if (posts.isError)
    return (
      <Button variant="outline" onClick={() => posts.refetch()}>
        {t("Retry loading posts", "Recharger les contributions")}
      </Button>
    );
  if (!posts.data) return <p role="status">{t("Loading…", "Chargement…")}</p>;
  if (!posts.data.count)
    return parent ? null : (
      <p>
        {t(
          "No discussion has been approved for this topic yet.",
          "Aucune discussion validée sur ce thème pour le moment.",
        )}
      </p>
    );
  return (
    <div className={s.stack}>
      {posts.data.results.map((p) => (
        <Thread key={p.id} context={context} post={p} nested={!!parent} />
      ))}
      {posts.data.count > 20 && (
        <div className={s.row}>
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {t("Previous", "Précédent")}
          </Button>
          {page} / {Math.ceil(posts.data.count / 20)}
          <Button
            variant="outline"
            disabled={page * 20 >= posts.data.count}
            onClick={() => setPage(page + 1)}
          >
            {t("Next", "Suivant")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function ForumPage(props: Props) {
  const { locale, user, onJoin } = props;
  const { days, day, year, category: selected, choose } = useSelection(locale);
  const category = topics.find((c) => c === selected) ?? "progress";
  const t = translate(locale),
    q = questions(locale);
  if (!day)
    return <p role="status">{t("Loading forum…", "Chargement du forum…")}</p>;
  const context = { day, year, category, locale, member: !!user && !isPages };
  return (
    <>
      <header className="page-title">
        <span className="eyebrow">UFALME Group</span>
        <h1>Forum</h1>
        <p>
          {t(
            "Explore independence, everyday life and the work of African communities around the world.",
            "Échangeons sur les indépendances, la vie quotidienne et les initiatives des communautés africaines dans le monde.",
          )}
        </p>
      </header>
      <div className={s.stack}>
        <div className={s.notice}>
          <ShieldCheck size={28} aria-hidden />
          <div>
            <strong>
              {isPages || onJoin ? t(
                "Reading is open. Create an account before participating.",
                "La lecture est libre. Créez un compte avant de participer.",
              ) : t("Discussion guidelines", "Règles de participation")}
            </strong>
            <p>
              {isPages
                ? t(
                    "This preview offers discussion prompts and a diaspora directory. Registration and posting require the connected site.",
                    "Ce prototype propose des sujets et un annuaire de la diaspora. L’inscription et la publication nécessitent le site connecté.",
                  )
                : t(
                    "Participants must be 18 or older. A moderator reviews each post before publication.",
                    "La participation est réservée aux adultes. Chaque message est examiné avant publication.",
                  )}
            </p>
          </div>
          {onJoin && (
            <Button onClick={onJoin}>
              {t("Create my account", "Créer mon compte")}
            </Button>
          )}
        </div>
        <div className={s.row}>
          <Link className={s.link} href={linkTo("calendar", day, year)}>
            {t("Calendar and report", "Calendrier et rapport")} →
          </Link>
          <a className={s.link} href="#subscriptions">
            <Mail size={16} aria-hidden />
            {t("Newsletter and reminders", "Lettre d’information et rappels")}
          </a>
        </div>
        <section data-uf-fields="forum" className={s.panel}>
          <div className={s.fields}>
            <label>
              {t("Country", "Pays")}
              <select
                value={day.code}
                onChange={(e) => {
                  const d = days.find((item) => item.code === e.target.value)!;
                  choose(d, d.occurrence, category);
                }}
              >
                {byName(locale).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c[locale]}
                  </option>
                ))}
              </select>
            </label>
            <YearSelector
              {...{ day, year, locale }}
              change={(y) => choose(day, y, category)}
            />
          </div>
          <div
            className={s.tabs}
            role="group"
            aria-label={t("Topics", "Thèmes")}
          >
            {topics.map((c) => (
              <button
                type="button"
                key={c}
                aria-pressed={c === category}
                onClick={() => choose(day, year, c)}
              >
                {q[c][0]}
              </button>
            ))}
          </div>
          <h2>
            {q[category][0]} · {day[locale]}
          </h2>
          <p className={s.prompt}>{q[category][1]}</p>
          {category === "activities" && <Diaspora {...{ day, locale }} />}
          <div className={s.stack} key={day.code + year + category}>
            {context.member && <Compose context={context} />}
            {!isPages && <Posts context={context} />}
          </div>
        </section>
        <Subscriptions {...props} day={day} />
      </div>
    </>
  );
}
