import Link from "next/link";
import { ArrowRight, CheckCircle2, Route } from "lucide-react";
import { localize, type Course, type Locale } from "@/lib/api";
import { isPages } from "@/lib/base-path";
import css from "./course-path.module.css";

type Props = {
  course: Course;
  locale: Locale;
  tr: (en: string, fr: string) => string;
  signedIn: boolean;
};

export function CoursePath({ course, locale, tr, signedIn }: Props) {
  const path = course.learning_path;
  if (!path || (!path.prerequisite && !path.next.length && path.eligible))
    return null;

  const { prerequisite, eligible, next } = path;
  const label = tr("Learning path", "Parcours de formation");
  return (
    <nav className={css.path} aria-label={label}>
      <h2>
        <Route size={18} aria-hidden />
        {label}
      </h2>
      <ol>
        {prerequisite && (
          <li>
            <Link href={"/courses/" + prerequisite.slug}>
              <span>
                {eligible && <CheckCircle2 size={14} aria-hidden />}
                {eligible
                  ? tr("Prerequisite met", "Prérequis validé")
                  : tr("Start here", "Pour commencer")}
              </span>
              {localize(prerequisite, locale)}
            </Link>
          </li>
        )}
        <li aria-current="step">
          <div>
            <span>{tr("Current course", "Cours actuel")}</span>
            {localize(course, locale)}
          </div>
        </li>
        {next.map((item) => (
          <li key={item.slug}>
            <Link href={"/courses/" + item.slug}>
              <span>
                {tr("Next course", "Cours suivant")}
                <ArrowRight size={14} aria-hidden />
              </span>
              {localize(item, locale)}
            </Link>
          </li>
        ))}
      </ol>
      {!eligible && (
        <p>
          {isPages
            ? tr(
                "Read both courses freely. Start with the first one for context.",
                "Les deux cours sont en accès libre. Commencez par le premier pour poser les bases.",
              )
            : !prerequisite
              ? tr(
                  "A prerequisite is unavailable. Contact your instructor.",
                  "Un prérequis est indisponible. Contactez votre enseignant.",
                )
              : signedIn
                ? tr(
                    "You can read the lessons. You need a valid certificate for the first course to enroll or record progress here.",
                    "Vous pouvez lire les leçons. Un certificat valide du cours précédent est nécessaire pour vous inscrire ou enregistrer vos progrès ici.",
                  )
                : tr(
                    "Sign in to check your prerequisite or start reading now.",
                    "Connectez-vous pour vérifier votre prérequis ou commencez la lecture.",
                  )}
        </p>
      )}
    </nav>
  );
}
