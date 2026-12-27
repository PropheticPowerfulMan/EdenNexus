"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowRight, ArrowUpRight, Copy, Mail, PenLine } from "lucide-react";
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
    watch,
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
          className={styles.letter} data-uf-fields="contact"
          noValidate
          autoComplete="off"
          onSubmit={handleSubmit(({ subject, body }) =>
            setLetter({ subject: subject.trim(), body: body.trim() }),
          )}
        >
          <label htmlFor="contact-subject">{t("Subject", "Objet")}</label>
          <input
            id="contact-subject"
            placeholder={t("What would you like to discuss?", "Quel sujet souhaitez-vous aborder ?")}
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
            placeholder={t("Tell us about your question or project…", "Présentez votre question ou votre projet…")}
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
          <span className={styles.counter}>{watch("body", "").length} / 1 200</span>
          <p className={styles.hint} id="message-help">
            {t(
              "Up to 1,200 characters. Leave out private details.",
              "1 200 caractères maximum. Évitez les informations confidentielles.",
            )}
          </p>
          <Button type="submit" className={styles.prepare}>
            <PenLine size={18} aria-hidden />
            {t("Prepare message", "Préparer le message")}
            <ArrowRight size={16} aria-hidden />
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
