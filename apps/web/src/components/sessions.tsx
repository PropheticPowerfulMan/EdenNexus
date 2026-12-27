"use client";
import { ProfilePhoto } from "./profile-photo";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
} from "lucide-react";
import { api, type Locale, type Page, type User } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import css from "./sessions.module.css";
import { AccountProtection } from "./account-protection";

type Translate = (en: string, fr: string) => string;
type Props = { locale: Locale; tr: Translate; user?: User; onAuth: () => void };
type Login = {
  id: string;
  current: boolean;
  label: "phone" | "tablet" | "desktop" | "other";
  issued_at: string;
  expires_at: string;
};

export function SessionsPage(props: Props) {
  return <SessionList key={props.user?.id ?? "guest"} {...props} />;
}

function SessionList({ locale, tr, user, onAuth }: Props) {
  const client = useQueryClient();
  const [target, setTarget] = useState<Login | "others" | null>(null);
  const [page, setPage] = useState(1);
  const [completing, setCompleting] = useState(false);
  const activation = user?.can_manage_site && user.mfa_enrollment_required;
  const list = useQuery({
    queryKey: ["sessions", user?.id, page],
    queryFn: () => api<Page<Login>>("/sessions/?page=" + page),
    enabled: !!user && !activation,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const revoke = useMutation({
    mutationFn: (session: Login | "others") =>
      api(
        "/sessions/" +
          (session === "others" ? "others/" : session.id + "/revoke/"),
        {
          method: "POST",
          body: "{}",
        },
      ),
    onSettled: async () => {
      setTarget(null);
      setPage(1);
      await client.invalidateQueries({ queryKey: ["sessions", user?.id] });
    },
    gcTime: 0,
  });
  const labels = {
    phone: tr("Phone", "Téléphone"),
    tablet: tr("Tablet", "Tablette"),
    desktop: tr("Computer", "Ordinateur"),
    other: tr("Other device", "Autre appareil"),
  };
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "long",
  });
  const data = list.isError ? undefined : list.data;
  const busy = revoke.isPending;
  const canRevoke =
    data && (data.count > 1 || data.results.some((item) => !item.current));
  if (user?.can_manage_site && (activation || completing)) return (
    <section className={css.sessions}>
      <div className="page-title">
        <span className="eyebrow">{tr("SITE MANAGEMENT", "ADMINISTRATION UFALME")}</span>
        <h1>{tr("Unlock your dashboard", "Accéder au tableau de bord")}</h1>
        <p>{tr("Complete the steps below to manage the site, books, accounts and server.",
          "Terminez ces étapes pour gérer le site, les livres, les comptes et le serveur.")}</p>
      </div>
      <AccountProtection user={user} tr={tr} onVerified={() => setCompleting(true)} />
    </section>
  );
  return (
    <section className={css.sessions}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("ACCOUNT SECURITY", "SÉCURITÉ DU COMPTE")}
        </span>
        <h1>{tr("Signed-in devices", "Appareils connectés")}</h1>
        <p>
          {tr(
            "Review your sign-ins and end any session you don’t recognize.",
            "Vérifiez vos connexions et fermez toute session que vous ne reconnaissez pas.",
          )}
        </p>
      </div>
      {user?.can_manage_site && !user.mfa_enrollment_required && (
        <div className="login-tools">
          <a target="_self" href="/admin/">
            <ShieldCheck size={18} />
            {tr("Open dashboard", "Ouvrir le tableau de bord")}
          </a>
        </div>
      )}
      {user && <ProfilePhoto name={user.display_name} tr={tr} />}
      {user && <AccountProtection user={user} tr={tr} />}
      {!user && (
        <Button onClick={onAuth}>
          {tr(
            "Sign in to see your devices",
            "Se connecter pour voir vos appareils",
          )}
        </Button>
      )}
      {user && list.isPending && (
        <p role="status">
          {tr("Checking sessions…", "Vérification des sessions…")}
        </p>
      )}
      {list.isError && (
        <div role="alert">
          <p>
            {tr(
              "Unable to load devices. Your session may have ended.",
              "Chargement impossible. Votre session a peut-être expiré.",
            )}
          </p>
          <Button onClick={() => (page > 1 ? setPage(1) : list.refetch())}>
            {tr("Try again", "Réessayer")}
          </Button>
        </div>
      )}
      {data && (
        <>
          <div className={css.info}>
            <ShieldCheck size={21} />
            <p>
              {tr(
                "Device types are estimates. A browser can have more than one session. Sessions started before tracking was enabled may be absent.",
                "Les types d’appareils sont estimés. Un navigateur peut avoir plusieurs sessions. Les connexions antérieures à l’activation du suivi peuvent être absentes.",
              )}
            </p>
          </div>
          <div className={css.toolbar}>
            <h2>
              {tr("Active sessions", "Sessions actives")} ({data.count})
            </h2>
            <Button
              variant="outline"
              disabled={busy || list.isFetching}
              onClick={() => {
                revoke.reset();
                list.refetch();
              }}
            >
              <RefreshCw size={15} />
              {tr("Refresh", "Actualiser")}
            </Button>
          </div>
          {revoke.isSuccess && (
            <p role="status">
              {tr("Sign-out confirmed.", "Déconnexion confirmée.")}
            </p>
          )}
          {revoke.isError && (
            <p role="alert">
              {tr(
                "Could not confirm sign-out. Check the refreshed session list.",
                "Impossible de confirmer la déconnexion. Vérifiez la liste actualisée.",
              )}
            </p>
          )}
          {data.results.map((session) => {
            const Icon =
              session.label === "phone"
                ? Smartphone
                : session.label === "tablet"
                  ? Tablet
                  : Monitor;
            return (
              <article className={css.session} key={session.id}>
                <Icon size={22} />
                <div>
                  <h3>{labels[session.label]}</h3>
                  <p>
                    {tr("Signed in", "Connexion")} ·{" "}
                    <time dateTime={session.issued_at}>
                      {time.format(new Date(session.issued_at))}
                    </time>
                  </p>
                  <p>
                    {tr("Expires", "Expiration")} ·{" "}
                    <time dateTime={session.expires_at}>
                      {time.format(new Date(session.expires_at))}
                    </time>
                  </p>
                </div>
                {session.current ? (
                  <strong>{tr("This session", "Cette session")}</strong>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setTarget(session)}
                  >
                    {tr("End session", "Fermer la session")}
                  </Button>
                )}
              </article>
            );
          })}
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
          {canRevoke && (
            <Button disabled={busy} onClick={() => setTarget("others")}>
              {tr(
                "Sign out all other devices",
                "Déconnecter les autres appareils",
              )}
            </Button>
          )}
        </>
      )}
      <Dialog
        open={target !== null}
        onOpenChange={(open) => !open && !busy && setTarget(null)}
        title={
          target === "others"
            ? tr(
                "Sign out all other devices?",
                "Déconnecter les autres appareils ?",
              )
            : tr("End this session?", "Fermer cette session ?")
        }
        description={
          (target && target !== "others"
            ? labels[target.label] +
              " · " +
              time.format(new Date(target.issued_at)) +
              ". "
            : "") +
          tr(
            "Affected browsers will need to sign in again. This session will stay open.",
            "Les navigateurs concernés devront se reconnecter. Cette session restera ouverte.",
          )
        }
      >
        <div className={css.actions}>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setTarget(null)}
          >
            {tr("Cancel", "Annuler")}
          </Button>
          <Button
            disabled={busy}
            onClick={() => target && revoke.mutate(target)}
          >
            {tr("Confirm sign-out", "Confirmer la déconnexion")}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
