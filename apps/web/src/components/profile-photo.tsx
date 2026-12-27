"use client";

import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { api } from "@/lib/api";

type Tr = (en: string, fr: string) => string;

export function Avatar({ name, path = "/auth/photo/" }: { name: string; path?: string }) {
  const { data: version } = useQuery<number>({ queryKey: ["photo", path], enabled: false, initialData: 0 });
  return <span className="uf-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase() || "U"}
    <img key={version} src={"/api/v1" + path + "?v=" + version} alt="" onError={e => {e.currentTarget.hidden = true;}} />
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
      client.setQueryData(["photo",path],Date.now());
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
