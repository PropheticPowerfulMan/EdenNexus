"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { api, ApiError, type User } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { signalSessionChange } from "./account-recovery";
import styles from "./account-protection.module.css";

type Setup = { secret: string; otpauth_uri: string };
type Step =
  "idle" | "start" | "verify" | "codes" | "disable" | "renew" | "password";
type Tr = (en: string, fr: string) => string;

export function AccountProtection({ user, tr, onVerified }: { user: User; tr: Tr; onVerified?: () => void }) {
  const activation = Boolean(onVerified);
  const client = useQueryClient();
  const [step, show] = useState<Step>(() =>
    user.must_change_password || (!activation && typeof window !== "undefined" && window.location.hash === "#password")
      ? "password" : activation ? "start" : "idle",
  );
  const [factor, setup] = useState<Setup | null>(null);
  const [codes, save] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, setError] = useState("");
  const [notice, announce] = useState("");
  function close() {
    setup(null);
    save([]);
    show("idle");
    setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    wait(true);
    setError("");
    announce("");
    try {
      const password = form.get("password");
      const code = String(form.get("code") ?? "").trim();
      if (step === "start") {
        const result = await api<Setup>("/auth/mfa/setup/", {
          method: "POST",
          body: JSON.stringify({ password }),
        });
        setup(result);
        show("verify");
        return;
      }
      if (step === "password") {
        const next = form.get("new_password");
        if (next !== form.get("confirmation")) {
          setError(
            tr(
              "The passwords do not match.",
              "Les mots de passe ne correspondent pas.",
            ),
          );
          return;
        }
        if (next === password) {
          setError(
            tr(
              "Choose a different password.",
              "Choisissez un mot de passe différent.",
            ),
          );
          return;
        }
        await api("/auth/password/change/", {
          method: "POST",
          body: JSON.stringify({
            password,
            new_password: next,
            ...(user.mfa_enabled ? { code } : {}),
          }),
        });
        close();
        if (activation && !user.mfa_enabled) show("start");
        if (window.location.hash === "#password") history.replaceState(history.state, "", window.location.pathname);
        announce(
          tr(
            "Password updated. All other devices have been signed out.",
            "Mot de passe modifié. Les autres appareils ont été déconnectés.",
          ),
        );
      } else if (step === "verify" || step === "renew") {
        const result = await api<{ recovery_codes: string[] }>(
          step === "verify" ? "/auth/mfa/confirm/" : "/auth/mfa/recovery/",
          {
            method: "POST",
            body: JSON.stringify(
              step === "verify" ? { code } : { password, code },
            ),
          },
        );
        setup(null);
        onVerified?.();
        save(result.recovery_codes);
        show("codes");
      } else if (step === "disable") {
        await api("/auth/mfa/disable/", {
          method: "POST",
          body: JSON.stringify({ password, code }),
        });
        close();
        announce(
          tr(
            "Two-step verification is off.",
            "Vérification en deux étapes désactivée.",
          ),
        );
      } else return;
      client.setQueryData(["me"], {
        ...user,
        must_change_password: step === "password" ? false : user.must_change_password,
        mfa_enabled:
          step === "password" ? user.mfa_enabled : step !== "disable",
        mfa_enrollment_required:
          step === "password" && Boolean(user.mfa_required_by_policy && !user.mfa_enabled),
      });
      void client.invalidateQueries({ queryKey: ["sessions"] });
      void client.invalidateQueries({ queryKey: ["me"] });
      signalSessionChange();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? tr(
              "Too many attempts. Wait and retry.",
              "Trop de tentatives. Patientez avant de réessayer.",
            )
          : e instanceof ApiError && e.status === 403
            ? tr(
                "This action is restricted. Check your session and permissions.",
                "Cette action est restreinte. Vérifiez votre session et vos droits.",
              )
            : step === "password"
              ? tr(
                  "Check the current password and any verification code. Choose a strong new password unrelated to your name or email.",
                  "Vérifiez votre mot de passe actuel et le code éventuel. Choisissez un mot de passe robuste, sans lien avec votre nom ou votre adresse.",
                )
              : tr(
                  "Check your credentials and use a fresh code. If setup expired, start again.",
                  "Vérifiez vos identifiants et utilisez un nouveau code. Si le délai a expiré, recommencez.",
                ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className={styles.card} aria-labelledby="mfa-heading">
      {activation && (
        <ol className={styles.progress}>
          {[tr("Password", "Mot de passe"), tr("Authenticator", "Authentificateur"), tr("Recovery codes", "Codes de secours")].map((label, i) => {
            const current = step === "password" ? 0 : step === "codes" ? 2 : 1;
            return <li key={label} aria-current={current === i ? "step" : undefined}>{i < current ? "✓" : i+1} · {label}</li>;
          })}
        </ol>
      )}
      <div className={styles.heading}>
        <ShieldCheck size={24} aria-hidden="true" />
        <h2 id="mfa-heading">
          {activation && step === "password" ? tr("Replace temporary password", "Remplacer le mot de passe temporaire")
            : activation && step === "codes" ? tr("Save recovery codes", "Enregistrer les codes de secours")
            : tr("Two-step verification", "Vérification en deux étapes")}
        </h2>
        <strong>
          {user.mfa_enabled ? tr("On", "Activée") : tr("Off", "Désactivée")}
        </strong>
      </div>
      {user.must_change_password && (
        <p role="alert">{tr("Replace the temporary password before setting up verification.", "Remplacez le mot de passe temporaire avant de configurer la double authentification.")}</p>
      )}
      {activation && step === "start" && (
        <p role="status">{notice} {tr("Enter your current password to display the QR code. Scan it with Google Authenticator or Microsoft Authenticator on your phone.",
        "Saisissez votre mot de passe actuel pour afficher le QR code. Scannez-le sur votre téléphone avec Google Authenticator ou Microsoft Authenticator.")}</p>
      )}
      {!activation && user.mfa_enrollment_required && !user.must_change_password && (
        <p role="alert">
          {tr(
            "Staff must enable verification to access the platform.",
            "Le personnel doit activer la vérification pour accéder à la plateforme.",
          )}
        </p>
      )}
      {step === "idle" && (
        <>
          <p>
            {user.mfa_enabled
              ? tr(
                  "Use a code from your authenticator each time you sign in.",
                  "Utilisez un code de votre application d’authentification à chaque connexion.",
                )
              : tr(
                  "Protect your account with a password and a code from your authenticator app.",
                  "Protégez votre compte avec un mot de passe et un code généré par votre application d’authentification.",
                )}
          </p>
          {notice && <p role="status">{notice}</p>}
          <div className={styles.actions}>
            {user.must_change_password ? null : user.mfa_required_by_policy && user.mfa_enabled ? (
              <p>
                {tr(
                  "Your role requires two-step verification.",
                  "Votre rôle exige la vérification en deux étapes.",
                )}
              </p>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  announce("");
                  show(user.mfa_enabled ? "disable" : "start");
                }}
              >
                {user.mfa_enabled
                  ? tr("Disable verification", "Désactiver la vérification")
                  : tr("Set up verification", "Configurer la vérification")}
              </Button>
            )}
            {user.mfa_enabled && (
              <Button
                variant="outline"
                onClick={() => {
                  announce("");
                  show("renew");
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                {tr(
                  "Replace recovery codes",
                  "Renouveler les codes de secours",
                )}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                announce("");
                show("password");
              }}
            >
              <KeyRound size={16} aria-hidden="true" />
              {tr("Change password", "Changer le mot de passe")}
            </Button>
          </div>
        </>
      )}
      {step === "codes" ? (
        <>
          <p role="status">
            {tr(
              "Save these recovery codes in a safe place. They are shown only once, and each code works once.",
              "Conservez ces codes de secours en lieu sûr. Ils ne seront affichés qu’une fois et chacun est à usage unique.",
            )}
          </p>
          <ul className={styles.codes}>
            {codes.map((code, i) => (
              <li key={i}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
          <Button onClick={() => activation ? window.location.assign("/admin/") : close()}>
            {activation ? tr("I saved my codes · Open dashboard", "J’ai conservé mes codes · Ouvrir le tableau de bord") : tr("I saved my codes", "J’ai conservé mes codes")}
          </Button>
        </>
      ) : (
        step !== "idle" && (
          <form className="auth-form" onSubmit={submit} key={step}>
            {step === "password" && (
              <p>
                {tr(
                  "Use 12 to 128 characters. Changing your password signs out all other devices.",
                  "Utilisez de 12 à 128 caractères. Ce changement déconnectera les autres appareils.",
                )}
              </p>
            )}
            {step === "renew" && (
              <p>
                {tr(
                  "The old codes will stop working immediately. All other devices will be signed out.",
                  "Les anciens codes seront immédiatement invalidés et les autres appareils seront déconnectés.",
                )}
              </p>
            )}
            {step === "disable" && (
              <p>
                {tr(
                  "Disabling verification invalidates your recovery codes and ends other sessions.",
                  "La désactivation invalide vos codes de secours et ferme les autres sessions.",
                )}
              </p>
            )}
            {step === "verify" && factor && (
              <>
                <p>
                  {tr(
                    "Scan this code with your authenticator within ten minutes or enter the setup key manually. Keep it private.",
                    "Scannez ce code sous dix minutes ou saisissez la clé dans votre application d’authentification. Gardez-la confidentielle.",
                  )}
                </p>
                <QRCodeSVG
                  value={factor.otpauth_uri}
                  size={184}
                  marginSize={4}
                  title={tr(
                    "Authenticator setup",
                    "Configuration de l’authentificateur",
                  )}
                />
                <code className={styles.key}>{factor.secret}</code>
              </>
            )}
            {step !== "verify" && (
              <label>
                {tr("Current password", "Mot de passe actuel")}
                <input
                  name="password"
                  type="password"
                  autoFocus
                  required
                  autoComplete="current-password"
                />
              </label>
            )}
            {step === "password" && (
              <>
                <label>
                  {tr("New password", "Nouveau mot de passe")}
                  <input
                    required
                    name="new_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                  />
                </label>
                <label>
                  {tr(
                    "Confirm new password",
                    "Confirmer le nouveau mot de passe",
                  )}
                  <input
                    required
                    name="confirmation"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                  />
                </label>
              </>
            )}
            {step !== "start" && (step !== "password" || user.mfa_enabled) && (
              <label>
                {step === "verify"
                  ? tr("Six-digit code", "Code à six chiffres")
                  : tr(
                      "Authenticator or recovery code",
                      "Code d’authentification ou de secours",
                    )}
                <input
                  required
                  name="code"
                  spellCheck={false}
                  inputMode={step === "verify" ? "numeric" : "text"}
                  autoComplete="one-time-code"
                  maxLength={step === "verify" ? 6 : 64}
                />
              </label>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className={styles.actions}>
              <Button type="submit" disabled={busy}>
                {step === "password"
                  ? tr("Save new password", "Enregistrer le mot de passe")
                  : step === "renew"
                    ? tr("Confirm replacement", "Confirmer le renouvellement")
                    : step === "start"
                      ? activation ? tr("Display QR code", "Afficher le QR code") : tr("Continue", "Continuer")
                      : step === "verify"
                        ? tr("Activate verification", "Activer la vérification")
                        : tr(
                            "Confirm deactivation",
                            "Confirmer la désactivation",
                          )}
              </Button>
              {(!activation || step === "verify") && <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={() => { close(); if (activation) show("start"); }}
              >
                {activation ? tr("Start again", "Recommencer") : tr("Cancel", "Annuler")}
              </Button>}
            </div>
          </form>
        )
      )}
    </section>
  );
}
