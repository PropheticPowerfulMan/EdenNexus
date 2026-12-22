"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  FlaskConical,
  ReceiptText,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, ApiError, type Locale, type Page, type User } from "@/lib/api";
import css from "./billing.module.css";

type Translate = (en: string, fr: string) => string;
type Props = { locale: Locale; tr: Translate; user?: User; onAuth: () => void };
type PlanCode =
  | "free"
  | "student"
  | "teacher"
  | "educator"
  | "institution"
  | "enterprise"
  | "sponsorship"
  | "donation";
type Plan = { code: PlanCode; amount_minor: number; one_time: boolean };
type Method = "card" | "mobile_money";
type Checkout = {
  id: string;
  plan: PlanCode;
  state: "open" | "paid" | "failed";
  created_at: string;
  settled_at: string | null;
  amount_minor: number;
  payment_method: Method;
  currency: string;
  coupon: string;
};
type History = Page<Checkout> & {
  plans: Plan[];
  current_plan: PlanCode;
  expires_at: string | null;
  currency: string;
  sandbox: true;
};
type Event = { checkout: string; outcome: "paid" | "failed" };

export function BillingPage(props: Props) {
  return <Sandbox key={props.user?.id ?? "guest"} {...props} />;
}

function Sandbox({ locale, tr, user, onAuth }: Props) {
  const [page, setPage] = useState(1);
  const [plan, setPlan] = useState<PlanCode>("student");
  const [method, setMethod] = useState<Method>("card");
  const [discount, setDiscount] = useState(false);
  const [selected, setSelected] = useState<Checkout | null>(null);
  const retryKey = useRef<{ payload: string; id: string } | null>(null);
  const client = useQueryClient();
  const history = useQuery({
    queryKey: ["billing", user?.id, page],
    queryFn: () => api<History>("/billing/?page=" + page),
    enabled: !!user,
    retry: false,
  });
  const data = history.data;
  const labels: Record<PlanCode, string> = {
    free: tr("Free", "Gratuit"),
    student: tr("Student Premium", "Étudiant Premium"),
    teacher: tr("Teacher Pro", "Enseignant Pro"),
    educator: tr("Educator Premium", "Éducateur Premium"),
    institution: tr("Institution", "Établissement"),
    enterprise: tr("Enterprise", "Entreprise"),
    sponsorship: tr("Sponsorship", "Parrainage"),
    donation: tr("Donation", "Don"),
  };
  const status = {
    open: tr("Ready for simulation", "Prêt pour la simulation"),
    failed: tr("Simulated failure", "Échec simulé"),
    paid: tr("Simulated success", "Succès simulé"),
  };
  const methods = { card: tr("Card", "Carte"), mobile_money: "Mobile Money" };
  const formatAmount = (value: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(
      value / 100,
    );
  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(date));
  const option = data?.plans.find((item) => item.code === plan);
  const action = useMutation({
    mutationFn: async (event: Event | null) => {
      if (event) {
        return api<Checkout>("/billing/" + event.checkout + "/simulate/", {
          method: "POST",
          body: JSON.stringify({ outcome: event.outcome }),
        });
      }
      const body = {
        plan,
        payment_method: method,
        coupon: discount && !option?.one_time ? "UFALME-DEMO" : "",
      };
      const payload = JSON.stringify(body);
      if (retryKey.current?.payload !== payload)
        retryKey.current = { payload, id: crypto.randomUUID() };
      return api<Checkout>("/billing/", {
        method: "POST",
        body: JSON.stringify({ ...body, idempotency_key: retryKey.current.id }),
      });
    },
    onSuccess: async (checkout) => {
      setSelected(checkout);
      setPage(1);
      retryKey.current = null;
      await client.invalidateQueries({ queryKey: ["billing", user?.id] });
    },
  });
  const busy = action.isPending;

  return (
    <section className={css.billing}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("UFALME Group · MEMBERSHIP", "UFALME Group · ADHÉSION")}
        </span>
        <h1>{tr("Membership and support", "Adhésion et soutien")}</h1>
        <p>
          {tr(
            "Essential discipleship and selected learning materials remain free.",
            "Les ressources essentielles de discipulat et une sélection de cours restent gratuites.",
          )}
        </p>
      </div>
      <div className={css.banner}>
        <FlaskConical size={21} />
        <p>
          <strong>{tr("Payment sandbox", "Simulation de paiement")}</strong>
          <br />
          {tr(
            "These prices are fictional. No money moves, no payment credentials are collected and access permissions stay the same.",
            "Les tarifs sont fictifs. Aucun débit, aucune collecte de coordonnées de paiement et aucune modification des droits d’accès.",
          )}
        </p>
      </div>
      {!user ? (
        <Button onClick={onAuth}>
          {tr(
            "Sign in to try a simulation",
            "Se connecter pour essayer la simulation",
          )}
        </Button>
      ) : history.isError ? (
        history.error instanceof ApiError && history.error.status === 404 ? (
          <p>
            {tr(
              "Payment simulations are disabled in this environment.",
              "Les simulations de paiement sont désactivées ici.",
            )}
          </p>
        ) : (
          <Button onClick={() => history.refetch()}>
            {tr("Retry loading history", "Recharger l’historique")}
          </Button>
        )
      ) : !data ? (
        <p role="status">{tr("Loading…", "Chargement…")}</p>
      ) : (
        <>
          <div className={css.current}>
            <span>{tr("Current simulation", "Simulation actuelle")}</span>
            <strong>{labels[data.current_plan]}</strong>
            {data.expires_at && (
              <span>
                {tr("Ends", "Fin le")} {formatDate(data.expires_at)}
              </span>
            )}
          </div>
          {action.isError && (
            <p role="alert">
              {tr(
                "Unable to update this simulation. Check your session and reload the history.",
                "Impossible de modifier la simulation. Vérifiez votre session et rechargez l’historique.",
              )}
            </p>
          )}
          {selected ? (
            <article className={css.card} aria-live="polite">
              <ReceiptText size={24} />
              <h2>{status[selected.state]}</h2>
              <p>
                {labels[selected.plan]} · {methods[selected.payment_method]} ·{" "}
                {formatAmount(selected.amount_minor, selected.currency)}
              </p>
              <p>{formatDate(selected.settled_at ?? selected.created_at)}</p>
              <p>
                {tr("Sandbox reference", "Référence de simulation")} ·{" "}
                {selected.id}
              </p>
              {selected.coupon && (
                <p>
                  {tr("Test coupon", "Code de test")} · {selected.coupon}
                </p>
              )}
              <div className={css.actions}>
                {selected.state === "open" && (
                  <>
                    <Button
                      disabled={busy}
                      onClick={() =>
                        action.mutate({
                          checkout: selected.id,
                          outcome: "paid",
                        })
                      }
                    >
                      {tr("Simulate success", "Simuler un succès")}
                    </Button>
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() =>
                        action.mutate({
                          checkout: selected.id,
                          outcome: "failed",
                        })
                      }
                    >
                      {tr("Simulate failure", "Simuler un échec")}
                    </Button>
                  </>
                )}
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => {
                    setSelected(null);
                    action.reset();
                  }}
                >
                  {tr("Back to options", "Revenir aux options")}
                </Button>
              </div>
            </article>
          ) : (
            <form
              className={css.card}
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy) action.mutate(null);
              }}
            >
              <h2>{tr("Try a checkout", "Essayer une commande")}</h2>
              <fieldset disabled={busy}>
                <legend>
                  {tr(
                    "Choose a plan or one-time contribution",
                    "Choisissez une formule ou un soutien ponctuel",
                  )}
                </legend>
                <div className={css.plans}>
                  {data.plans.map((item) => (
                    <label key={item.code}>
                      <input
                        type="radio"
                        name="plan"
                        checked={plan === item.code}
                        onChange={() => {
                          setPlan(item.code);
                          setDiscount(false);
                        }}
                      />
                      <span>
                        {labels[item.code]}
                        <small>
                          {formatAmount(item.amount_minor, data.currency)} ·{" "}
                          {item.one_time
                            ? tr("once", "unique")
                            : tr("30 days", "30 jours")}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
                <div className={css.actions}>
                  <label>
                    <input
                      type="radio"
                      name="method"
                      checked={method === "card"}
                      onChange={() => setMethod("card")}
                    />
                    <CreditCard size={17} />
                    {methods.card}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="method"
                      checked={method === "mobile_money"}
                      onChange={() => setMethod("mobile_money")}
                    />
                    <Smartphone size={17} />
                    {methods.mobile_money}
                  </label>
                </div>
                {!option?.one_time && (
                  <label>
                    <input
                      type="checkbox"
                      checked={discount}
                      onChange={(event) => setDiscount(event.target.checked)}
                    />
                    {tr(
                      "Apply test coupon UFALME-DEMO (20% off)",
                      "Appliquer le code UFALME-DEMO (−20 %)",
                    )}
                  </label>
                )}
              </fieldset>
              <Button type="submit" disabled={busy || !option}>
                {tr("Prepare simulation", "Préparer la simulation")}
              </Button>
            </form>
          )}
          <h2>{tr("Simulation history", "Historique des simulations")}</h2>
          {!data.count && (
            <p>
              {tr("No simulations yet.", "Aucune simulation pour le moment.")}
            </p>
          )}
          {data.results.map((item) => (
            <button
              key={item.id}
              className={css.entry}
              disabled={busy}
              onClick={() => {
                action.reset();
                setSelected(item);
              }}
            >
              <span>
                {labels[item.plan]}
                <small>{formatDate(item.created_at)}</small>
              </span>
              <span>{methods[item.payment_method]}</span>
              <span>{formatAmount(item.amount_minor, item.currency)}</span>
              <span>{status[item.state]} ↗</span>
            </button>
          ))}
          {(data.next || data.previous) && (
            <div className={css.actions}>
              <Button
                disabled={!data.previous || busy}
                variant="outline"
                onClick={() => setPage(page - 1)}
              >
                {tr("Previous", "Précédent")}
              </Button>
              <span>Page {page}</span>
              <Button
                disabled={!data.next || busy}
                variant="outline"
                onClick={() => setPage(page + 1)}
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
