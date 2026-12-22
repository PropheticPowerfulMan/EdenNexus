"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Copy,
  Feather,
  Landmark,
  LockKeyhole,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  PenLine,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { isPages } from "@/lib/base-path";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import styles from "./community.module.css";

type Props = { locale: "en" | "fr" };
const translate = (locale: Props["locale"]) => (en: string, fr: string) =>
  locale === "fr" ? fr : en;

// Only an explicitly configured public mailbox can be offered as a recipient.
const mailbox = z
  .email()
  .safeParse(process.env.NEXT_PUBLIC_UFALME_CONTACT_EMAIL);
const recipient = mailbox.success ? mailbox.data : "";
type Letter = { subject: string; body: string };

function Preview({
  locale,
  letter,
  close,
}: Props & { letter: Letter; close: () => void }) {
  const t = translate(locale);
  const text = letter.subject + "\n\n" + letter.body;
  const [result, setResult] = useState<"copied" | "manual">();
  const draft = useRef<HTMLTextAreaElement>(null);
  const parameters = new URLSearchParams({
    subject: letter.subject,
    body: letter.body.replace(/\r?\n/g, "\r\n"),
  });
  const href =
    "mailto:" + recipient + "?" + parameters.toString().replaceAll("+", "%20");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      draft.current?.focus();
      draft.current?.select();
      setResult("manual");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={close}
      title={t("Review your message", "Relire le message")}
      description={
        recipient
          ? t(
              "Your email app will open a draft addressed to ",
              "Votre messagerie ouvrira un brouillon à destination de ",
            ) +
            recipient +
            "."
          : t(
              "Add the recipient in your email app. Nothing has been sent.",
              "Ajoutez le destinataire dans votre messagerie. Aucun message n’a été envoyé.",
            )
      }
    >
      <div className={styles.compose}>
        <textarea
          readOnly
          rows={7}
          aria-label={t("Message preview", "Aperçu du message")}
          ref={draft}
          value={text}
        />
        <div className={styles.actions}>
          <Button type="button" variant="outline" onClick={copy}>
            <Copy size={16} aria-hidden /> {t("Copy", "Copier")}
          </Button>
          <Button asChild>
            <a href={href}>
              <Mail size={16} aria-hidden />
              {t("Open email app", "Ouvrir la messagerie")}
            </a>
          </Button>
        </div>
        <p role="status">
          {result === "copied" && t("Message copied.", "Message copié.")}
          {result === "manual" &&
            t(
              "Copy the selected text manually.",
              "Copiez manuellement le texte sélectionné.",
            )}
        </p>
        <Button variant="ghost" onClick={close}>
          {t("Edit message", "Modifier le message")}
        </Button>
      </div>
    </Dialog>
  );
}

export function ContactPage({ locale }: Props) {
  const t = translate(locale);
  const [letter, setLetter] = useState<Letter>();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Letter>();
  return (
    <div className={styles.page}>
      <header className="page-title">
        <span className="eyebrow">UFALME Group</span>
        <h1>Contact</h1>
        <p>
          {t(
            "Ask about a resource, suggest a publication or outline a project.",
            "Posez une question sur une ressource, proposez une publication ou présentez un projet.",
          )}
        </p>
      </header>
      <div className={styles.columns}>
        <form
          className={styles.letter}
          noValidate
          autoComplete="off"
          onSubmit={handleSubmit(({ subject, body }) =>
            setLetter({ subject: subject.trim(), body: body.trim() }),
          )}
        >
          <label htmlFor="contact-subject">{t("Subject", "Objet")}</label>
          <input
            id="contact-subject"
            required
            maxLength={100}
            aria-invalid={!!errors.subject}
            aria-describedby={errors.subject ? "subject-error" : undefined}
            {...register("subject", {
              validate: (value) =>
                value.trim().length > 0 && !/[\r\n]/.test(value),
            })}
          />
          {errors.subject && (
            <p id="subject-error" className={styles.error} role="alert">
              {t("Enter a subject.", "Saisissez un objet.")}
            </p>
          )}
          <label htmlFor="contact-body">{t("Message", "Message")}</label>
          <textarea
            id="contact-body"
            rows={7}
            required
            maxLength={1200}
            aria-invalid={!!errors.body}
            aria-describedby={errors.body ? "message-error" : "message-help"}
            {...register("body", { validate: (value) => !!value.trim() })}
          />
          {errors.body && (
            <p id="message-error" className={styles.error} role="alert">
              {t("Enter a message.", "Saisissez un message.")}
            </p>
          )}
          <p className={styles.hint} id="message-help">
            {t(
              "Up to 1,200 characters. Leave out private details.",
              "1 200 caractères maximum. Évitez les informations confidentielles.",
            )}
          </p>
          <Button type="submit">
            <PenLine size={17} aria-hidden />
            {t("Prepare message", "Préparer le message")}
          </Button>
        </form>
        <aside className={styles.note}>
          <Mail size={32} strokeWidth={1.4} aria-hidden />
          <h2>{t("Before you send", "Avant l’envoi")}</h2>
          <p>
            {recipient
              ? t("Contact address", "Adresse de contact")
              : t(
                  "No official email address is listed yet. You can prepare a message here and add a verified address in your email app.",
                  "Aucune adresse officielle n’est encore indiquée. Vous pouvez préparer un message ici et ajouter une adresse vérifiée dans votre messagerie.",
                )}
          </p>
          {recipient && <strong>{recipient}</strong>}
          <p>
            {t(
              "Review or copy your draft. Only your email app can send it.",
              "Relisez ou copiez votre brouillon. L’envoi se fait uniquement depuis votre messagerie.",
            )}
          </p>
          <Link href="/forum">
            {t("Explore the forum", "Découvrir le forum")}
            <ArrowUpRight size={18} aria-hidden />
          </Link>
        </aside>
      </div>
      {letter && (
        <Preview
          letter={letter}
          locale={locale}
          close={() => setLetter(undefined)}
        />
      )}
    </div>
  );
}

type Topic = {
  id: string;
  title: string;
  resource?: {
    icon: LucideIcon;
    category: string;
    label: string;
    href: string;
  };
};
type Reply = { id: string; topic: string; body: string };

function Contribution({
  locale,
  question = false,
  onAdd,
}: Props & { question?: boolean; onAdd: (text: string) => void }) {
  const t = translate(locale);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ text: string }>();
  return (
    <form
      className={styles.compose}
      autoComplete="off"
      noValidate
      onSubmit={handleSubmit(({ text }) => {
        onAdd(text.trim());
        reset();
      })}
    >
      <label>
        {question
          ? t("Your question", "Votre question")
          : t("Your reply", "Votre réponse")}
        <textarea
          rows={3}
          required
          maxLength={question ? 200 : 1000}
          aria-invalid={!!errors.text}
          {...register("text", { validate: (value) => !!value.trim() })}
        />
      </label>
      {errors.text && (
        <p role="alert" className={styles.error}>
          {t("Enter text to continue.", "Saisissez un texte pour continuer.")}
        </p>
      )}
      <Button type="submit">
        <MessageSquarePlus size={17} aria-hidden />
        {question
          ? t("Create discussion", "Créer la discussion")
          : t("Add reply", "Ajouter la réponse")}
      </Button>
    </form>
  );
}

// The public edition has no shared message store. Keep user text in this
// component only, separate from the authenticated, moderated campus board.
export function ForumPage({ locale }: Props) {
  const t = translate(locale);
  const [ownTopics, setOwnTopics] = useState<Topic[]>([]);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [active, setActive] = useState("");
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<{ topic: string; reply?: string }>();
  const nextId = useRef(0);
  const topics: Topic[] = [
    ...ownTopics,
    {
      id: "faith",
      title: t(
        "How can the wisdom of Proverbs 1:7 shape what we do when we disagree?",
        "Comment la sagesse de Proverbes 1:7 peut-elle guider nos réactions en cas de désaccord ?",
      ),
      resource: {
        icon: BookOpen,
        category: t("Christian faith", "Foi chrétienne"),
        label: t("Explore education", "Explorer les formations"),
        href: "/education",
      },
    },
    {
      id: "knowledge",
      title: t(
        "Which clues help you decide whether a source deserves your trust?",
        "Quels indices vous permettent de juger si une source est fiable ?",
      ),
      resource: {
        icon: Feather,
        category: t("Knowledge", "Savoir"),
        label: t("Read a publication", "Lire une publication"),
        href: "/publishing",
      },
    },
    {
      id: "creativity",
      title: t(
        "How would you teach a difficult idea using only sound?",
        "Comment expliqueriez-vous une idée complexe en utilisant uniquement des sons ?",
      ),
      resource: {
        icon: PenLine,
        category: t("Creativity", "Créativité"),
        label: t("Listen to a recording", "Écouter un enregistrement"),
        href: "/media",
      },
    },
    {
      id: "heritage",
      title: t(
        "What can oral traditions teach us that a written archive may leave out?",
        "Que peuvent nous apprendre les traditions orales que les archives écrites passent parfois sous silence ?",
      ),
      resource: {
        icon: Landmark,
        category: t("Cultural heritage", "Patrimoine culturel"),
        label: t("Explore African heritage", "Explorer le patrimoine africain"),
        href: "/heritage",
      },
    },
  ];
  function focusTopic(id: string) {
    requestAnimationFrame(() =>
      document.getElementById("topic-" + id)?.focus(),
    );
  }
  return (
    <div className={styles.page}>
      <header className="page-title">
        <span className="eyebrow">UFALME Group</span>
        <h1>Forum</h1>
        <p>
          {t(
            "Choose a question for your study group or start a discussion of your own.",
            "Choisissez une question pour votre groupe d’étude ou lancez votre propre discussion.",
          )}
        </p>
      </header>
      <div className={styles.banner}>
        <LockKeyhole size={21} aria-hidden />
        <div>
          <strong>{t("Local practice space", "Espace d’essai local")}</strong>
          <p>
            {t(
              "Nothing is published. Text is cleared when you leave or reload this page. Omit names and personal details.",
              "Rien n’est publié. Vos textes disparaissent quand vous quittez ou rechargez cette page. Évitez les noms et les données personnelles.",
            )}
          </p>
          {!isPages && (
            <Link href="/campus">
              {t(
                "Go to campus discussions",
                "Accéder aux échanges de votre établissement",
              )}
            </Link>
          )}
        </div>
        <Button id="topic-new" onClick={() => setCreating(true)}>
          <MessageSquarePlus size={18} aria-hidden />
          {t("New discussion", "Nouvelle discussion")}
        </Button>
      </div>
      {topics.map(({ id, title, resource }) => {
        const open = active === id;
        const Icon = resource?.icon || MessageCircle;
        const entries = replies.filter((reply) => reply.topic === id);
        return (
          <article className={styles.thread} key={id}>
            <h2>
              <button
                type="button"
                id={"topic-" + id}
                aria-expanded={open}
                aria-controls={"discussion-" + id}
                onClick={() => setActive(open ? "" : id)}
              >
                <span className={styles.symbol}>
                  <Icon size={22} aria-hidden />
                </span>
                <span>
                  <span className={styles.category}>
                    {resource?.category ||
                      t("Your discussion", "Votre discussion")}
                  </span>
                  <span className={styles.question}>{title}</span>
                </span>
                <ChevronDown className={styles.chevron} size={20} aria-hidden />
              </button>
            </h2>
            <div
              hidden={!open}
              id={"discussion-" + id}
              className={styles.content}
            >
              {resource ? (
                <Link className={styles.related} href={resource.href}>
                  {resource.label}
                  <ArrowUpRight size={16} aria-hidden />
                </Link>
              ) : (
                <button
                  className={styles.remove}
                  onClick={() => setRemoving({ topic: id })}
                >
                  <Trash2 size={16} aria-hidden />
                  {t("Delete discussion", "Supprimer la discussion")}
                </button>
              )}
              <div aria-live="polite" aria-relevant="additions removals">
                {entries.map(({ id: reply, body }, i) => (
                  <div key={reply} className={styles.reply}>
                    <p>{body}</p>
                    <button
                      className={styles.remove}
                      aria-label={
                        t("Delete reply ", "Supprimer la réponse ") + (i + 1)
                      }
                      onClick={() => setRemoving({ topic: id, reply })}
                    >
                      <Trash2 size={16} aria-hidden />
                      {t("Delete", "Supprimer")}
                    </button>
                  </div>
                ))}
              </div>
              <Contribution
                locale={locale}
                onAdd={(body) =>
                  setReplies([
                    ...replies,
                    { body, topic: id, id: String(++nextId.current) },
                  ])
                }
              />
            </div>
          </article>
        );
      })}
      {creating && (
        <Dialog
          open
          onOpenChange={() => setCreating(false)}
          title={t("New discussion", "Nouvelle discussion")}
          description={t(
            "Write a question in 200 characters or fewer. It will only appear on this page.",
            "Écrivez une question de 200 caractères maximum. Elle apparaîtra uniquement sur cette page.",
          )}
        >
          <Contribution
            question
            locale={locale}
            onAdd={(title) => {
              const id = String(++nextId.current);
              setOwnTopics([{ id, title }, ...ownTopics]);
              setActive(id);
              setCreating(false);
              focusTopic(id);
            }}
          />
        </Dialog>
      )}
      {removing && (
        <Dialog
          open
          onOpenChange={() => setRemoving(undefined)}
          title={
            removing.reply
              ? t("Delete this reply?", "Supprimer cette réponse ?")
              : t("Delete this discussion?", "Supprimer cette discussion ?")
          }
          description={
            removing.reply
              ? t(
                  "The reply cannot be restored.",
                  "La suppression de la réponse est définitive.",
                )
              : t(
                  "The question and all its replies will be permanently removed.",
                  "La question et toutes ses réponses seront définitivement supprimées.",
                )
          }
        >
          <div className={styles.actions}>
            <Button variant="outline" onClick={() => setRemoving(undefined)}>
              {t("Cancel", "Annuler")}
            </Button>
            <Button
              onClick={() => {
                const { topic, reply } = removing;
                setReplies(
                  replies.filter((item) =>
                    reply ? item.id !== reply : item.topic !== topic,
                  ),
                );
                if (!reply) {
                  setOwnTopics(ownTopics.filter((item) => item.id !== topic));
                  setActive("");
                }
                setRemoving(undefined);
                focusTopic(reply ? topic : "new");
              }}
            >
              {t("Delete", "Supprimer")}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
