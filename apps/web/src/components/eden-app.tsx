"use client";
import { DesktopMenuToggle, DisplayControls } from "./display-controls";
import { ScrollIndicator } from "./scroll-indicator";
import { InstallApp, useInstallPrompt } from "./install-app";
import {
  RecoveryDialog,
  readResetLink,
  signalSessionChange,
  localTab,
} from "./account-recovery";
import { CoursePath } from "./course-path";
import { publicPath, isPages } from "@/lib/base-path";
import { QRCodeSVG } from "qrcode.react";
import { Headphones, School, CreditCard } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
  useMutation,
} from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Citation } from "./citation";
import { matchesResource, resourceKind } from "@/lib/library";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  Compass,
  GraduationCap,
  Library,
  Landmark,
  Leaf,
  LockKeyhole,
  Search,
  Globe2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Check,
  CheckCircle2,
  LogOut,
  Menu,
  X,
  WifiOff,
  Download,
  ShieldCheck,
  FileText,
  Sparkles,
  Users,
  Heart,
  Feather,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  Award,
  Trash2,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  api,
  ApiError,
  localize,
  courseTone,
  type Locale,
  type User,
  type Course,
  type Page,
  type Resource,
  type HeritageArticle,
} from "@/lib/api";
import dynamic from "next/dynamic";
const ManualPage = dynamic(() => import("./manual").then((m) => m.ManualPage));
const TeachersPage = dynamic(
  () => import("./teachers").then((m) => m.TeachersPage),
  {
    loading: () => (
      <div
        role="status"
        className="skeleton-card"
        aria-label="Loading / Chargement"
      >
        <div />
        <span />
      </div>
    ),
  },
);
const CampusPage = dynamic(() => import("./campus").then((m) => m.CampusPage), {
  loading: () => (
    <div
      role="status"
      className="skeleton-card"
      aria-label="Loading / Chargement"
    >
      <div />
      <span />
    </div>
  ),
});
const AssistantsPage = dynamic(
  () => import("./assistants").then((m) => m.AssistantsPage),
  {
    loading: () => (
      <div
        role="status"
        className="skeleton-card"
        aria-label="Loading / Chargement"
      >
        <div />
        <span />
      </div>
    ),
  },
);
const BillingPage = dynamic(
  () => import("./billing").then((m) => m.BillingPage),
  {
    loading: () => (
      <div
        role="status"
        className="skeleton-card"
        aria-label="Loading / Chargement"
      >
        <div />
        <span />
      </div>
    ),
  },
);
const Player = dynamic(() => import("./player").then((m) => m.Player), {
  loading: () => (
    <div
      role="status"
      className="skeleton-card"
      aria-label="Loading / Chargement"
    >
      <div />
      <span />
    </div>
  ),
});
const StudioPage = dynamic(() => import("./studio").then((m) => m.StudioPage));
const PracticeQuiz = dynamic(() =>
  import("./studio").then((m) => m.PracticeQuiz),
);
const SessionsPage = dynamic(() =>
  import("./sessions").then((m) => m.SessionsPage),
);
const PrivateLibrary = dynamic(() =>
  import("./private-library").then((m) => m.PrivateLibrary),
);
type Tr = (en: string, fr: string) => string;
type Learning = {
  enrollments: {
    course: Course;
    progress: number;
    completed_lesson_ids: string[];
    certificate_id: string | null;
  }[];
  completed_lessons: number;
  certificates: number;
};
type Journal = { id: string; title: string; body: string; created_at: string };
export function EdenApp() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30000, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Workspace />
    </QueryClientProvider>
  );
}
function Workspace() {
  useInstallPrompt();
  const pathname = usePathname().replace(/\/$/, "") || "/",
    router = useRouter(),
    qc = useQueryClient();
  const [locale, setLocale] = useState<Locale>("en"),
    [preferencesReady, setPreferencesReady] = useState(false),
    [mobile, setMobile] = useState(false),
    [authOpen, setAuthOpen] = useState(false),
    [recovery, setRecovery] = useState<string | null>(null),
    [search, setSearch] = useState(""),
    [offline, setOffline] = useState(false),
    [notice, setNotice] = useState("");
  const tr: Tr = (en, fr) => (locale === "fr" ? fr : en);
  const me = useQuery({
    queryKey: ["me"],
    enabled: !isPages,
    queryFn: ({ signal }) => api<User>("/auth/me/", { signal }),
    refetchInterval: (query) => (query.state.data ? 60_000 : false),
    refetchOnWindowFocus: (query) => (query.state.data ? "always" : false),
    retry: false,
  });
  // A device can be revoked remotely. Never keep showing the old query data
  // after an authoritative refusal. A connectivity failure is recoverable.
  const revoked =
    me.error instanceof ApiError &&
    [401, 403].includes(me.error.status) &&
    !!me.data;
  const user = revoked ? undefined : me.data;
  useEffect(() => {
    if (!revoked) return;
    qc.setQueryData(["me"], null);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    setSearch("");
    setNotice(
      locale === "fr"
        ? "Votre session a pris fin. Reconnectez-vous pour accéder à vos données."
        : "Your session ended. Sign in again to access your data.",
    );
    router.replace("/");
  }, [revoked, qc, locale, router]);
  useEffect(() => {
    if (isPages) return;
    const readLink = () => {
      const link = readResetLink();
      if (link) {
        setAuthOpen(false);
        setRecovery(link);
      }
    };
    readLink();
    window.addEventListener("hashchange", readLink);
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted && qc.getQueryData(["me"]))
        void qc.invalidateQueries({ queryKey: ["me"] });
    };
    window.addEventListener("pageshow", resume);
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("eden-session")
        : null;
    if (channel)
      channel.onmessage = (event) => {
        if (event.data === localTab || typeof event.data !== "string") return;
        qc.clear();
        window.location.reload();
      };
    return () => {
      channel?.close();
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("hashchange", readLink);
    };
  }, [qc]);
  useEffect(() => {
    if (user?.mfa_enrollment_required && pathname !== "/sessions")
      router.replace("/sessions");
  }, [user, pathname, router]);
  const mobileOpener = useRef<HTMLButtonElement>(null);
  const mobileCloser = useRef<HTMLButtonElement>(null);
  const restoreMenuFocus = useRef(false);
  function closeMenu() {
    restoreMenuFocus.current = true;
    setMobile(false);
  }
  useEffect(() => {
    if (!mobile) {
      if (restoreMenuFocus.current) {
        restoreMenuFocus.current = false;
        mobileOpener.current?.focus({ preventScroll: true });
      }
      return;
    }
    mobileCloser.current?.focus({ preventScroll: true });
    const drawer = mobileCloser.current?.closest("aside");
    function onKey(event: KeyboardEvent) {
      if (!(event.target instanceof Node) || !drawer?.contains(event.target)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
      } else if (event.key === "Tab") {
        const controls = drawer.querySelectorAll<HTMLElement>("a[href],button:enabled");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    const desktop = window.matchMedia("(min-width: 761px)");
    const collapseDrawer = () => {
      if (desktop.matches) setMobile(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    desktop.addEventListener("change", collapseDrawer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      desktop.removeEventListener("change", collapseDrawer);
      document.removeEventListener("keydown", onKey);
    };
  }, [mobile]);
  useEffect(() => {
    try {
      if (localStorage.getItem("eden-locale") === "fr") setLocale("fr");
    } catch {
      // Browsers may block storage. Keep the in-memory preferences.
    }
    setPreferencesReady(true);
    setOffline(!navigator.onLine);
    const on = () => setOffline(!navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register(publicPath("/sw.js"), {
          scope: publicPath("/"),
          updateViaCache: "none",
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  useEffect(() => {
    if (!preferencesReady) return;
    document.documentElement.lang = locale;
    try {
      localStorage.setItem("eden-locale", locale);
    } catch {
      // Preferences still apply for this page.
    }
  }, [locale, preferencesReady]);
  useEffect(() => {
    setMobile(false);
    setNotice("");
  }, [pathname]);
  async function logout() {
    try {
      await api("/auth/logout/", { method: "POST", body: "{}" });
      signalSessionChange();
      await qc.cancelQueries();
      qc.setQueryData(["me"], null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      setSearch("");
      router.replace("/");
      let cleaned = true;
      try {
        localStorage.removeItem("eden-draft");
      } catch {
        cleaned = false;
      }
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith("eden-authorized"))
              .map((k) => caches.delete(k)),
          );
        }
      } catch {
        cleaned = false;
      }
      setNotice(
        !cleaned
          ? tr(
              "Signed out. Browser settings prevented a full local cleanup.",
              "Déconnecté. Les paramètres du navigateur ont empêché le nettoyage local complet.",
            )
          : tr(
              "Signed out. Private session data has been cleared.",
              "Déconnecté. Les données privées de session ont été effacées.",
            ),
      );
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  const nav = [
    { href: "/", icon: Compass, label: tr("Discover", "Découvrir") },
    {
      href: "/learn",
      icon: GraduationCap,
      label: tr("My learning", "Mes formations"),
    },
    {
      href: "/teachers",
      icon: Users,
      label: tr("Teachers Hub", "Enseignants"),
    },
    {
      href: "/library",
      icon: Library,
      label: tr("Digital library", "Bibliothèque"),
    },
    {
      href: "/listen",
      icon: Headphones,
      label: tr("Eden Media", "Eden Média"),
    },
    {
      href: "/heritage",
      icon: Landmark,
      label: tr("African heritage", "Patrimoine africain"),
    },
    { href: "/campus", icon: School, label: tr("My campus", "Établissement") },
    {
      href: "/assistants",
      icon: Sparkles,
      label: tr("Study assistants", "Assistants d’étude"),
    },
    {
      href: "/billing",
      icon: CreditCard,
      label: tr("Plans & billing", "Abonnements"),
    },
    {
      href: "/manual",
      icon: BookOpen,
      label: tr("User manual", "Manuel d’utilisation"),
    },
  ].filter(
    (item) =>
      !isPages ||
      !["/learn", "/campus", "/assistants", "/billing"].includes(item.href),
  );
  const coursePath = pathname.startsWith("/courses/"),
    certificatePath = pathname.startsWith("/certificates/");
  const pageLabel = coursePath
    ? "Eden Academy"
    : certificatePath
      ? tr("Certificate verification", "Vérification du certificat")
      : pathname === "/journal"
        ? tr("Private journal", "Journal privé")
        : pathname === "/sessions"
          ? tr("Active sessions", "Sessions actives")
          : pathname === "/studio"
            ? tr("Instructor studio", "Studio enseignant")
            : pathname === "/about"
              ? tr("Our vision", "Notre vision")
              : nav.find((n) => n.href === pathname)?.label || "Eden";
  return (
    <div className="workspace">
      <a href="#main-content" className="skip-link" inert={mobile}>
        {tr("Skip to content", "Aller au contenu")}
      </a>
      {mobile && (
        <button
          className="sidebar-scrim"
          tabIndex={-1}
          aria-hidden="true"
          onClick={closeMenu}
          aria-label={tr("Close navigation", "Fermer la navigation")}
        />
      )}
      <aside
        id="eden-sidebar"
        role={mobile ? "dialog" : undefined}
        aria-modal={mobile || undefined}
        aria-label={mobile ? tr("Navigation menu", "Menu de navigation") : undefined}
        className={mobile ? "sidebar is-open" : "sidebar"}
        onClick={(event) => {
          if (
            mobile &&
            event.target instanceof Element &&
            event.target.closest("a")
          )
            closeMenu();
        }}
      >
        <div className="drawer-heading">
          {mobile && (
            <button
              type="button"
              ref={mobileCloser}
              className="drawer-close"
              onClick={closeMenu}
              aria-label={tr("Close navigation", "Fermer la navigation")}
            >
              <X size={19} />
            </button>
          )}
          <Link href="/" className="brand">
            <img src={publicPath("/logo.svg")} alt="" width="44" height="48" />
            <span>
              EDEN NEXUS{" "}
              <small>
                {tr("LEARN. GROW. BELONG.", "APPRENDRE. GRANDIR. PARTAGER.")}
              </small>
            </span>
          </Link>
        </div>
        <div className="workspace-select">
          <span className="workspace-avatar">
            <Globe2 size={19} />
          </span>
          <span>
            {tr("The global campus", "Le campus mondial")}
            <small>
              {tr("A world of possibilities", "Un monde de possibilités")}
            </small>
          </span>
          <span className="status-dot" />
        </div>
        <span className="nav-caption">
          {tr("EXPLORE EDEN", "EXPLORER EDEN")}
        </span>
        <nav aria-label={tr("Main navigation", "Navigation principale")}>
          {nav.map((n) => (
            <Link
              key={n.href}
              title={n.label}
              aria-label={n.label}
              href={n.href}
              aria-current={pathname === n.href ? "page" : undefined}
              className={pathname === n.href ? "nav-link active" : "nav-link"}
            >
              <n.icon size={20} />
              <span>{n.label}</span>
              {pathname === n.href && <span className="active-dot" />}
            </Link>
          ))}
        </nav>
        <span className="nav-caption second-caption">
          {tr("YOUR INNER SPACE", "VOTRE ESPACE INTÉRIEUR")}
        </span>
        <nav aria-label={tr("Personal navigation", "Navigation personnelle")}>
          {!isPages && (
            <Link
              href="/journal"
              title={tr("Private journal", "Journal privé")}
              aria-label={tr("Private journal", "Journal privé")}
              className={
                pathname === "/journal" ? "nav-link active" : "nav-link"
              }
              aria-current={pathname === "/journal" ? "page" : undefined}
            >
              <Feather size={20} />
              <span>{tr("Private journal", "Journal privé")}</span>
              <LockKeyhole size={13} />
            </Link>
          )}
          <Link
            href="/about"
            title={tr("Our vision", "Notre vision")}
            aria-label={tr("Our vision", "Notre vision")}
            className={pathname === "/about" ? "nav-link active" : "nav-link"}
            aria-current={pathname === "/about" ? "page" : undefined}
          >
            <Leaf size={20} />
            <span>{tr("Our vision", "Notre vision")}</span>
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="purpose-card">
            <span className="purpose-icon">
              <Sparkles size={20} />
            </span>
            <p>
              {tr("Your next chapter", "Votre prochain chapitre")}
              <em>{tr("starts with purpose.", "commence avec un but.")}</em>
            </p>
            <Link href="/about">
              {tr("Discover our mission", "Découvrir notre mission")}
              <ArrowUpRight size={15} />
            </Link>
          </div>
          <DisplayControls locale={locale} />
          <div className="sidebar-signature">KNOWLEDGE · FAITH · HERITAGE</div>
        </div>
      </aside>
      <div className="main-shell" inert={mobile}>
        <header className="topbar">
          <div className="topbar-title">
            <DesktopMenuToggle locale={locale} />
            <button
              ref={mobileOpener}
              aria-controls="eden-sidebar"
              className="mobile-menu"
              aria-haspopup="dialog"
              onClick={() => setMobile(!mobile)}
              aria-expanded={mobile}
              aria-label={tr("Open navigation", "Ouvrir la navigation")}
            >
              <Menu size={23} />
            </button>
            <span className="breadcrumb">
              Eden Nexus <ChevronRight size={13} />
            </span>
            <span className="page-label" key={pageLabel}>{pageLabel}</span>
          </div>
          <div className="topbar-actions">
            {["/", "/library", "/heritage"].includes(pathname) && (
              <label className="global-search">
                <Search size={17} />
                <input
                  aria-label={tr(
                    "Search this collection",
                    "Rechercher dans cette collection",
                  )}
                  placeholder={tr(
                    "Find your next discovery…",
                    "Votre prochaine découverte…",
                  )}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                  }}
                />
              </label>
            )}
            <button
              className="language-button"
              onClick={() => setLocale(locale === "en" ? "fr" : "en")}
              aria-label={
                  locale === "en" ? "EN · Switch to French" : "FR · Passer en anglais"
              }
            >
              <Globe2 size={17} />
              {locale.toUpperCase()}
              <ChevronDown size={12} />
            </button>
            <span className="header-divider" />
            {user ? (
              <div className="account">
                <Link
                  href="/sessions"
                    aria-label={user.display_name + " · " + tr("Manage sessions", "Gérer les sessions")}
                  className="account"
                >
                    <span className="avatar" aria-hidden="true">
                    {user.display_name?.slice(0, 1).toUpperCase() || "E"}
                  </span>
                  <span className="account-name">{user.display_name}</span>
                </Link>
                <button
                  className="icon-control"
                  onClick={logout}
                  aria-label={tr("Sign out", "Se déconnecter")}
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAuthOpen(true)}
              >
                {tr("Sign in", "Se connecter")}
                <ArrowUpRight size={15} />
              </Button>
            )}
          </div>
          <ScrollIndicator />
        </header>
        {offline && (
          <div className="connection-banner" role="status">
            <WifiOff size={16} />
            {tr(
              "You’re offline. Private data is never stored in the public offline cache.",
              "Vous êtes hors ligne. Les données privées ne sont jamais stockées dans le cache public.",
            )}
          </div>
        )}
        {notice && (
          <div className="notice" role="status">
            {notice}
            <button
              onClick={() => setNotice("")}
              aria-label={tr("Dismiss", "Fermer")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <main id="main-content" className="main-content">
          {pathname === "/manual" && <ManualPage locale={locale} />}
          {isPages && pathname !== "/manual" && (
            <div className="public-edition">
              <BookOpen size={16} />
              <span>
                {tr(
                  "Public edition · Browse lessons and audio without an account.",
                  "Édition publique · Cours et enregistrements en accès libre.",
                )}
              </span>
              <button onClick={() => setAuthOpen(true)}>
                {tr("Install app", "Installer l’application")}
              </button>
            </div>
          )}
          {pathname === "/" && <Discover {...{ locale, tr, search, user }} />}
          {pathname === "/learn" && (
            <LearningPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {coursePath && (
            <CoursePage
              slug={pathname.split("/")[2]}
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/listen" && preferencesReady && (
            <Player {...{ locale, tr }} />
          )}
          {pathname === "/campus" && (
            <CampusPage
              key={user?.id || "guest"}
              {...{ tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/assistants" && (
            <AssistantsPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/billing" && (
            <BillingPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/sessions" && (
            <SessionsPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/studio" && (
            <StudioPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {!isPages && pathname === "/teachers" && (
            <div className="studio-link">
              <Link className="button button-outline" href="/studio">
                {tr("Instructor studio", "Studio enseignant")}{" "}
                <ArrowUpRight size={16} />
              </Link>
            </div>
          )}
          {pathname === "/teachers" && (
            <TeachersPage
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/library" &&
            (!isPages && user ? (
              <PrivateLibrary
                key={user.id}
                userId={user.id}
                {...{ locale, tr, search }}
              />
            ) : (
              <LibraryPage {...{ locale, tr, search }} />
            ))}
          {pathname === "/heritage" && (
            <HeritagePage {...{ locale, tr, search }} />
          )}
          {pathname === "/journal" && (
            <JournalPage
              key={user?.id || "guest"}
              {...{ locale, tr, user }}
              onAuth={() => setAuthOpen(true)}
            />
          )}
          {pathname === "/about" && (
            <AboutPage tr={tr} onAuth={() => setAuthOpen(true)} />
          )}
          {certificatePath && isPages && (
            <section className="page-title">
              <h1>
                {tr("Certificate verification", "Vérification du certificat")}
              </h1>
              <p>
                {tr(
                  "The public prototype issues no certificates. Use the connected campus that issued your certificate to verify it.",
                  "Le prototype public ne délivre aucun certificat. Pour vérifier le vôtre, utilisez le campus connecté qui l’a délivré.",
                )}
              </p>
              <Link href="/manual" className="button button-outline">
                <BookOpen size={16} />
                {tr("User manual", "Manuel d’utilisation")}
              </Link>
            </section>
          )}
          {certificatePath && !isPages && (
            <CertificatePage
              key={user?.id || "guest"}
              id={pathname.split("/")[2]}
              userId={user?.id}
              {...{ locale, tr }}
            />
          )}
        </main>
        <footer className="footer">
          <span>
            © {new Date().getFullYear()} EDEN NEXUS{" "}
            <span className="footer-dot">·</span>
            {tr("Knowledge with purpose.", "Le savoir avec un but.")}
          </span>
          <span>
            {tr("Demonstration learning content", "Contenus de démonstration")}
            <span className="footer-dot">·</span>
            <Link href="/about">
              {tr(
                "Privacy & our commitments",
                "Confidentialité et engagements",
              )}
            </Link>
          </span>
        </footer>
      </div>
      {authOpen && (
        <AuthDialog
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          onRecover={() => {
            setAuthOpen(false);
            setRecovery("");
          }}
          {...{ tr, locale }}
        />
      )}
      {!isPages && recovery !== null && (
        <RecoveryDialog
          key={recovery}
          token={recovery}
          tr={tr}
          onClose={() => setRecovery(null)}
          onLogin={() => {
            setRecovery(null);
            setAuthOpen(true);
          }}
        />
      )}
    </div>
  );
}
function SectionHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}
function State({
  loading,
  error,
  empty,
  tr,
  onRetry,
}: {
  loading?: boolean;
  error?: Error | null;
  empty?: boolean;
  tr: Tr;
  onRetry?: () => void;
}) {
  if (loading)
    return (
      <div
        className="skeleton-grid"
        aria-busy="true"
        aria-label={tr("Loading", "Chargement")}
      >
        {[1, 2, 3].map((n) => (
          <div key={n} className="skeleton-card">
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
    );
  if (error)
    return (
      <div className="empty-state" role="alert">
        <AlertCircle size={28} />
        <h3>{tr("We couldn’t load this yet", "Chargement indisponible")}</h3>
        <p>
          {tr(
            "Check your connection and try again.",
            "Vérifiez votre connexion et réessayez.",
          )}
        </p>
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw size={15} />
            {tr("Try again", "Réessayer")}
          </Button>
        )}
      </div>
    );
  if (empty)
    return (
      <div className="empty-state">
        <Search size={28} />
        <h3>{tr("A little room for discovery", "Place à la découverte")}</h3>
        <p>
          {tr(
            "No results yet. Try another subject or clear your search.",
            "Aucun résultat. Essayez un autre sujet ou effacez votre recherche.",
          )}
        </p>
      </div>
    );
  return null;
}
function CourseCard({
  course,
  locale,
  tr,
}: {
  course: Course;
  locale: Locale;
  tr: Tr;
}) {
  const tone = courseTone(course);
  return (
    <article className="course-card">
      <Link
        className={"course-art " + tone}
        href={"/courses/" + course.slug}
        tabIndex={-1}
        aria-hidden="true"
      >
        <img src={publicPath("/art-" + tone + ".svg")} alt="" />
        <span className="course-label">
          {tone === "heritage"
            ? tr("AFRICAN HERITAGE", "PATRIMOINE AFRICAIN")
            : tone === "faith"
              ? tr("DISCIPLESHIP", "DISCIPULAT")
              : tone === "teaching"
                ? tr("TEACHERS HUB", "ESPACE ENSEIGNANTS")
                : "EDEN ACADEMY"}
        </span>
        <span className="art-arrow">
          <ArrowUpRight size={18} />
        </span>
      </Link>
      <div className="course-info">
        <div className="course-meta">
          <span>{tr("Introductory course", "Cours d’introduction")}</span>
          <span>
            <Clock3 size={12} />
            {course.duration_minutes} min
          </span>
        </div>
        <h3>
          <Link href={"/courses/" + course.slug}>
            {localize(course, locale)}
          </Link>
        </h3>
        <p>{locale === "fr" ? course.summary_fr : course.summary}</p>
        <div className="course-bottom">
          <span className="instructor">
            <span className={"mini-avatar " + tone}>
              {course.instructor_name?.slice(0, 1) || "E"}
            </span>
            {course.instructor_name}
          </span>
          <Link
            href={"/courses/" + course.slug}
            aria-label={
              tr("Explore course", "Explorer le cours") +
              ": " +
              localize(course, locale)
            }
          >
            {tr("Explore course", "Explorer le cours")}
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}
function Discover({
  locale,
  tr,
  search,
  user,
}: {
  locale: Locale;
  tr: Tr;
  search: string;
  user?: User;
}) {
  const courses = useQuery({
    queryKey: ["courses", user?.id],
    queryFn: () => api<Page<Course>>("/courses/"),
  });
  const [category, setCategory] = useState("all");
  const reduced = useReducedMotion();
  const all = courses.data?.results || [];
  const filtered = all.filter(
    (c) =>
      (category === "all" ||
        courseTone(c) === category ||
        (category === "teaching" && courseTone(c) === "research")) &&
      (localize(c, locale) + " " + c.summary + " " + c.summary_fr)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="page-intro">
        <div>
          <div className="intro-kicker">
            <span />
            {tr(
              "A WORLD OF LEARNING, ROOTED IN PURPOSE",
              "UN MONDE DE SAVOIR, ENRACINÉ DANS UN BUT",
            )}
          </div>
          <h1>
            {user
              ? tr("Welcome back, ", "Heureux de vous revoir, ") +
                user.display_name.split(" ")[0]
              : tr(
                  "A place to learn. A purpose to grow.",
                  "Un lieu pour apprendre. Un but pour grandir.",
                )}
          </h1>
          <p>
            {tr(
              "Enrich your mind, deepen your faith, and reconnect with your heritage.",
              "Enrichissez votre esprit, approfondissez votre foi et retrouvez votre patrimoine.",
            )}
          </p>
        </div>
        <span className="edition-badge">
          <span />
          {tr("DEMO COLLECTION", "COLLECTION DÉMO")}
        </span>
      </div>
      <motion.section
        className="hero"
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
      >
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <span className="tiny-line" />
            {tr("KNOWLEDGE MEETS PURPOSE", "LE SAVOIR RENCONTRE LE SENS")}
          </div>
          <h2>
            {tr("Rooted in heritage.", "Enracinés dans l’histoire.")}
            <br />
            <em>
              {tr("Growing beyond borders.", "Grandissons sans frontières.")}
            </em>
          </h2>
          <p>
            {tr(
              "Extraordinary learning begins with who you are. Explore education, faith, and African heritage — all in one connected world.",
              "Un apprentissage extraordinaire commence avec votre identité. Explorez le savoir, la foi et le patrimoine africain dans un monde connecté.",
            )}
          </p>
          <div className="hero-buttons">
            <Button asChild variant="secondary">
              <a href="#course-catalog">
                {tr("Explore your possibilities", "Explorez vos possibilités")}
                <ArrowUpRight size={17} />
              </a>
            </Button>
            <Link className="hero-text-link" href="/about">
              {tr("The Eden vision", "La vision Eden")}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="hero-footnote">
            <span className="hero-seal">
              <Leaf size={15} />
            </span>
            {tr(
              "Educate the mind. Transform the soul. Restore the identity.",
              "Éduquer l’esprit. Transformer l’âme. Restaurer l’identité.",
            )}
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <img src={publicPath("/hero-garden.svg")} alt="" />
        </div>
      </motion.section>
      <div className="pillar-grid">
        {[
          {
            icon: BookOpen,
            title: tr("Expand your knowledge", "Élargissez vos connaissances"),
            desc: tr(
              "Learning that opens doors",
              "Un savoir qui ouvre des portes",
            ),
            href: "#course-catalog",
          },
          {
            icon: Heart,
            title: tr("Deepen your faith", "Approfondissez votre foi"),
            desc: tr("A journey of discipleship", "Un parcours de discipulat"),
            href: all.find((c) => courseTone(c) === "faith")
              ? "/courses/" + all.find((c) => courseTone(c) === "faith")!.slug
              : "#course-catalog",
          },
          {
            icon: Landmark,
            title: tr("Rediscover your roots", "Retrouvez vos racines"),
            desc: tr(
              "Stories that shape who we are",
              "Des récits qui nous façonnent",
            ),
            href: "/heritage",
          },
          {
            icon: Users,
            title: tr("Share your purpose", "Partagez votre vocation"),
            desc: tr("A vision built on community", "Une vision de communauté"),
            href: "/about",
          },
        ].map((p, i) => (
          <Link className="pillar" key={p.title} href={p.href}>
            <span className={"pillar-icon pillar-" + i}>
              <p.icon size={21} />
            </span>
            <span>
              <strong>{p.title}</strong>
              <small>{p.desc}</small>
            </span>
            <ChevronRight size={16} />
          </Link>
        ))}
      </div>
      <div className="discovery-columns">
        <section className="catalog" id="course-catalog">
          <SectionHeading
            eyebrow={tr(
              "CURIOSITY IS THE BEGINNING",
              "LA CURIOSITÉ EST UN DÉBUT",
            )}
            title={tr(
              "Discover your next chapter",
              "Découvrez votre prochain chapitre",
            )}
          >
            <span className="catalog-count">
              {all.length} {tr("courses", "cours")}
              <SlidersHorizontal size={15} />
            </span>
          </SectionHeading>
          <div
            className="catalog-tabs"
            role="group"
            aria-label={tr("Filter courses", "Filtrer les cours")}
          >
            {[
              ["all", tr("All courses", "Tous les cours")],
              ["teaching", tr("Education", "Éducation")],
              ["faith", tr("Faith & purpose", "Foi et vocation")],
              ["heritage", tr("African heritage", "Patrimoine africain")],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-pressed={category === key}
                className={category === key ? "selected" : ""}
                onClick={() => setCategory(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <State
            loading={courses.isLoading}
            error={courses.error}
            empty={!courses.isLoading && !filtered.length}
            tr={tr}
            onRetry={() => courses.refetch()}
          />
          <div className="course-grid">
            {filtered.map((c) => (
              <CourseCard key={c.id} course={c} {...{ locale, tr }} />
            ))}
          </div>
        </section>
        <aside className="discovery-aside">
          <div className="journal-promo">
            <span className="aside-eyebrow">
              <Feather size={15} />
              {tr("A MOMENT FOR YOU", "UN MOMENT POUR VOUS")}
            </span>
            <span className="quote-mark">“</span>
            <blockquote>
              {tr(
                "Wisdom is the principal thing; therefore get wisdom.",
                "La sagesse est la chose principale ; acquiers donc la sagesse.",
              )}
            </blockquote>
            <span className="quote-source">
              {tr(
                "PROVERBS 4:7 · KJV, PUBLIC DOMAIN",
                "PROVERBES 4:7 · TRADUCTION DE DÉMONSTRATION",
              )}
            </span>
            <div className="aside-rule" />
            <p>
              {tr(
                "What is one thing you’d like to understand more deeply today?",
                "Que souhaitez-vous mieux comprendre aujourd’hui ?",
              )}
            </p>
            <Button asChild variant="outline">
              <Link href={isPages ? "/manual" : "/journal"}>
                {isPages
                  ? tr("Read the manual", "Consulter le manuel")
                  : tr("Open your journal", "Ouvrir votre journal")}
                <Feather size={14} />
              </Link>
            </Button>
            <small>
              <LockKeyhole size={11} />
              {tr("Private. Personal. Yours.", "Privé. Personnel. À vous.")}
            </small>
          </div>
          <Link href="/heritage" className="heritage-promo">
            <div className="heritage-promo-top">
              <span>
                {tr("THE HERITAGE COLLECTION", "LA COLLECTION PATRIMOINE")}
              </span>
              <ArrowUpRight size={20} />
            </div>
            <Landmark size={38} strokeWidth={1} />
            <h3>
              {tr("Our stories.", "Nos histoires.")}
              <br />
              <em>{tr("Our inheritance.", "Notre héritage.")}</em>
            </h3>
            <p>
              {tr(
                "Explore African history through sources, context, and curiosity.",
                "Explorez l’histoire africaine à travers ses sources et ses contextes.",
              )}
            </p>
            <span className="heritage-promo-link">
              {tr("Begin the discovery", "Commencer la découverte")}
              <ArrowRight size={16} />
            </span>
          </Link>
        </aside>
      </div>
      <section className="mission-strip">
        <div className="mission-symbol">
          <img src={publicPath("/logo.svg")} alt="" width="44" height="48" />
        </div>
        <div>
          <span className="eyebrow">
            {tr(
              "ONE VISION. GENERATIONS OF POSSIBILITY.",
              "UNE VISION. DES GÉNÉRATIONS DE POSSIBILITÉS.",
            )}
          </span>
          <h2>
            {tr(
              "More than learning. A legacy in the making.",
              "Plus qu’apprendre. Un héritage à construire.",
            )}
          </h2>
        </div>
        <Button asChild variant="outline">
          <Link href="/about">
            {tr("Meet Eden Nexus", "Découvrir Eden Nexus")}
            <ArrowUpRight size={16} />
          </Link>
        </Button>
      </section>
    </>
  );
}

// Validation must never probe dynamic code generation on CSP-protected pages.
z.config({ jitless: true });

function AuthDialog({
  open,
  onClose,
  onRecover,
  tr,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  onRecover: () => void;
  tr: Tr;
  locale: Locale;
}) {
  const [create, setCreate] = useState(false),
    [code, setCode] = useState<string | null>(null),
    [emailCode, setEmailCode] = useState<string | null>(null),
    [error, setError] = useState("");
  const qc = useQueryClient();
  const schema = z.object({
    display_name: z.string().max(80),
    email: z.email(
      tr("Enter a valid email.", "Saisissez une adresse e-mail valide."),
    ),
    password: z
      .string()
      .min(
        create ? 12 : 1,
        create
          ? tr(
              "Use at least 12 characters.",
              "Utilisez au moins 12 caractères.",
            )
          : tr("Enter your password.", "Saisissez votre mot de passe."),
      ),
  });
  type Fields = z.infer<typeof schema>;
  const {
    register: field,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { display_name: "", email: "", password: "" },
  });
  function changeMode() {
    // Reset before the new fields appear so fast input cannot be cleared later.
    reset();
    setCode(null);
    setEmailCode(null);
    setError("");
    setCreate(!create);
  }
  async function submit(data: Fields) {
    setError("");
    if (create && !data.display_name.trim()) {
      setError(tr("Please enter your name.", "Veuillez saisir votre nom."));
      return;
    }
    try {
      const signedIn = await api<User | { email_verification_required: true }>(
        create ? "/auth/register/" : "/auth/login/",
        {
          method: "POST",
          body: JSON.stringify({
            ...data,
            locale,
            ...(code !== null ? { code: code.trim() } : {}),
            ...(create && emailCode !== null ? { email_code: emailCode } : {}),
          }),
        },
      );
      if ("email_verification_required" in signedIn) {
        setEmailCode("");
        return;
      }
      signalSessionChange();
      qc.setQueryData(["me"], signedIn);
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      onClose();
      reset();
    } catch (e) {
      if (create && e instanceof ApiError && e.requiresEmailCode) {
        setError(
          tr(
            "Check your code. If it has expired, request a new one.",
            "Vérifiez le code. S’il a expiré, demandez-en un nouveau.",
          ),
        );
        setEmailCode("");
        return;
      }
      if (!create && e instanceof ApiError && e.requiresCode) {
        if (code !== null)
          setError(
            tr(
              "Check the code and try again.",
              "Vérifiez le code et réessayez.",
            ),
          );
        setCode("");
        return;
      }
      setError((e as Error).message);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => !v && onClose()}
      title={
        isPages
          ? tr("EDEN NEXUS · Public edition", "EDEN NEXUS · Édition publique")
          : create
            ? tr("Begin your Eden journey", "Commencez votre parcours Eden")
            : tr(
                "Welcome to your next chapter",
                "Bienvenue dans votre prochain chapitre",
              )
      }
      description={
        isPages
          ? tr(
              "Explore the public library, install the app or open the manual. Sign-in and saved progress require a connected server and are unavailable on GitHub Pages.",
              "Consultez la bibliothèque, installez l’application ou ouvrez le manuel. La connexion et la sauvegarde des progrès nécessitent un serveur et sont indisponibles sur GitHub Pages.",
            )
          : tr(
              "A secure space for learning, faith, and discovery.",
              "Un espace sécurisé pour apprendre, croire et découvrir.",
            )
      }
    >
      {!isPages && (
        <>
          <form className="auth-form" onSubmit={handleSubmit(submit)}>
            {create && (
              <label>
                {tr("Full name", "Nom complet")}
                <input autoComplete="name" {...field("display_name")} />
              </label>
            )}
            <label>
              {tr("Email", "E-mail")}
              <input
                type="email"
                autoComplete="email"
                readOnly={emailCode !== null}
                {...field("email")}
              />
              {errors.email && (
                <small role="alert">{errors.email.message}</small>
              )}
            </label>
            <label>
              {tr("Password", "Mot de passe")}
              <input
                type="password"
                autoComplete={create ? "new-password" : "current-password"}
                {...field("password")}
              />
              {errors.password && (
                <small role="alert">{errors.password.message}</small>
              )}
            </label>
            {create && emailCode !== null && (
              <>
                <p role="status" className="form-help" id="email-code-help">
                  {tr(
                    "If this address is eligible, you’ll receive an eight-digit code. Enter it here within 10 minutes. If you already have an account, sign in.",
                    "Si cette adresse est disponible, vous recevrez un code à huit chiffres. Saisissez-le ici dans les 10 minutes. Si vous avez déjà un compte, connectez-vous.",
                  )}
                </p>
                <label>
                  {tr("Email verification code", "Code reçu par e-mail")}
                  <input
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    aria-describedby="email-code-help"
                    inputMode="numeric"
                    pattern="[0-9]{8}"
                    maxLength={8}
                    value={emailCode}
                    onChange={(event) =>
                      setEmailCode(event.target.value.replace(/\D/g, ""))
                    }
                  />
                </label>
                <p className="auth-switch">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setError("");
                      setEmailCode(null);
                    }}
                  >
                    {tr(
                      "Change email or request a new code",
                      "Modifier l’adresse ou demander un autre code",
                    )}
                  </button>
                </p>
              </>
            )}
            {!create && code !== null && (
              <label>
                {tr(
                  "Authenticator or recovery code",
                  "Code d’authentification ou de secours",
                )}
                <input
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  spellCheck={false}
                  value={code}
                  maxLength={64}
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
            )}
            {create && emailCode === null && (
              <p className="form-help">
                {tr(
                  "Use 12+ characters. This development edition is for adults 18 and over. Use fictional data only.",
                  "Utilisez au moins 12 caractères. Cette édition est réservée aux adultes de 18 ans et plus. Utilisez uniquement des données fictives.",
                )}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? tr("Please wait…", "Veuillez patienter…")
                : create && emailCode !== null
                  ? tr(
                      "Verify and create account",
                      "Vérifier et créer le compte",
                    )
                  : create
                    ? tr("Create account", "Créer un compte")
                    : tr("Sign in", "Se connecter")}
              <ArrowRight size={16} />
            </Button>
          </form>
          {!create && (
            <p className="auth-switch">
              <button type="button" disabled={isSubmitting} onClick={onRecover}>
                {tr("Forgot password?", "Mot de passe oublié ?")}
              </button>
            </p>
          )}
          <p className="auth-switch">
            {create
              ? tr("Already part of Eden?", "Déjà membre d’Eden ?")
              : tr("New to Eden Nexus?", "Nouveau sur Eden Nexus ?")}{" "}
            <button type="button" disabled={isSubmitting} onClick={changeMode}>
              {create
                ? tr("Sign in", "Se connecter")
                : tr("Create account", "Créer un compte")}
            </button>
          </p>
          <div className="secure-note">
            <ShieldCheck size={14} />
            {tr(
              "Protected sessions. Private by design.",
              "Sessions protégées. Confidentialité dès la conception.",
            )}
          </div>
        </>
      )}
      <div className="login-tools">
        <InstallApp locale={locale} />
        <Link href="/manual" onClick={onClose}>
          <BookOpen size={17} />
          {tr("User manual", "Manuel d’utilisation")}
          <ArrowUpRight size={15} />
        </Link>
      </div>
    </Dialog>
  );
}
function PageTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="page-title">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}
function SignInPrompt({
  tr,
  onAuth,
  kind,
}: {
  tr: Tr;
  onAuth: () => void;
  kind: string;
}) {
  return (
    <>
      <PageTitle
        eyebrow={tr("YOUR PERSONAL SPACE", "VOTRE ESPACE PERSONNEL")}
        title={
          kind === "journal"
            ? tr("Room for reflection.", "Un espace de réflexion.")
            : tr("Your journey starts here.", "Votre parcours commence ici.")
        }
        description={
          kind === "journal"
            ? tr(
                "A private place to reflect on your learning and faith.",
                "Un lieu privé pour réfléchir à votre apprentissage et votre foi.",
              )
            : tr(
                "Keep your progress and grow at your own pace.",
                "Conservez votre progression et apprenez à votre rythme.",
              )
        }
      />
      <div className="empty-state sign-in-prompt">
        <LockKeyhole size={36} />
        <h2>
          {tr("A space that belongs to you", "Un espace qui vous appartient")}
        </h2>
        <p>
          {tr(
            "Sign in or create a free account to open your personal space.",
            "Connectez-vous ou créez un compte gratuit pour ouvrir votre espace personnel.",
          )}
        </p>
        <Button onClick={onAuth}>
          {tr("Sign in", "Se connecter")}
          <ArrowUpRight size={16} />
        </Button>
        <small>
          {tr(
            "No payment details required.",
            "Aucune information de paiement requise.",
          )}
        </small>
      </div>
    </>
  );
}
function LearningPage({
  locale,
  tr,
  user,
  onAuth,
}: {
  locale: Locale;
  tr: Tr;
  user?: User;
  onAuth: () => void;
}) {
  const learning = useQuery({
    queryKey: ["learning", user?.id],
    queryFn: () => api<Learning>("/learning/"),
    enabled: !!user,
  });
  if (!user) return <SignInPrompt {...{ tr, onAuth }} kind="learning" />;
  return (
    <>
      <PageTitle
        eyebrow={tr("YOUR LEARNING JOURNEY", "VOTRE PARCOURS")}
        title={tr(
          "Small steps. Lasting growth.",
          "De petits pas. Une croissance durable.",
        )}
        description={tr(
          "Return to what matters. Every lesson is a step forward.",
          "Retrouvez l’essentiel. Chaque leçon est un pas en avant.",
        )}
      />
      <div className="stat-grid">
        {[
          {
            icon: BookOpen,
            value: learning.data?.enrollments.length || 0,
            label: tr("Courses enrolled", "Cours suivis"),
          },
          {
            icon: CheckCircle2,
            value: learning.data?.completed_lessons || 0,
            label: tr("Lessons completed", "Leçons terminées"),
          },
          {
            icon: Award,
            value: learning.data?.certificates || 0,
            label: tr("Certificates earned", "Certificats obtenus"),
          },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <s.icon size={22} />
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </div>
        ))}
      </div>
      <SectionHeading
        title={tr("Continue your journey", "Poursuivez votre parcours")}
      />
      <State
        loading={learning.isLoading}
        error={learning.error}
        tr={tr}
        onRetry={() => learning.refetch()}
      />
      {learning.data?.enrollments.length === 0 && (
        <div className="empty-state">
          <BookOpen size={32} />
          <h3>
            {tr(
              "Your first chapter is waiting",
              "Votre premier chapitre vous attend",
            )}
          </h3>
          <p>
            {tr(
              "Choose a course and enroll for free to begin.",
              "Choisissez un cours et inscrivez-vous gratuitement.",
            )}
          </p>
          <Button asChild>
            <Link href="/">
              {tr("Explore courses", "Explorer les cours")}
              <ArrowRight size={16} />
            </Link>
          </Button>
        </div>
      )}
      <div className="learning-grid">
        {learning.data?.enrollments.map((e) => (
          <article className="learning-card" key={e.course.id}>
            <div className={"learning-art " + courseTone(e.course)}>
              <img
                alt=""
                src={publicPath("/art-" + courseTone(e.course) + ".svg")}
              />
            </div>
            <div>
              <span className="eyebrow">EDEN ACADEMY</span>
              <h3>{localize(e.course, locale)}</h3>
              <div className="progress-label">
                <span>{tr("Your progress", "Votre progression")}</span>
                <strong>{Math.round(e.progress)}%</strong>
              </div>
              <progress value={e.progress} max={100} />
              <div className="learning-actions">
                <Button asChild>
                  <Link href={"/courses/" + e.course.slug}>
                    {e.progress === 100
                      ? tr("Review course", "Revoir le cours")
                      : tr("Continue learning", "Continuer le cours")}
                    <ArrowRight size={15} />
                  </Link>
                </Button>
                {e.certificate_id && (
                  <Link
                    className="text-link"
                    href={"/certificates/" + e.certificate_id}
                  >
                    {tr("View certificate", "Voir le certificat")}
                    <Award size={16} />
                  </Link>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
function CoursePage({
  slug,
  locale,
  tr,
  user,
  onAuth,
}: {
  slug: string;
  locale: Locale;
  tr: Tr;
  user?: User;
  onAuth: () => void;
}) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    const position = Number(
      new URLSearchParams(window.location.search).get("lesson"),
    );
    setSelected(
      Number.isSafeInteger(position) && position > 0 ? position - 1 : 0,
    );
    setError("");
  }, [slug]);
  const course = useQuery({
    queryKey: ["course", slug, user?.id],
    queryFn: () => api<Course>("/courses/" + slug + "/"),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const mutation = useMutation({
    mutationFn: async (path: string) =>
      api(path, { method: "POST", body: "{}" }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["course"] });
      await qc.invalidateQueries({ queryKey: ["learning"] });
    },
    onError: (e) => setError((e as Error).message),
  });
  const c = course.data;
  if (!c || course.isError)
    return (
      <State
        loading={course.isLoading}
        error={course.error}
        tr={tr}
        onRetry={() => course.refetch()}
      />
    );
  const lesson = c.lessons?.[selected] || c.lessons?.[0],
    done = c.completed_lesson_ids || [];
  return (
    <>
      <Link className="back-link" href="/">
        <ArrowLeft size={15} />
        {tr("Back to discovery", "Retour à la découverte")}
      </Link>
      <section className={"course-detail-hero " + courseTone(c)}>
        <div>
          <span className="eyebrow">
            {tr(
              "EDEN ACADEMY · DEMONSTRATION COURSE",
              "EDEN ACADEMY · COURS DE DÉMONSTRATION",
            )}
          </span>
          <h1>{localize(c, locale)}</h1>
          <p>{locale === "fr" ? c.summary_fr : c.summary}</p>
          <div className="detail-metadata">
            <span>
              <Users size={16} />
              {c.instructor_name}
            </span>
            <span>
              <Clock3 size={16} />
              {c.duration_minutes} min
            </span>
            <span>
              <BookOpen size={16} />
              {c.lessons.length} {tr("lessons", "leçons")}
            </span>
          </div>
        </div>
        <img src={publicPath("/art-" + courseTone(c) + ".svg")} alt="" />
      </section>
      <CoursePath course={c} locale={locale} tr={tr} signedIn={Boolean(user)} />
      {!c.enrolled ? (
        !isPages &&
        (!user || c.learning_path?.eligible !== false) && (
          <div className="enrollment-banner">
            <div>
              <h2>
                {tr(
                  "Make this your next chapter",
                  "Faites-en votre prochain chapitre",
                )}
              </h2>
              <p>
                {tr(
                  "Free access. Learn at your pace. Receive a verifiable completion certificate.",
                  "Accès gratuit. Apprenez à votre rythme. Recevez un certificat vérifiable.",
                )}
              </p>
            </div>
            <Button
              disabled={mutation.isPending}
              onClick={() =>
                user
                  ? mutation.mutate("/courses/" + slug + "/enroll/")
                  : onAuth()
              }
            >
              {mutation.isPending
                ? tr("Enrolling…", "Inscription…")
                : tr("Enroll for free", "S’inscrire gratuitement")}
              <ArrowRight size={17} />
            </Button>
          </div>
        )
      ) : (
        <div className="enrollment-progress">
          <span>
            <CheckCircle2 size={18} />
            {tr("You’re enrolled", "Vous êtes inscrit")}
          </span>
          <progress value={c.progress} max={100} />
          <strong>{Math.round(c.progress)}%</strong>
          {c.certificate_id && (
            <Link
              className="text-link"
              href={"/certificates/" + c.certificate_id}
            >
              {tr("View certificate", "Voir le certificat")}
              <Award size={18} />
            </Link>
          )}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="lesson-layout">
        <nav
          className="lesson-nav"
          aria-label={tr("Course lessons", "Leçons du cours")}
        >
          <h2>{tr("Your course chapters", "Chapitres du cours")}</h2>
          {c.lessons.map((l, i) => (
            <button
              key={l.id}
              className={selected === i ? "current" : ""}
              aria-current={selected === i ? "step" : undefined}
              onClick={() => setSelected(i)}
            >
              <span
                className={
                  done.includes(l.id) ? "lesson-number done" : "lesson-number"
                }
              >
                {done.includes(l.id) ? (
                  <Check size={15} />
                ) : (
                  String(i + 1).padStart(2, "0")
                )}
              </span>
              <span>{localize(l, locale)}</span>
              <ChevronRight size={15} />
            </button>
          ))}
          <p>
            <ShieldCheck size={16} />
            {tr(
              isPages
                ? "The lessons are open for reading."
                : "Your progress is saved securely to your account.",
              isPages
                ? "Les leçons sont en accès libre."
                : "Votre progression est enregistrée de manière sécurisée.",
            )}
          </p>
        </nav>
        <article className="lesson-content">
          {lesson ? (
            <>
              <span className="eyebrow">
                {tr("CHAPTER", "CHAPITRE")}{" "}
                {String(selected + 1).padStart(2, "0")}
              </span>
              <h2>{localize(lesson, locale)}</h2>
              <div className="prose">
                {(locale === "fr" ? lesson.body_fr : lesson.body)
                  .split("\n\n")
                  .map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
              </div>
              {c.learning_path?.eligible === false ? (
                <p className="lesson-preview">
                  <BookOpen size={16} />
                  {tr("Open for reading.", "Lecture libre.")}
                </p>
              ) : c.enrolled ? (
                <div className="lesson-complete">
                  <Button
                    disabled={mutation.isPending || done.includes(lesson.id)}
                    onClick={() =>
                      mutation.mutate(
                        "/courses/" +
                          slug +
                          "/lessons/" +
                          lesson.id +
                          "/complete/",
                      )
                    }
                  >
                    {done.includes(lesson.id) ? (
                      <>
                        <CheckCircle2 size={17} />
                        {tr("Lesson completed", "Leçon terminée")}
                      </>
                    ) : (
                      <>
                        {tr("Mark lesson complete", "Terminer la leçon")}
                        <Check size={16} />
                      </>
                    )}
                  </Button>
                  {selected < c.lessons.length - 1 && (
                    <Button
                      variant="outline"
                      onClick={() => setSelected(selected + 1)}
                    >
                      {tr("Next lesson", "Leçon suivante")}
                      <ArrowRight size={16} />
                    </Button>
                  )}
                </div>
              ) : (
                <p className="lesson-preview">
                  <BookOpen size={16} />
                  {tr(
                    isPages
                      ? "Open lesson. Progress is not recorded in the public edition."
                      : "Free reading. Enroll to save your progress and earn a completion certificate.",
                    isPages
                      ? "Lecture libre. Cette édition publique ne conserve pas votre progression."
                      : "Lecture libre. Inscrivez-vous pour enregistrer votre progression et obtenir un certificat.",
                  )}
                </p>
              )}
            </>
          ) : (
            <p>
              {tr(
                "Lessons are not available yet.",
                "Les leçons ne sont pas encore disponibles.",
              )}
            </p>
          )}
        </article>
      </div>
      {c.enrolled && c.learning_path?.eligible !== false && (
        <PracticeQuiz {...{ slug, locale, tr }} />
      )}
    </>
  );
}
function LibraryPage({
  locale,
  tr,
  search,
}: {
  locale: Locale;
  tr: Tr;
  search: string;
}) {
  const resources = useQuery({
    queryKey: ["resources"],
    queryFn: () => api<Page<Resource>>("/resources/"),
  });
  const [selected, setSelected] = useState<Resource | null>(null);
  const [kind, setKind] = useState("");
  const books = resources.data?.results ?? [];
  const kinds = [
    ...new Set(books.flatMap((book) => (book.kind ? [book.kind] : []))),
  ];
  const list = books.filter(
    (book) => (!kind || book.kind === kind) && matchesResource(book, search),
  );
  return (
    <>
      <PageTitle
        eyebrow={tr(
          "EDEN LIBRARY & TEACHERS HUB",
          "BIBLIOTHÈQUE ET ESPACE ENSEIGNANTS",
        )}
        title={tr(
          "Good knowledge deserves to be shared.",
          "Le savoir mérite d’être partagé.",
        )}
        description={tr(
          "Open educational resources for thoughtful teachers, curious students, and lifelong learners.",
          "Des ressources éducatives ouvertes pour enseignants, étudiants et apprenants de tous horizons.",
        )}
      />
      <div className="library-banner">
        <Library size={38} strokeWidth={1} />
        <div>
          <h2>
            {tr(
              "A small collection. An open world.",
              "Une petite collection. Un monde ouvert.",
            )}
          </h2>
          <p>
            {tr(
              "Every resource includes a clear license. This founding collection contains demonstration materials.",
              "Chaque ressource indique sa licence. Cette première collection contient des supports de démonstration.",
            )}
          </p>
        </div>
        <span className="tag">{tr("OPEN LEARNING", "SAVOIR OUVERT")}</span>
      </div>
      {kinds.length > 1 && (
        <div
          role="group"
          className="library-kinds"
          aria-label={tr("Resource type", "Type de ressource")}
        >
          {["", ...kinds].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {value
                ? resourceKind(value, locale)
                : tr("All resources", "Tout afficher")}
            </button>
          ))}
          <span role="status">
            {list.length} / {books.length}
          </span>
        </div>
      )}
      <State
        loading={resources.isLoading}
        error={resources.error}
        empty={!resources.isLoading && !list.length}
        tr={tr}
        onRetry={() => resources.refetch()}
      />
      <div className="resource-grid">
        {list.map((r, i) => (
          <article className="resource-card" key={r.id}>
            <div className={"resource-cover resource-cover-" + (i % 3)}>
              <FileText size={45} strokeWidth={1} />
              <span>
                EDEN
                <br />
                COLLECTION
              </span>
            </div>
            <div>
              <span className="eyebrow">{resourceKind(r.kind, locale)}</span>
              <h2>{localize(r, locale)}</h2>
              <p>
                {locale === "fr"
                  ? r.description_fr || r.summary_fr
                  : r.description || r.summary}
              </p>
              <div className="resource-license">
                <ShieldCheck size={14} />
                {r.license ||
                  tr("License in resource", "Licence dans la ressource")}
              </div>
              <Button variant="outline" onClick={() => setSelected(r)}>
                {tr("Read resource", "Lire la ressource")}
                <ArrowUpRight size={16} />
              </Button>
            </div>
          </article>
        ))}
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(v) => !v && setSelected(null)}
        title={selected ? localize(selected, locale) : ""}
        description={tr(
          "Licensed educational material · Demonstration collection",
          "Support éducatif sous licence · Collection de démonstration",
        )}
      >
        <div className="prose resource-reading">
          {selected &&
            (locale === "fr"
              ? selected.body_fr ||
                selected.description_fr ||
                selected.summary_fr ||
                ""
              : selected.body || selected.description || selected.summary || ""
            )
              .split("\n\n")
              .map((p, i) => <p key={i}>{p}</p>)}
        </div>
        {selected && (
          <div className="citation-row">
            <span>
              {[selected.author, selected.license].filter(Boolean).join(" · ")}
            </span>
            <Citation book={selected} locale={locale} />
          </div>
        )}
      </Dialog>
    </>
  );
}
function HeritagePage({
  locale,
  tr,
  search,
}: {
  locale: Locale;
  tr: Tr;
  search: string;
}) {
  const articles = useQuery({
    queryKey: ["heritage"],
    queryFn: () => api<Page<HeritageArticle>>("/heritage/"),
  });
  const [selected, setSelected] = useState<HeritageArticle | null>(null);
  const [era, setEra] = useState<number | null>(null);
  const list =
    articles.data?.results.filter(
      (a) =>
        (era === null || a.year === era) &&
        (localize(a, locale) + " " + a.body)
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) || [];
  return (
    <>
      <PageTitle
        eyebrow={tr("EDEN AFRICAN HERITAGE", "EDEN PATRIMOINE AFRICAIN")}
        title={tr(
          "Our past is a beginning.",
          "Notre passé est un commencement.",
        )}
        description={tr(
          "Explore African histories with curiosity, careful sources, and respect for living traditions.",
          "Explorez les histoires africaines avec curiosité, sources rigoureuses et respect des traditions vivantes.",
        )}
      />
      <section className="heritage-feature">
        <div>
          <span className="eyebrow">
            {tr("HISTORY, WITH CONTEXT", "L’HISTOIRE DANS SON CONTEXTE")}
          </span>
          <h2>
            {tr("Many voices.", "De multiples voix.")}
            <br />
            <em>
              {tr("A richer understanding.", "Une compréhension enrichie.")}
            </em>
          </h2>
          <p>
            {tr(
              "We distinguish documented evidence, scholarly interpretation, and oral tradition. Demonstration articles introduce research questions; they are not a substitute for expert-reviewed scholarship.",
              "Nous distinguons les faits documentés, les interprétations savantes et les traditions orales. Les articles de démonstration ouvrent des pistes de recherche, sans remplacer un travail scientifique validé.",
            )}
          </p>
        </div>
        <img src={publicPath("/art-heritage.svg")} alt="" />
      </section>
      <SectionHeading
        title={tr("Start with a story", "Commencez par une histoire")}
        description={tr(
          "Explore readings and research prompts by date. Some dates are illustrative markers.",
          "Parcourez les lectures et sujets de recherche par date. Certaines dates sont indicatives.",
        )}
      />
      <div
        className="era-filter"
        role="group"
        aria-label={tr("Timeline", "Chronologie")}
      >
        <button onClick={() => setEra(null)} aria-pressed={era === null}>
          {tr("All periods", "Toutes les périodes")}
        </button>
        {Array.from(new Set(articles.data?.results.map((a) => a.year))).map(
          (year) => (
            <button
              key={year}
              onClick={() => setEra(year)}
              aria-pressed={era === year}
            >
              {year < 0 ? Math.abs(year) + tr(" BCE", " av. J.-C.") : year}
            </button>
          ),
        )}
      </div>
      <State
        loading={articles.isLoading}
        error={articles.error}
        empty={!articles.isLoading && !list.length}
        tr={tr}
        onRetry={() => articles.refetch()}
      />
      <div className="heritage-articles">
        {list.map((a, i) => (
          <article key={a.id}>
            <span className="article-index">0{i + 1}</span>
            <div>
              <span className="eyebrow">
                {a.evidence_type === "demonstration"
                  ? tr("RESEARCH PROMPT", "SUJET DE RECHERCHE")
                  : a.evidence_type === "verified-fact"
                    ? tr("VERIFIED FACT", "FAIT VÉRIFIÉ")
                    : a.evidence_type === "oral-tradition"
                      ? tr("ORAL TRADITION", "TRADITION ORALE")
                      : tr("INTERPRETATION · DEMO", "INTERPRÉTATION · DÉMO")}
              </span>
              <h2>{localize(a, locale)}</h2>
              <p>
                {locale === "fr"
                  ? a.summary_fr || a.body_fr.slice(0, 160)
                  : a.summary || a.body.slice(0, 160)}
              </p>
              <Button variant="ghost" onClick={() => setSelected(a)}>
                {a.source_url
                  ? tr("Read with source", "Lire avec la source")
                  : tr("Open research prompt", "Ouvrir le sujet de recherche")}
                <ArrowUpRight size={16} />
              </Button>
            </div>
            <Landmark size={50} strokeWidth={0.8} />
          </article>
        ))}
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(v) => !v && setSelected(null)}
        title={selected ? localize(selected, locale) : ""}
        description={tr(
          "Demonstration article · Historical context and source transparency",
          "Article de démonstration · Contexte historique et transparence des sources",
        )}
      >
        <div className="prose resource-reading">
          {selected &&
            (locale === "fr" ? selected.body_fr : selected.body)
              .split("\n\n")
              .map((p, i) => <p key={i}>{p}</p>)}
        </div>
        <h3>
          {tr(
            "Sources & further reading",
            "Sources et lectures complémentaires",
          )}
        </h3>
        {selected?.source_url?.startsWith("https://") ? (
          <a
            className="text-link"
            href={selected.source_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {selected.source_title || selected.source_url}
            <ArrowUpRight size={13} />
          </a>
        ) : (
          <p>
            {tr(
              "This research prompt has no verified citation yet.",
              "Ce sujet de recherche ne comporte pas encore de référence vérifiée.",
            )}
          </p>
        )}
      </Dialog>
    </>
  );
}

function JournalPage({
  locale,
  tr,
  user,
  onAuth,
}: {
  locale: Locale;
  tr: Tr;
  user?: User;
  onAuth: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [error, setError] = useState(""),
    [deleting, setDeleting] = useState<string | null>(null);
  const entries = useQuery({
    queryKey: ["journals", user?.id],
    queryFn: () => api<Page<Journal> | Journal[]>("/journals/"),
    enabled: !!user,
  });
  const create = useMutation({
    mutationFn: () =>
      api("/journals/", {
        method: "POST",
        body: JSON.stringify({ title, body }),
      }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      setError("");
      qc.invalidateQueries({ queryKey: ["journals"] });
    },
    onError: (e) => setError((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api("/journals/" + id + "/", { method: "DELETE" }),
    onSuccess: () => {
      setDeleting(null);
      qc.invalidateQueries({ queryKey: ["journals"] });
    },
    onError: (e) => setError((e as Error).message),
  });
  if (!user) return <SignInPrompt {...{ tr, onAuth }} kind="journal" />;
  const data = entries.data,
    list = Array.isArray(data) ? data : data?.results || [];
  return (
    <>
      <PageTitle
        eyebrow={tr("YOUR INNER SPACE", "VOTRE ESPACE INTÉRIEUR")}
        title={tr("Pause. Reflect. Grow.", "Pause. Réflexion. Croissance.")}
        description={tr(
          "A personal journal for your learning and faith journey.",
          "Un journal personnel pour votre parcours d’apprentissage et de foi.",
        )}
      />
      <div className="privacy-banner">
        <ShieldCheck size={22} />
        <p>
          {tr(
            "Entries are owner-only through application APIs, encrypted in the database, and excluded from AI and offline caching. Infrastructure operators hold the encryption key. Use fictional information in this development edition.",
            "Les entrées sont réservées à leur auteur via l’API, chiffrées en base et exclues de l’IA et du cache hors ligne. Les opérateurs détiennent la clé. Utilisez des informations fictives dans cette édition de développement.",
          )}
        </p>
      </div>
      <div className="journal-layout">
        <form
          className="journal-form"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <h2>{tr("A new reflection", "Une nouvelle réflexion")}</h2>
          <label>
            {tr("Title", "Titre")}
            <input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr(
                "What’s on your mind?",
                "Qu’avez-vous à l’esprit ?",
              )}
            />
          </label>
          <label>
            {tr("Your reflection", "Votre réflexion")}
            <textarea
              required
              maxLength={20000}
              rows={9}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={tr(
                "Today, I’m learning…",
                "Aujourd’hui, j’apprends…",
              )}
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <Button disabled={create.isPending} type="submit">
            <LockKeyhole size={15} />
            {create.isPending
              ? tr("Saving…", "Enregistrement…")
              : tr("Save private entry", "Enregistrer une entrée privée")}
          </Button>
        </form>
        <section className="journal-entries">
          <h2>{tr("Your reflections", "Vos réflexions")}</h2>
          <State
            loading={entries.isLoading}
            error={entries.error}
            tr={tr}
            onRetry={() => entries.refetch()}
          />
          {!entries.isLoading && !list.length && (
            <div className="empty-state">
              <Feather size={28} />
              <p>
                {tr(
                  "Your first reflection can start with a single sentence.",
                  "Votre première réflexion peut commencer par une seule phrase.",
                )}
              </p>
            </div>
          )}
          {list.map((e) => (
            <article key={e.id}>
              <div>
                <time>
                  {new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                  }).format(new Date(e.created_at))}
                </time>
                <button
                  onClick={() => setDeleting(e.id)}
                  aria-label={
                    tr("Delete entry", "Supprimer l’entrée") + ": " + e.title
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <h3>{e.title}</h3>
              <p>{e.body}</p>
            </article>
          ))}
        </section>
      </div>
      <Dialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={tr("Delete this reflection?", "Supprimer cette réflexion ?")}
        description={tr(
          "This entry will be permanently removed. This action cannot be undone.",
          "Cette entrée sera définitivement supprimée. Cette action est irréversible.",
        )}
      >
        <div className="dialog-actions">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            {tr("Keep entry", "Conserver l’entrée")}
          </Button>
          <Button
            disabled={remove.isPending}
            onClick={() => deleting && remove.mutate(deleting)}
          >
            {tr("Delete entry", "Supprimer l’entrée")}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
function CertificatePage({
  userId,
  id,
  locale,
  tr,
}: {
  userId?: string;
  id: string;
  locale: Locale;
  tr: Tr;
}) {
  const [confirm, setConfirm] = useState(false);
  const qc = useQueryClient();
  const cert = useQuery({
    queryKey: ["certificate", id, userId],
    queryFn: () =>
      api<{
        course_title: string;
        course_title_fr?: string;
        issued_at: string;
        verification_id: string;
        valid: boolean;
        can_revoke?: boolean;
      }>("/certificates/" + id + "/"),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const revoke = useMutation({
    mutationFn: (reason: string) =>
      api<void>("/certificates/" + id + "/", {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: async () => {
      setConfirm(false);
      await Promise.all(
        ["course", "learning", "certificate"].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  if (!cert.data || cert.isError)
    return (
      <State
        loading={cert.isLoading}
        error={cert.error}
        tr={tr}
        onRetry={() => cert.refetch()}
      />
    );
  if (!cert.data.valid)
    return (
      <PageTitle
        eyebrow={tr("VERIFICATION", "VÉRIFICATION")}
        title={tr("Certificate revoked", "Certificat révoqué")}
        description={tr(
          "This certificate is no longer valid. Contact the issuing institution for assistance.",
          "Ce certificat n’est plus valide. Contactez l’établissement émetteur pour obtenir de l’aide.",
        )}
      />
    );
  return (
    <>
      <PageTitle
        eyebrow={tr("PUBLIC VERIFICATION", "VÉRIFICATION PUBLIQUE")}
        title={tr("A milestone, made meaningful.", "Une étape qui a du sens.")}
        description={tr(
          "This record confirms completion of a demonstration learning course.",
          "Ce document confirme la réussite d’un cours de démonstration.",
        )}
      />
      <section className="certificate">
        <img src={publicPath("/logo.svg")} alt="" width={60} height={65} />
        <span className="certificate-brand">EDEN NEXUS</span>
        <span className="eyebrow">
          {tr("CERTIFICATE OF COMPLETION", "CERTIFICAT DE RÉUSSITE")}
        </span>
        <h2>
          {locale === "fr"
            ? cert.data.course_title_fr || cert.data.course_title
            : cert.data.course_title}
        </h2>
        <p>
          {tr(
            "All required lessons have been completed.",
            "Toutes les leçons requises ont été terminées.",
          )}
        </p>
        <div className="certificate-seal">
          <Award size={36} />
        </div>
        <p>
          {tr("Issued", "Délivré le")}{" "}
          {new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
            new Date(cert.data.issued_at),
          )}
        </p>
        <QRCodeSVG
          marginSize={3}
          size={124}
          value={window.location.origin + publicPath("/certificates/" + id)}
          title={tr("Scan to verify", "Scanner pour vérifier")}
          className="verify-qr"
        />
        <div className="verification-id">
          <ShieldCheck size={16} />
          {tr("Verified record", "Document vérifié")}
          <code>{cert.data.verification_id || id}</code>
        </div>
        <small>
          {tr(
            "Learning completion only. This is not an accredited academic qualification.",
            "Attestation de suivi uniquement. Il ne s’agit pas d’un diplôme académique accrédité.",
          )}
        </small>
      </section>
      <div className="certificate-actions">
        {cert.data.can_revoke && (
          <Button
            variant="outline"
            onClick={() => {
              revoke.reset();
              setConfirm(true);
            }}
          >
            {tr("Revoke certificate", "Révoquer le certificat")}
          </Button>
        )}
        <Button variant="outline" onClick={() => window.print()}>
          <Download size={16} />
          {tr("Print certificate", "Imprimer le certificat")}
        </Button>
        <Button asChild>
          <Link href="/learn">
            {tr("Back to my learning", "Retour à mes formations")}
            <ArrowRight size={16} />
          </Link>
        </Button>
      </div>
      {cert.data.can_revoke && (
        <Dialog
          open={confirm}
          onOpenChange={setConfirm}
          title={tr("Revoke this certificate?", "Révoquer ce certificat ?")}
          description={tr(
            "This is permanent. The certificate will stop validating and will no longer unlock other courses.",
            "Cette décision est définitive. Le certificat ne sera plus valide et ne donnera plus accès aux cours suivants.",
          )}
        >
          <form
            className="auth-form"
            onSubmit={(event) => {
              event.preventDefault();
              revoke.mutate(
                String(new FormData(event.currentTarget).get("reason")),
              );
            }}
          >
            <label>
              {tr("Reason", "Motif")}
              <select name="reason" defaultValue="" required>
                <option value="" disabled>
                  {tr("Choose a reason", "Choisissez un motif")}
                </option>
                <option value="issued_in_error">
                  {tr("Issued in error", "Émission par erreur")}
                </option>
                <option value="integrity">
                  {tr("Academic integrity", "Intégrité académique")}
                </option>
              </select>
            </label>
            {revoke.isError && (
              <p role="alert">
                {tr(
                  "Unable to revoke the certificate.",
                  "Impossible de révoquer le certificat.",
                )}
              </p>
            )}
            <Button type="submit" disabled={revoke.isPending}>
              {tr("Confirm revocation", "Confirmer la révocation")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirm(false)}
            >
              {tr("Cancel", "Annuler")}
            </Button>
          </form>
        </Dialog>
      )}
    </>
  );
}
function AboutPage({ tr, onAuth }: { tr: Tr; onAuth: () => void }) {
  return (
    <>
      <PageTitle
        eyebrow={tr("THE EDEN VISION", "LA VISION EDEN")}
        title={tr(
          "Knowledge with purpose. Growth with roots.",
          "Un savoir qui a du sens. Une croissance enracinée.",
        )}
        description={tr(
          "Educate the Mind. Transform the Soul. Restore the Identity.",
          "Éduquer l’esprit. Transformer l’âme. Restaurer l’identité.",
        )}
      />
      <section className="about-vision">
        <img src={publicPath("/logo.svg")} alt="" width={72} height={78} />
        <blockquote>
          {tr(
            "An interconnected world where education, Christian discipleship, and African heritage help people shape a meaningful future.",
            "Un monde connecté où l’éducation, le discipulat chrétien et le patrimoine africain aident chacun à bâtir un avenir porteur de sens.",
          )}
        </blockquote>
        <p>
          {tr(
            "Founder and Concept Designer",
            "Fondateur et concepteur du projet",
          )}
          : <strong>LOKALA LOMBOTO Jonathan</strong>
        </p>
      </section>
      <SectionHeading
        title={tr(
          "Ten domains. One connected vision.",
          "Dix domaines. Une vision connectée.",
        )}
      />
      <div className="module-grid">
        {[
          [
            "A",
            "Academy",
            tr(
              "Available: courses, enrollment, lesson progress, and completion verification. Instructors can submit courses and practice quizzes for independent review.",
              "Disponibles : cours, inscriptions, progression et vérification. Les enseignants peuvent soumettre des cours et des exercices à un autre relecteur.",
            ),
          ],
          [
            "B",
            "Teachers Hub",
            tr(
              "Teachers can submit licensed texts for review. Readers can rate and report published resources.",
              "Les enseignants peuvent soumettre des textes sous licence. Les lecteurs peuvent évaluer ou signaler les ressources publiées.",
            ),
          ],
          [
            "C",
            "Discipleship",
            tr(
              "Available: introductory courses and owner-only journals. Safeguarded mentorship and reading plans are planned.",
              "Disponibles : cours introductifs et journaux privés. Mentorat encadré et plans de lecture sont prévus.",
            ),
          ],
          [
            "D",
            "African Heritage",
            tr(
              "Available: source-labeled introductory articles. Maps, timelines, archives, and expert review are planned.",
              "Disponibles : articles introductifs avec sources. Cartes, chronologies, archives et validation experte sont prévues.",
            ),
          ],
          [
            "E",
            "Media",
            tr(
              "Short audio lessons include transcripts, adjustable speed and offline copies. Protected video streaming is planned.",
              "Leçons audio, transcriptions, vitesse réglable et copies hors ligne. La vidéo protégée est prévue.",
            ),
          ],
          [
            "F",
            "Connect",
            tr(
              "Institutions can host moderated discussions. Members can report contributions and mute authors.",
              "Les établissements proposent des discussions modérées avec signalement et masquage des auteurs.",
            ),
          ],
          [
            "G",
            "Library",
            tr(
              "Available: a small licensed resource collection. Citation exports and protected books are planned.",
              "Disponible : une petite collection sous licence. Exports de citations et livres protégés sont prévus.",
            ),
          ],
          [
            "H",
            "AI",
            tr(
              "Eight study modes retrieve approved excerpts locally. Generative AI and semantic search are planned.",
              "Huit modes de recherche locale utilisent des extraits approuvés. La génération et la recherche sémantique sont prévues.",
            ),
          ],
          [
            "I",
            "Institutions",
            tr(
              "Campus administrators manage invitations, roles and private learning groups with enrollment totals.",
              "Les administrateurs gèrent les invitations, les rôles et les groupes privés avec le suivi des inscriptions.",
            ),
          ],
          [
            "J",
            "Administration",
            tr(
              "Available: staff content management in Django. Monitoring, billing, and advanced roles are planned.",
              "Disponible : gestion des contenus dans Django. Suivi, facturation et rôles avancés sont prévus.",
            ),
          ],
        ].map(([key, title, text]) => (
          <article key={key}>
            <span>{key}</span>
            <h3>EDEN {title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>
      <div className="about-columns">
        <section>
          <SectionHeading
            title={tr(
              "Open doors. Honest commitments.",
              "Des portes ouvertes. Des engagements clairs.",
            )}
          />
          <p className="about-copy">
            {tr(
              "Our founding edition is free. Essential discipleship and selected education and heritage materials will remain freely accessible. You can simulate plans and donations in the development sandbox. No money changes hands.",
              "Notre édition fondatrice est gratuite. Les ressources essentielles de discipulat et une sélection de supports éducatifs et historiques resteront gratuites. Le mode de démonstration permet de simuler les abonnements et dons sans transaction réelle.",
            )}
          </p>
          <div className="free-plan">
            <span className="eyebrow">
              {tr("FOUNDING MEMBERSHIP", "ADHÉSION FONDATRICE")}
            </span>
            <h3>{tr("Free to begin.", "Commencez gratuitement.")}</h3>
            <p>
              {tr(
                "Courses · Open resources · Private journal",
                "Cours · Ressources ouvertes · Journal privé",
              )}
            </p>
            <Button onClick={onAuth}>
              {isPages
                ? tr("Get the app", "Obtenir l’application")
                : tr("Create your free account", "Créer votre compte gratuit")}
              <ArrowRight size={16} />
            </Button>
          </div>
        </section>
        <section className="faq">
          <SectionHeading
            title={tr("A few thoughtful answers", "Quelques réponses utiles")}
          />
          {[
            [
              tr(
                "Is this the complete platform?",
                "La plateforme est-elle complète ?",
              ),
              tr(
                "This is the first functioning vertical slice. Advanced media, generative AI, real payments and large-scale institutional tools are on the roadmap. This release is not verified for production.",
                "Il s’agit du premier parcours fonctionnel. Médias avancés, IA générative, paiements réels et gestion institutionnelle à grande échelle sont à venir. La version n’est pas validée pour la production.",
              ),
            ],
            [
              tr("Who can join?", "Qui peut s’inscrire ?"),
              tr(
                "The development edition is intended for adults aged 18 and over. Age assurance, minor accounts, and direct messaging have not been implemented.",
                "La version de développement est réservée aux adultes de 18 ans et plus. La vérification d’âge, les comptes mineurs et la messagerie ne sont pas implémentés.",
              ),
            ],
            [
              tr(
                "How is my privacy protected?",
                "Comment ma vie privée est-elle protégée ?",
              ),
              tr(
                "Journals are owner-only in application authorization, encrypted, and excluded from admin browsing, AI, and offline caches. Operators hold decryption keys. Use fictional data until production operations, key management, retention, and legal safeguards are verified.",
                "Les journaux sont réservés à leur auteur, chiffrés et exclus de l’administration, de l’IA et du cache. Les opérateurs détiennent les clés. Utilisez des données fictives jusqu’à la validation des opérations, des clés, de la conservation et des protections légales.",
              ),
            ],
            [
              tr(
                "Can I use Eden offline?",
                "Puis-je utiliser Eden hors ligne ?",
              ),
              tr(
                "You can install the app and access the offline help page. Private courses and authenticated API responses are never cached. You can explicitly save public audio lessons with transcripts on this device.",
                "Vous pouvez installer l’application et accéder à l’aide hors ligne. Les cours privés et réponses API authentifiées ne sont jamais mis en cache. Les leçons audio publiques et leurs transcriptions peuvent être enregistrées sur cet appareil.",
              ),
            ],
            [
              tr(
                "Does Eden respect different backgrounds?",
                "Eden respecte-t-il les différents horizons ?",
              ),
              tr(
                "Eden has an explicit Christian identity and welcomes respectful learners from all backgrounds. It does not rank spirituality, claim divine authority for AI, or invent historical evidence.",
                "Eden affirme son identité chrétienne et accueille respectueusement tous les apprenants. Il ne classe pas la spiritualité, n’attribue aucune autorité divine à l’IA et n’invente pas de preuves historiques.",
              ),
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={16} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </div>
      <div className="values-row">
        {[
          "Knowledge",
          "Faith",
          "Heritage",
          "Excellence",
          "Community",
          "Impact",
        ].map((v, i) => (
          <span key={v}>
            <Leaf size={14} />
            {tr(
              v,
              [
                "Savoir",
                "Foi",
                "Patrimoine",
                "Excellence",
                "Communauté",
                "Impact",
              ][i],
            )}
          </span>
        ))}
      </div>
    </>
  );
}
