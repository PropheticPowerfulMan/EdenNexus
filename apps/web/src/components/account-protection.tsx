"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck } from "lucide-react";
import { api, ApiError, type User } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { signalSessionChange } from "./account-recovery";
import styles from "./account-protection.module.css";

type Setup = { secret: string; otpauth_uri: string };
type Step = "idle" | "start" | "verify" | "codes" | "disable";
type Tr = (en: string, fr: string) => string;

export function AccountProtection({ user, tr }: { user: User; tr: Tr }) {
  const client = useQueryClient();
  const [step, show] = useState<Step>("idle");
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
      if (step === "verify") {
        const result = await api<{ recovery_codes: string[] }>(
          "/auth/mfa/confirm/",
          { method: "POST", body: JSON.stringify({ code }) },
        );
        setup(null);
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
        mfa_enabled: step === "verify",
        mfa_enrollment_required: false,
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
      <div className={styles.heading}>
        <ShieldCheck size={24} aria-hidden="true" />
        <h2 id="mfa-heading">
          {tr("Two-step verification", "Vérification en deux étapes")}
        </h2>
        <strong>
          {user.mfa_enabled ? tr("On", "Activée") : tr("Off", "Désactivée")}
        </strong>
      </div>
      {user.mfa_enrollment_required && (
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
          <Button onClick={close}>
            {tr("I saved my codes", "J’ai conservé mes codes")}
          </Button>
        </>
      ) : (
        step !== "idle" && (
          <form className="auth-form" onSubmit={submit} key={step}>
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
                  required
                  autoComplete="current-password"
                />
              </label>
            )}
            {step !== "start" && (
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
                {step === "start"
                  ? tr("Continue", "Continuer")
                  : step === "verify"
                    ? tr("Activate verification", "Activer la vérification")
                    : tr("Confirm deactivation", "Confirmer la désactivation")}
              </Button>
              <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={close}
              >
                {tr("Cancel", "Annuler")}
              </Button>
            </div>
          </form>
        )
      )}
    </section>
  );
}
