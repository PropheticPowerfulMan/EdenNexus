"use client";
import { useLowData } from "./display-controls";
import { publicPath } from "@/lib/base-path";
import { useEffect, useRef, useState } from "react";
import { BookmarkCheck, Headphones, Download, Trash2 } from "lucide-react";
import episodes from "@/lib/episodes.json";
import type { Locale } from "@/lib/api";
import { Button } from "./ui/button";
import styles from "./campus.module.css";

type Saved = { src: string; title: string; audio: Blob; transcript: string };
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("eden-public-audio", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("downloads", { keyPath: "src" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
async function copy(src: string, write?: Saved | null) {
  const db = await database();
  try {
    const txn = db.transaction(
        "downloads",
        write === undefined ? "readonly" : "readwrite",
      ),
      store = txn.objectStore("downloads");
    const job =
      write === undefined
        ? store.get(src)
        : write === null
          ? store.delete(src)
          : store.put(write);
    return await new Promise<Saved | undefined>((resolve, reject) => {
      txn.oncomplete = () =>
        resolve(write === undefined ? job.result : write || undefined);
      txn.onabort = () => reject(txn.error);
    });
  } finally {
    db.close();
  }
}
export function Player({
  locale,
  tr,
  media = false,
}: {
  media?: boolean;
  locale: Locale;
  tr: (en: string, fr: string) => string;
}) {
  const lowData = useLowData();
  const [index, select] = useState(0),
    [speed, setSpeed] = useState(1);
  const [saved, setSaved] = useState<string[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [positions] = useState(() => new Map<string, number>());
  const audio = useRef<HTMLAudioElement>(null);
  const current = episodes[index],
    src = publicPath("/listen/") + current.slug + "-" + locale + ".wav",
    title = current[locale][0];
  useEffect(() => {
    let active = true;
    Promise.all(
      episodes.map((e) =>
        copy(publicPath("/listen/") + e.slug + "-" + locale + ".wav"),
      ),
    )
      .then((rows) => {
        if (active) setSaved(rows.flatMap((row) => (row ? [row.src] : [])));
      })
      .catch(() => {
        if (active)
          setMessage(
            tr(
              "Offline storage unavailable.",
              "Stockage hors ligne indisponible.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [locale]);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      if (saved.includes(src)) {
        await copy(src, null);
        setSaved((items) => items.filter((s) => s !== src));
      } else {
        const response = await fetch(src, {
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
        });
        if (
          !response.ok ||
          !response.headers.get("Content-Type")?.startsWith("audio/")
        )
          throw Error("audio");
        const blob = await response.blob();
        if (blob.size > 3000000 || blob.size < 44) throw Error("size");
        await copy(src, {
          src,
          title,
          audio: blob,
          transcript: current[locale].slice(1).join("\n\n"),
        });
        setSaved((items) => [...items, src]);
      }
    } catch {
      setMessage(
        tr(
          "Could not update this device. Check storage and connection.",
          "Vérifiez le stockage de cet appareil et la connexion.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.space}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("UFALME Group · AUDIO LESSONS", "UFALME Group · LEÇONS AUDIO")}
        </span>
        <h1>{media ? tr("Media", "Médias") : tr("Listen and reflect", "Écouter et réfléchir")}</h1>
        <p>
          {tr(
            "Three original mini-lessons with synthetic narration. Switch languages for the French edition.",
            "Trois leçons originales en voix de synthèse. Changez de langue pour écouter la version anglaise.",
          )}
        </p>
      </div>
      <section>
        <div className={styles.row}>
          {episodes.map((item, i) => (
            <Button
              key={item.slug}
              variant={i === index ? "default" : "outline"}
              onClick={() => {
                select(i);
                setMessage("");
              }}
              aria-pressed={i === index}
            >
              <Headphones size={15} />
              {item[locale][0]}
            </Button>
          ))}
        </div>
        <div className="audio-cover">
          <img
            src={
              [
                publicPath("/art-research.svg"),
                publicPath("/art-heritage.svg"),
                publicPath("/art-faith.svg"),
              ][index]
            }
            alt=""
          />
          <div>
            <span>UFALME Group · 0{index + 1}</span>
            <h2>{title}</h2>
          </div>
        </div>
        <audio
          ref={audio}
          key={src}
          aria-label={title}
          controls
          src={src}
          preload={lowData ? "none" : "metadata"}
          style={{ width: "100%", marginTop: 18 }}
          onLoadedMetadata={(event) => {
            const el = event.currentTarget;
            el.playbackRate = speed;
            el.currentTime = positions.get(src) || 0;
          }}
          onTimeUpdate={(event) => {
            const el = event.currentTarget;
            positions.set(src, el.ended ? 0 : el.currentTime);
          }}
          onError={() =>
            setMessage(
              tr(
                "Recording unavailable. Try again when connected.",
                "Enregistrement indisponible. Réessayez en ligne.",
              ),
            )
          }
        />
        <div className={styles.row}>
          <label>
            {tr("Speed", "Vitesse")}{" "}
            <select
              value={speed}
              onChange={(event) => {
                setSpeed(Number(event.target.value));
                if (audio.current)
                  audio.current.playbackRate = Number(event.target.value);
              }}
            >
              {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </select>
          </label>
          <Button disabled={busy} variant="outline" onClick={save}>
            {saved.includes(src) ? (
              <>
                <Trash2 size={16} />
                {tr("Remove offline copy", "Supprimer la copie")}
              </>
            ) : (
              <>
                <Download size={16} />
                {tr("Save for offline listening", "Enregistrer hors ligne")}
              </>
            )}
          </Button>
        </div>
        <p role="status">{message}</p>
        <p>
          {tr(
            "These public recordings can be saved on this device. Anyone using this browser can listen to saved copies.",
            "Ces enregistrements publics peuvent être sauvegardés sur cet appareil. Les copies sont accessibles à toute personne utilisant ce navigateur.",
          )}
        </p>
        {!!saved.length && (
          <a className="text-link" href={publicPath("/offline.html")}>
            <BookmarkCheck size={16} />
            {tr("Open saved audio", "Ouvrir les fichiers enregistrés")}
          </a>
        )}
      </section>
      <section>
        <h3>{tr("Transcript", "Transcription")}</h3>
        {current[locale].slice(1).map((p) => (
          <p key={p} style={{ marginTop: 16 }}>
            {p}
          </p>
        ))}
      </section>
    </div>
  );
}
