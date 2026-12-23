"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Maximize, Minimize } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Locale } from "@/lib/api";
import styles from "./manual.module.css";

// A bookmark can finish loading while the release prompt already owns focus.
// Suspend the reader without changing its URL until the prompt is resolved.
function useUpdateRequired() {
  const [required, setRequired] = useState(() =>
    Boolean(document.querySelector("[data-update-required]")),
  );
  useEffect(() => {
    const onResult = (event: Event) => {
      const status = (event as CustomEvent<string>).detail;
      if (status === "current" || status === "required")
        setRequired(status === "required");
    };
    window.addEventListener("eden:release-result", onResult);
    return () => window.removeEventListener("eden:release-result", onResult);
  }, []);
  return required;
}

type WindowProps = {
  locale: Locale;
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onStep: (step: number) => void;
  children: ReactNode;
};

export function ManualWindow({
  locale,
  opener,
  onClose,
  onStep,
  children,
}: WindowProps) {
  const reader = useRef<HTMLElement>(null);
  const required = useUpdateRequired();
  const label = locale === "fr" ? "Lecteur en ligne" : "Online reader";

  if (required) return null;
  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay}>
          <Dialog.Content
            className={styles.window}
            aria-modal="true"
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              reader.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (document.querySelector("[data-update-required]")) return;
              const origin = opener.current?.isConnected
                ? opener.current
                : document.querySelector<HTMLButtonElement>(
                    "[data-read-guide]",
                  );
              origin?.focus({ preventScroll: Boolean(opener.current) });
            }}
            onEscapeKeyDown={(event) => {
              if (document.fullscreenElement) {
                event.preventDefault();
                void document.exitFullscreen().catch(() => {});
              }
            }}
          >
            <Dialog.Title className="sr-only">{label}</Dialog.Title>
            <section
              ref={reader}
              tabIndex={-1}
              className={styles.reader}
              aria-label={label}
              onKeyDown={(event) => {
                if (
                  event.target instanceof HTMLSelectElement ||
                  event.ctrlKey ||
                  event.altKey ||
                  event.metaKey
                )
                  return;
                if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                  event.preventDefault();
                  onStep(event.key === "ArrowRight" ? 1 : -1);
                }
              }}
            >
              {children}
            </section>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function FullscreenButton({ locale }: { locale: Locale }) {
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const owned = useRef(false);
  const fr = locale === "fr";

  useEffect(() => {
    function sync() {
      const full = document.fullscreenElement === document.documentElement;
      if (!full) owned.current = false;
      setActive(full);
    }
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (
        owned.current &&
        document.fullscreenElement === document.documentElement
      )
        void document.exitFullscreen().catch(() => {});
    };
  }, []);

  if (!document.fullscreenEnabled) return null;
  const label = active
    ? fr
      ? "Quitter le plein écran"
      : "Exit fullscreen"
    : fr
      ? "Plein écran"
      : "Enter fullscreen";
  return (
    <>
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={async () => {
          setFailed(false);
          try {
            if (active) await document.exitFullscreen();
            else {
              // Include the complete document so a required update stays visible.
              owned.current = true;
              await document.documentElement.requestFullscreen();
            }
          } catch {
            owned.current = false;
            setFailed(true);
          }
        }}
      >
        {active ? <Minimize size={18} /> : <Maximize size={18} />}
      </button>
      {failed && (
        <span role="status" className={styles.notice}>
          {fr
            ? "Plein écran indisponible dans ce navigateur."
            : "Fullscreen is unavailable in this browser."}
        </span>
      )}
    </>
  );
}
