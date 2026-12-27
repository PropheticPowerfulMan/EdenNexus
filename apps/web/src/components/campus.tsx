"use client";
import { ProfilePhoto } from "./profile-photo";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type User } from "@/lib/api";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import styles from "./campus.module.css";

type Campus = { id: string; name: string; role: string };
type Board = Campus & {
  posts: {
    id: string;
    question: string;
    body: string;
    state: string;
    mine: boolean;
    reports: string[];
  }[];
  members?: { id: number; name: string; role: string }[];
  metrics?: {
    members: number;
    courses: number;
    enrollments: number;
    completions: number;
  };
};
type Tr = (en: string, fr: string) => string;

export function CampusPage({
  tr,
  user,
  onAuth,
}: {
  tr: Tr;
  user?: User;
  onAuth: () => void;
}) {
  const [active, choose] = useState(""),
    [code, setCode] = useState(""),
    [issued, setIssued] = useState("");
  const [report, setReport] = useState(""),
    [reason, setReason] = useState(""),
    [body, setBody] = useState(""),
    [question, setQuestion] = useState("");
  const [confirm, setConfirm] = useState<{
    url: string;
    data: Record<string, string>;
    label: string;
  } | null>(null);
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["campus", user?.id],
    enabled: !!user,
    queryFn: () => api<{ results: Campus[] }>("/campus/"),
  });
  const current = active || list.data?.results[0]?.id || "";
  const base = "/campus/" + current + "/";
  const board = useQuery({
    queryKey: ["campus", user?.id, current],
    enabled: !!user && !!current,
    queryFn: () => api<Board>(base),
  });
  const update = useMutation({
    mutationFn: ({
      url,
      data,
    }: {
      url: string;
      data: Record<string, string>;
    }) =>
      api<{ code?: string; id?: string }>(url, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: async (result, { url }) => {
      if (result.code) setIssued(result.code);
      if (url === "/campus/join/" && result.id) {
        choose(result.id);
        setCode("");
        setIssued("");
      }
      if (url === base) {
        setQuestion("");
        setBody("");
      }
      setConfirm(null);
      setReport("");
      setReason("");
      await client.invalidateQueries({ queryKey: ["campus"] });
    },
  });
  const action = (post: string, action: string) =>
    update.mutate({
      url: base + "posts/" + post + "/",
      data: { action, reason },
    });
  const data = board.data;
  const err = update.isError ? (
    <p role="alert" className="form-error">
      {tr(
        "Unable to apply this change. Check the invitation or your access.",
        "Modification impossible. Vérifiez l’invitation ou vos droits.",
      )}
    </p>
  ) : null;
  const labels: Record<string, string> = {
    admin: tr("Administrator", "Administrateur"),
    teacher: tr("Teacher", "Enseignant"),
    student: tr("Student", "Étudiant"),
    suspend: tr("Suspend access", "Suspendre l’accès"),
  };
  return (
    <div className={styles.space}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("UFALME Group · INSTITUTIONS", "UFALME Group · INSTITUTIONS")}
        </span>
        <h1>{tr("Your campus", "Votre établissement")}</h1>
        <p>
          {tr(
            "Join a private learning group with an invitation from your institution. Only members can read approved discussions.",
            "Rejoignez un groupe privé avec une invitation de votre établissement. Seuls les membres peuvent lire les discussions approuvées.",
          )}
        </p>
      </div>
      {!user ? (
        <Button onClick={onAuth}>{tr("Sign in", "Se connecter")}</Button>
      ) : (
        <>
          <section>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                update.mutate({ url: "/campus/join/", data: { code } });
              }}
            >
              <label>
                {tr("Invitation code", "Code d’invitation")}
                <input
                  required
                  maxLength={100}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                />
              </label>
              <Button type="submit" disabled={update.isPending}>
                {tr("Join campus", "Rejoindre")}
              </Button>
            </form>
          </section>
          {err}
          {list.isLoading || board.isLoading ? (
            <p role="status">{tr("Opening campus…", "Ouverture…")}</p>
          ) : null}
          {list.isError || board.isError ? (
            <p role="alert">
              {tr(
                "This campus could not be opened.",
                "Établissement inaccessible.",
              )}
            </p>
          ) : null}
          {list.data?.results.length === 0 && (
            <p>
              {tr(
                "You haven’t joined an institution yet. An administrator can issue a one-time invitation valid for 24 hours.",
                "Vous n’avez pas encore rejoint d’établissement. Un administrateur peut créer une invitation à usage unique valable 24 heures.",
              )}
            </p>
          )}
          <div className={styles.row}>
            {list.data?.results.map((c) => (
              <Button
                key={c.id}
                disabled={update.isPending}
                variant={current === c.id ? "default" : "outline"}
                onClick={() => {
                  choose(c.id);
                  setIssued("");
                  setBody("");
                  setQuestion("");
                  update.reset();
                }}
              >
                {c.name}
              </Button>
            ))}
          </div>
          {data && (
            <>
              <h2>
                {data.name} · {labels[data.role]}
              </h2>
              <ProfilePhoto key={current} name={data.name} tr={tr} path={base + "photo/"} editable={data.role === "admin"} />
              {data.metrics && (
                <section>
                  <h3>
                    {tr("Institution overview", "Aperçu de l’établissement")}
                  </h3>
                  <div className={styles.stats}>
                    {[
                      tr("Members", "Membres"),
                      tr("Courses", "Cours"),
                      tr("Enrollments", "Inscriptions"),
                      tr("Completions", "Réussites"),
                    ].map((l, i) => (
                      <p key={l}>
                        <strong>
                          {
                            [
                              data.metrics!.members,
                              data.metrics!.courses,
                              data.metrics!.enrollments,
                              data.metrics!.completions,
                            ][i]
                          }
                        </strong>
                        {l}
                      </p>
                    ))}
                  </div>
                  <Button
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({ url: base + "invitations/", data: {} })
                    }
                  >
                    {tr(
                      "Create student invitation",
                      "Créer une invitation étudiant",
                    )}
                  </Button>
                  {issued && (
                    <label>
                      {tr(
                        "Share privately. Expires in 24 hours.",
                        "À partager en privé. Expire dans 24 heures.",
                      )}
                      <input
                        readOnly
                        value={issued}
                        onFocus={(e) => e.target.select()}
                      />
                    </label>
                  )}
                  <details>
                    <summary>
                      {tr("Manage members", "Gérer les membres")}
                    </summary>
                    {data.members?.map((m) => (
                      <div className={styles.row} key={m.id}>
                        <span>
                          {m.name} · {labels[m.role]}
                        </span>
                        {m.role !== "admin" &&
                          [
                            m.role === "teacher" ? "student" : "teacher",
                            "suspend",
                          ].map((role) => (
                            <Button
                              key={role}
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setConfirm({
                                  url: base + "members/" + m.id + "/",
                                  data: { role },
                                  label: m.name + " · " + labels[role],
                                })
                              }
                            >
                              {labels[role]}
                            </Button>
                          ))}
                      </div>
                    ))}
                  </details>
                </section>
              )}
              <section>
                <h3>{tr("Start a discussion", "Lancer une discussion")}</h3>
                <p>
                  {tr(
                    "An institution administrator reviews each contribution. Leave out names, contact details and personal records.",
                    "Chaque contribution est relue par un administrateur. Excluez les noms, coordonnées et données personnelles.",
                  )}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    update.mutate({ url: base, data: { question, body } });
                  }}
                >
                  <label>
                    {tr("Topic", "Sujet")}
                    <input
                      required
                      value={question}
                      maxLength={240}
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                  </label>
                  <label>
                    {tr("Contribution", "Contribution")}
                    <textarea
                      required
                      value={body}
                      rows={4}
                      maxLength={3000}
                      onChange={(e) => setBody(e.target.value)}
                    />
                  </label>
                  <Button disabled={update.isPending}>
                    {tr("Submit for review", "Soumettre pour révision")}
                  </Button>
                </form>
              </section>
              <h2>{tr("Discussion board", "Discussions")}</h2>
              {!data.posts.length && (
                <p>
                  {tr(
                    "No contributions yet.",
                    "Aucune contribution pour le moment.",
                  )}
                </p>
              )}
              {data.posts.map((p) => (
                <section key={p.id}>
                  <span className="eyebrow">
                    {p.state === "review"
                      ? tr("IN REVIEW", "EN RÉVISION")
                      : tr("PUBLISHED", "PUBLIÉ")}
                  </span>
                  <h3>{p.question}</h3>
                  <p>{p.body}</p>
                  {p.reports.map((r, i) => (
                    <p key={i}>
                      {tr("Report", "Signalement")} · {r}
                    </p>
                  ))}
                  <div className={styles.row}>
                    {data.role === "admin" &&
                      !p.mine &&
                      p.state === "review" && (
                        <Button
                          disabled={update.isPending}
                          onClick={() => action(p.id, "publish")}
                        >
                          {tr("Publish", "Publier")}
                        </Button>
                      )}
                    {(p.mine || data.role === "admin") && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          setConfirm({
                            url: base + "posts/" + p.id + "/",
                            data: { action: p.mine ? "withdraw" : "hide" },
                            label: tr(
                              "Remove contribution",
                              "Retirer la contribution",
                            ),
                          })
                        }
                      >
                        {tr("Remove", "Retirer")}
                      </Button>
                    )}
                    {!p.mine && p.state === "visible" && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => setReport(p.id)}
                        >
                          {tr("Report", "Signaler")}
                        </Button>
                        {data.role !== "admin" && (
                          <Button
                            variant="outline"
                            onClick={() =>
                              setConfirm({
                                url: base + "posts/" + p.id + "/",
                                data: { action: "mute" },
                                label: tr(
                                  "Hide all posts by this contributor",
                                  "Masquer tous les textes de cette personne",
                                ),
                              })
                            }
                          >
                            {tr("Mute contributor", "Masquer l’auteur")}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </section>
              ))}
            </>
          )}
          <Dialog
            open={!!confirm}
            onOpenChange={() => setConfirm(null)}
            title={tr("Confirm change", "Confirmer la modification")}
            description={confirm?.label || ""}
          >
            {err}
            <div className="dialog-actions">
              <Button variant="outline" onClick={() => setConfirm(null)}>
                {tr("Cancel", "Annuler")}
              </Button>
              <Button
                onClick={() => confirm && update.mutate(confirm)}
                disabled={update.isPending}
              >
                {tr("Confirm", "Confirmer")}
              </Button>
            </div>
          </Dialog>
          <Dialog
            open={!!report}
            onOpenChange={() => {
              setReport("");
              setReason("");
            }}
            title={tr("Report a contribution", "Signaler une contribution")}
            description={tr(
              "Your reason will be visible to campus administrators.",
              "Votre motif sera visible par les administrateurs.",
            )}
          >
            {err}
            <form
              className="auth-form"
              onSubmit={(e) => {
                e.preventDefault();
                action(report, "report");
              }}
            >
              <label>
                {tr("Reason", "Motif")}
                <input
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <Button disabled={update.isPending}>
                {tr("Send report", "Envoyer le signalement")}
              </Button>
            </form>
          </Dialog>
        </>
      )}
    </div>
  );
}
