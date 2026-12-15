"use client";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

type Tr = (en: string, fr: string) => string;

// No session identifier or user information is sent between tabs.
export const localTab =
  typeof window !== "undefined" ? crypto.randomUUID?.() : undefined;
export function signalSessionChange() {
  if (typeof BroadcastChannel === "undefined" || !localTab) return;
  const channel = new BroadcastChannel("eden-session");
  channel.postMessage(localTab);
  channel.close();
}

export function readResetLink() {
  const fragment = window.location.hash;
  if (!fragment.startsWith("#reset=")) return null;
  history.replaceState(history.state, "", location.pathname + location.search);
  return fragment.slice(7);
}

export function RecoveryDialog({
  token,
  tr,
  onClose,
  onLogin,
}: {
  token: string;
  tr: Tr;
  onClose: () => void;
  onLogin: () => void;
}) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (token) {
        if (form.get("password") !== form.get("confirmation")) {
          setError(
            tr(
              "The passwords do not match.",
              "Les mots de passe ne correspondent pas.",
            ),
          );
          return;
        }
        const [uid, key, extra] = token.split(".");
        if (!key || extra !== undefined) throw Error();
        await api("/auth/password/confirm/", {
          method: "POST",
          body: JSON.stringify({
            uid,
            token: key,
            password: form.get("password"),
          }),
        });
        client.clear();
        signalSessionChange();
      } else {
        await api("/auth/password/reset/", {
          method: "POST",
          body: JSON.stringify({ email: form.get("email") }),
        });
      }
      setDone(true);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? tr(
              "Please wait before trying again.",
              "Veuillez patienter avant de réessayer.",
            )
          : token
            ? tr(
                "Check your password or request a fresh link. Each link works only once.",
                "Vérifiez votre mot de passe ou demandez un nouveau lien. Chaque lien est à usage unique.",
              )
            : tr(
                "Could not send the request. Please try again.",
                "Envoi impossible. Réessayez.",
              ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
      title={
        token
          ? tr("Choose a new password", "Choisir un nouveau mot de passe")
          : tr("Recover your account", "Récupérer votre compte")
      }
      description={
        token
          ? tr(
              "This does not remove two-step verification.",
              "La vérification en deux étapes reste active.",
            )
          : tr(
              "Enter your account email to request a one-time link.",
              "Indiquez votre adresse e-mail pour demander un lien à usage unique.",
            )
      }
    >
      {done ? (
        <div className="auth-form">
          <p role="status">
            {token
              ? tr(
                  "Password updated. Sign in again on your devices.",
                  "Mot de passe modifié. Reconnectez-vous sur vos appareils.",
                )
              : tr(
                  "If there is an eligible account, we’ll send a link that expires in 30 minutes.",
                  "Si un compte correspond, un lien valable 30 minutes vous sera envoyé.",
                )}
          </p>
          <Button onClick={onLogin}>
            {tr("Return to sign in", "Retour à la connexion")}
          </Button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          {token ? (
            <>
              <label>
                {tr(
                  "New password (12+ characters)",
                  "Nouveau mot de passe (12 caractères minimum)",
                )}
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  name="password"
                />
              </label>
              <label>
                {tr("Confirm password", "Confirmer le mot de passe")}
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  name="confirmation"
                />
              </label>
            </>
          ) : (
            <label>
              {tr("Email", "E-mail")}
              <input
                required
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            {token
              ? tr("Save new password", "Enregistrer le mot de passe")
              : tr("Send recovery link", "Envoyer le lien")}
          </Button>
        </form>
      )}
    </Dialog>
  );
}
