"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpenText, Download, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, type Locale, type Page, type User } from "@/lib/api";
import { isPages } from "@/lib/base-path";
import css from "./bookshop.module.css";

type Props = { locale: Locale; user?: User; onAuth: () => void };
type Edition = {
  id: string;
  title: string;
  language: Locale;
  amount_minor: number;
  currency: string;
  pages: number;
  mode: "sandbox" | "stripe_test" | "stripe_live";
  access: "open" | "paid" | null;
};
type Order = { id: string; status: "open" | "paid" };
type Checkout = {
  status: "open" | "paid" | "pending" | "expired";
  url?: string;
};

async function purchase(id: string) {
  const order = await api<Order>("/bookshop/" + id + "/order/", {
    method: "POST",
  });
  if (order.status === "paid") return order.status;
  const checkout = await api<Checkout>(
    "/bookshop/orders/" + order.id + "/checkout/",
    {
      method: "POST",
    },
  );
  if (checkout.status === "open") {
    if (
      !checkout.url ||
      new URL(checkout.url).origin !== "https://checkout.stripe.com"
    )
      throw new Error("Invalid checkout");
    window.location.assign(checkout.url);
  }
  return checkout.status;
}

async function download(id: string) {
  const response = await fetch("/api/v1/bookshop/" + id + "/download/", {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
  });
  if (
    !response.ok ||
    response.headers.get("Content-Type") !== "application/pdf"
  )
    throw new Error("Download unavailable");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "UFALME-" + id.slice(0, 8) + ".pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "saved";
}

export function Bookshop(props: Props) {
  return <Shop key={props.user?.id ?? "guest"} {...props} />;
}

function Shop({ locale, user, onAuth }: Props) {
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  const [page, setPage] = useState(1);
  const books = useQuery({
    enabled: !isPages,
    queryKey: ["bookshop", user?.id, page],
    queryFn: ({ signal }) =>
      api<Page<Edition>>("/bookshop/?page=" + page, { signal }),
    retry: false,
    refetchInterval: (query) =>
      query.state.dataUpdateCount < 6 &&
      query.state.data?.results.some((b) => b.access === "open")
        ? 5000
        : false,
  });
  const action = useMutation({
    mutationFn: (book: Edition) =>
      book.access === "paid" ? download(book.id) : purchase(book.id),
    onSuccess: async (state) => {
      if (state !== "saved" && state !== "open") await books.refetch();
    },
  });
  return (
    <section
      className={css.shop}
      id="bookshop"
      aria-labelledby="bookshop-title"
    >
      <div className={css.emblem} aria-hidden="true">
        <BookOpenText size={32} strokeWidth={1.4} />
      </div>
      <div>
        <span className="eyebrow">
          {tr("Digital editions", "Éditions numériques")}
        </span>
        <h2 id="bookshop-title">
          {tr("The UFALME book", "Le livre d’UFALME")}
        </h2>
        {isPages || (!books.isError && books.data?.count === 0) ? (
          <p>
            {tr(
              "The digital edition is not yet on sale. Once released, you’ll be able to download your personal PDF and read it offline.",
              "L’édition numérique n’est pas encore en vente. Dès sa parution, vous pourrez télécharger votre exemplaire personnel au format PDF et le lire hors connexion.",
            )}
          </p>
        ) : books.isError ? (
          <Button variant="outline" onClick={() => books.refetch()}>
            {tr("Reload the bookshop", "Recharger la librairie")}
          </Button>
        ) : !books.data ? (
          <p role="status">
            {tr("Loading editions…", "Chargement des éditions…")}
          </p>
        ) : (
          <>
            <p>
              {tr(
                "Each PDF carries a licence number linked to your account. For personal use only.",
                "Chaque PDF porte un numéro de licence lié à votre compte. L’exemplaire est réservé à votre usage personnel.",
              )}
            </p>
            {books.data.results.map((book) => {
              const test = book.mode !== "stripe_live";
              const owned = book.access === "paid";
              const price = new Intl.NumberFormat(locale, {
                style: "currency",
                currency: book.currency,
              }).format(book.amount_minor / 100);
              return (
                <article key={book.id}>
                  <div>
                    <h3 lang={book.language}>{book.title}</h3>
                    <p>
                      {book.language === "fr" ? "Français" : "English"} ·{" "}
                      {book.pages} p. · PDF {!owned && "· " + price}
                    </p>
                    {test && (
                      <strong>
                        {tr(
                          "Test edition · No charge",
                          "Édition d’essai · Aucun débit",
                        )}
                      </strong>
                    )}
                    {book.access === "open" && (
                      <p>
                        {tr(
                          "Payment not confirmed yet. If you have paid, wait for confirmation.",
                          "Paiement en attente. Si vous avez payé, attendez la confirmation.",
                        )}
                      </p>
                    )}
                  </div>
                  <div className={css.controls}>
                    <Button
                      disabled={action.isPending}
                      onClick={() => (user ? action.mutate(book) : onAuth())}
                    >
                      {owned ? (
                        <Download size={16} />
                      ) : (
                        <LockKeyhole size={16} />
                      )}
                      {!user
                        ? tr("Sign in", "Se connecter")
                        : owned
                          ? tr("Download PDF", "Télécharger le PDF")
                          : book.mode === "sandbox"
                            ? tr("Simulate purchase", "Simuler l’achat")
                            : book.access === "open"
                              ? tr("Resume checkout", "Reprendre la commande")
                              : test
                                ? tr(
                                    "Try Stripe Checkout",
                                    "Tester Stripe Checkout",
                                  )
                                : tr("Buy with Stripe", "Acheter avec Stripe")}
                    </Button>
                    {book.access === "open" && (
                      <Button
                        variant="outline"
                        disabled={books.isFetching}
                        onClick={() => books.refetch()}
                      >
                        {tr("Check payment", "Vérifier le paiement")}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
            {action.isPending && (
              <p role="status">{tr("Please wait…", "Veuillez patienter…")}</p>
            )}
            {action.data === "expired" && (
              <p role="status">
                {tr(
                  "Checkout expired. You can start a new purchase.",
                  "La session de paiement a expiré. Vous pouvez recommencer.",
                )}
              </p>
            )}
            {action.isError && (
              <p role="alert">
                {tr(
                  "Request unsuccessful. Check your connection and sign-in, then try again in a minute.",
                  "La demande a échoué. Vérifiez votre connexion et votre session, puis réessayez dans une minute.",
                )}
              </p>
            )}
            {(books.data.next || books.data.previous) && (
              <div className={css.controls}>
                <Button
                  variant="outline"
                  disabled={!books.data.previous || action.isPending}
                  onClick={() => setPage(page - 1)}
                >
                  {tr("Previous", "Précédent")}
                </Button>
                <Button
                  variant="outline"
                  disabled={!books.data.next || action.isPending}
                  onClick={() => setPage(page + 1)}
                >
                  {tr("Next", "Suivant")}
                </Button>
              </div>
            )}
          </>
        )}
        <details>
          <summary>
            {tr("How do I read offline?", "Comment lire hors connexion ?")}
          </summary>
          <p>
            {tr(
              "Save the PDF on your own device while online. Open it from Files or Downloads with a PDF reader. A charged phone or e-reader works during a power cut. Signing out won’t remove a saved copy.",
              "En ligne, enregistrez le PDF sur votre appareil personnel. Ouvrez-le depuis Fichiers ou Téléchargements avec un lecteur PDF. Une liseuse ou un téléphone chargé suffit pendant une coupure de courant. La déconnexion du site ne supprime pas le fichier enregistré.",
            )}
          </p>
        </details>
      </div>
    </section>
  );
}
