"use client";

import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { api } from "@/lib/api";

type Tr = (en: string, fr: string) => string;

export function Avatar({ name, path = "/auth/photo/" }: { name: string; path?: string }) {
  const { data: photo } = useQuery({
    queryKey: ["photo", path],
    // Keep only the personal avatar in memory across route remounts. The
    // session cleanup removes all photo queries on logout or revocation.
    gcTime: path === "/auth/photo/" ? 60_000 : 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/v1" + path, {
        signal, credentials: "same-origin", cache: "no-store",
      });
      if (response.status !== 200 || response.headers.get("content-type") !== "image/webp") return null;
      const image = await response.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(image);
      });
    },
  });
  return <span className="uf-avatar" aria-hidden="true">
    {photo ? <img src={photo} alt="" /> : name.slice(0, 1).toUpperCase() || "U"}
  </span>;
}

export function ProfilePhoto({ name, tr, path = "/auth/photo/", editable = true }: {
  name: string; tr: Tr; path?: string; editable?: boolean;
}) {
  const client = useQueryClient();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const remove = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "remove";
    const data = new FormData(form);
    if (remove) {
      if (!window.confirm(tr("Remove this photo?", "Supprimer cette photo ?"))) return;
      data.delete("photo");
      data.set("remove","1");
    }
    setBusy(true);
    setNotice("");
    try {
      await api(path, { method:"POST", body:data });
      await client.invalidateQueries({ queryKey: ["photo", path] });
      form.reset();
      setNotice(remove ? tr("Photo removed.","Photo supprimée.") : tr("Photo saved.","Photo enregistrée."));
    } catch {
      setNotice(tr("Could not update the photo. Check the image and your permissions.", "Impossible de modifier la photo. Vérifiez le fichier et vos droits."));
    } finally {
      setBusy(false);
    }
  }
  return <div className="profile-photo" id="photo">
    <Avatar path={path} name={name}/>
    {editable && <form onSubmit={save}>
      <label htmlFor={id}><Camera size={18} aria-hidden />{path === "/auth/photo/" ? tr("My profile photo","Ma photo de profil") : tr("Institution photo","Photo de l’établissement")}</label>
      <small>{tr("JPEG, PNG or WebP · 4 MiB, 12 megapixels max.","JPEG, PNG ou WebP · 4 Mio, 12 mégapixels maximum.")}</small>
      <input type="file" required accept="image/jpeg,image/png,image/webp" name="photo" id={id}/>
      <div><button disabled={busy} type="submit">{tr("Save photo","Enregistrer la photo")}</button>
      <button disabled={busy} type="submit" name="remove" formNoValidate>{tr("Remove","Supprimer")}</button></div>
      <span role="status">{notice}</span>
    </form>}
  </div>;
}
