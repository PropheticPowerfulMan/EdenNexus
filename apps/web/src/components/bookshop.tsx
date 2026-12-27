"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BookOpenText,
  Download,
  LockKeyhole,
  Plus,
  SquareArrowOutUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, type Locale, type Page, type User } from "@/lib/api";
import { isPages } from "@/lib/base-path";
import {
  bookAction,
  bookError,
  downloadBook,
  type Edition,
} from "./bookshop-access";
import { BookReader } from "./bookshop-reader";
import css from "./bookshop.module.css";

type Props = { locale: Locale; user?: User; onAuth: () => void };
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

export function Bookshop(props: Props) {
  return <Shop key={props.user?.id ?? "guest"} {...props} />;
}

function Shop({ locale, user, onAuth }: Props) {
  const tr = useCallback(
    (en: string, fr: string) => (locale === "fr" ? fr : en),
    [locale],
  );
  const [page, setPage] = useState(1);
  const [reading, setReading] = useState<string>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setReading(undefined), []);
  const manager = Boolean(
    user?.can_manage_site && !user.mfa_enrollment_required,
  );
  const books = useQuery({
    enabled: !isPages,
    queryKey: ["bookshop", user?.id, page],
    queryFn: ({ signal }) =>
      api<Page<Edition>>("/bookshop/?page=" + page, { signal }),
    retry: false,
    gcTime: 0,
    refetchInterval: (query) =>
      query.state.dataUpdateCount < 6 &&
      query.state.data?.results.some((b) => b.access === "open")
        ? 5000
        : false,
  });
  const order = useMutation({
    mutationFn: purchase,
    onSuccess: async (state) => {
      if (state !== "open") await books.refetch();
    },
  });

  const pending = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState<string>();
  const [feedback, setFeedback] = useState<{ id: string; message: string }>();
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(undefined), 7000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function save(book: Edition) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving(book.id);
    setFeedback(undefined);
    try {
      await downloadBook(book, controller.signal);
      setFeedback({
        id: book.id,
        message: tr(
          "Download started. Check your Downloads folder.",
          "Téléchargement lancé. Consultez vos téléchargements.",
        ),
      });
    } catch (error) {
      if (!controller.signal.aborted)
        setFeedback({ id: book.id, message: bookError(error, tr) });
    } finally {
      pending.current = null;
      setSaving(undefined);
    }
  }
  function downloadMessage(id: string) {
    if (saving === id) return tr("Preparing your PDF…", "Préparation du PDF…");
    return feedback?.id === id ? feedback.message : "";
  }
  const selected = books.data?.results.find(
    (book) =>
      book.id === reading && bookAction(book, !!user, manager) === "read",
  );
  return (
    <section
      className={css.shop}
      id="bookshop"
      aria-labelledby="bookshop-title"
    >
      <div className={css.emblem} aria-hidden="true">
        <BookOpenText size={32} strokeWidth={1.4} />
      </div>
      <div className={css.catalogue}>
        <span className="eyebrow">
          {tr("Digital editions", "Éditions numériques")}
        </span>
        <h2 id="bookshop-title">{tr("UFALME books", "Les livres d’UFALME")}</h2>
        {!isPages && manager && (
          <div className={css.editor}>
            <Button asChild>
              <a target="_self" href="/admin/bookshop/edition/add/">
                <Plus size={16} />
                {tr("Add a PDF book", "Ajouter un livre PDF")}
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a target="_self" href="/admin/bookshop/edition/">
                <SquareArrowOutUpRight size={16} />
                {tr("Manage editions", "Gérer les éditions")}
              </a>
            </Button>
          </div>
        )}
        {isPages ? (
          <p>
            {tr(
              "In the connected edition, sign in to read members’ books and purchased titles online, or save a personal PDF for offline use. Purchases and private copies are unavailable in this public preview.",
              "Sur le site connecté, identifiez-vous pour lire les livres réservés aux membres et vos achats ou enregistrer votre PDF personnel hors connexion. Les achats et les exemplaires privés sont indisponibles dans cet aperçu public.",
            )}
          </p>
        ) : books.isError ? (
          <Button
            variant="outline"
            onClick={() => (page === 1 ? books.refetch() : setPage(1))}
          >
            {tr("Reload the bookshop", "Recharger la librairie")}
          </Button>
        ) : !books.data ? (
          <p role="status">
            {tr("Loading editions…", "Chargement des éditions…")}
          </p>
        ) : !books.data.count ? (
          <p>
            {tr(
              "No books are available yet.",
              "Aucun livre n’est disponible pour le moment.",
            )}
          </p>
        ) : (
          <>
            <p>
              {user
                ? tr(
                    "Your PDF is licensed for personal use. Read online or save it on your own device.",
                    "Votre PDF est réservé à votre usage personnel. Lisez-le en ligne ou enregistrez-le sur votre appareil.",
                  )
                : tr(
                    "Sign in to read a free members’ edition or to access your purchases.",
                    "Connectez-vous pour lire une édition gratuite réservée aux membres ou retrouver vos achats.",
                  )}
            </p>
            {books.data.results.map((book) => {
              const test =
                book.mode === "sandbox" || book.mode === "stripe_test";
              const action = bookAction(book, !!user, manager);
              const price = book.free
                ? tr("Free for members", "Gratuit pour les membres")
                : new Intl.NumberFormat(locale, {
                    style: "currency",
                    currency: book.currency,
                  }).format(book.amount_minor / 100);
              return (
                <article key={book.id} aria-labelledby={"edition-" + book.id}>
                  <div>
                    <h3 lang={book.language} id={"edition-" + book.id}>
                      {book.title}
                    </h3>
                    <p>
                      {book.language === "fr" ? "Français" : "English"} ·{" "}
                      {book.pages} p. · PDF ·{" "}
                      {book.access === "paid"
                        ? tr("Purchased", "Acheté")
                        : price}
                    </p>
                    {test && (
                      <strong>
                        {tr(
                          "Test edition · No charge",
                          "Édition d’essai · Aucun débit",
                        )}
                      </strong>
                    )}
                    {book.access === "preview" && (
                      <p>
                        {book.listed
                          ? tr("Publisher preview", "Aperçu de l’éditeur")
                          : tr(
                              "Unpublished · Publisher preview",
                              "Hors catalogue · Aperçu de l’éditeur",
                            )}
                      </p>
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
                    {action === "sign-in" ? (
                      <Button onClick={onAuth}>
                        <LockKeyhole size={16} />
                        {tr("Sign in", "Se connecter")}
                      </Button>
                    ) : action === "read" ? (
                      <>
                        <Button
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            opener.current = event.currentTarget;
                            setFeedback(undefined);
                            setReading(book.id);
                          }}
                        >
                          <BookOpenText size={16} />
                          {tr("Read online", "Lire en ligne")}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={!!saving}
                          onClick={() => save(book)}
                        >
                          <Download size={16} />
                          {tr("Download PDF", "Télécharger le PDF")}
                        </Button>
                      </>
                    ) : action === "buy" ? (
                      <>
                        <Button
                          disabled={order.isPending}
                          onClick={() => order.mutate(book.id)}
                        >
                          <LockKeyhole size={16} />
                          {book.mode === "sandbox"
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
                            disabled={books.isFetching || order.isPending}
                            onClick={() => books.refetch()}
                          >
                            {tr("Check payment", "Vérifier le paiement")}
                          </Button>
                        )}
                      </>
                    ) : (
                      <p>{tr("Not available", "Indisponible")}</p>
                    )}
                  </div>
                  {downloadMessage(book.id) && !reading && (
                    <p role="status">{downloadMessage(book.id)}</p>
                  )}
                </article>
              );
            })}
            {order.isPending && (
              <p role="status">{tr("Please wait…", "Veuillez patienter…")}</p>
            )}
            {order.data === "expired" && (
              <p role="status">
                {tr(
                  "Checkout expired. You can start a new purchase.",
                  "La session de paiement a expiré. Vous pouvez recommencer.",
                )}
              </p>
            )}
            {order.isError && (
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
                  disabled={!books.data.previous || order.isPending || !!saving}
                  onClick={() => setPage(page - 1)}
                >
                  {tr("Previous", "Précédent")}
                </Button>
                <Button
                  variant="outline"
                  disabled={!books.data.next || order.isPending || !!saving}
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
      {selected && !isPages && (
        <BookReader
          book={selected}
          {...{ locale, tr, opener, close }}
          download={() => save(selected)}
          downloadBusy={!!saving}
          downloadMessage={downloadMessage(selected.id)}
        />
      )}
    </section>
  );
}
