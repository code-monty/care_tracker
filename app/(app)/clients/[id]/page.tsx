"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, BriefcaseBusiness, CalendarDays, ClipboardList, Plus, UserRound, Users } from "lucide-react";
import { ageFromBirthdate } from "@/lib/validation/client";
import { useClientStore, type ClientStatus } from "../client-store";
import { clientTasksForClient, getClientAttorneyHistory } from "@/lib/actions/records";
import { TASKS_AND_DEADLINES_ENABLED } from "@/lib/config/features";
import type { DeadlineRecord } from "@/lib/rules/deadlines";
import styles from "./client-detail.module.css";
import actionStyles from "./record-actions.module.css";
import EditClientDialog from "./edit-client-dialog";
import AddClientAppointmentDialog from "./add-appointment-dialog";
import ClientProcedures from "@/components/client-procedures";
import ClientSessions from "@/components/client-sessions";
import RecordNotes from "@/components/record-notes";
import { useConfirm } from "@/components/confirm-provider";
import { useToast } from "@/components/toast-provider";

function displayDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "long", day: "numeric" }).format(new Date(`${value}T12:00:00Z`));
}

function Detail({ label, value }: { label: string; value: string | number | null }) {
  return <div className={styles.detail}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>;
}

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { clients, attorneys, setStatus, editClient, archiveClient, role } = useClientStore();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [addingAppointment, setAddingAppointment] = useState(false);
  const [actionError, setActionError] = useState("");
  const [archiving, setArchiving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const client = clients.find((record) => record.id === id);
  const [tasks, setTasks] = useState<DeadlineRecord[]>([]);
  const [tasksLoading, setTasksLoading] = useState(TASKS_AND_DEADLINES_ENABLED);
  const [tasksError, setTasksError] = useState(false);
  const [attorneyHistory, setAttorneyHistory] = useState<Awaited<ReturnType<typeof getClientAttorneyHistory>>>([]);
  const [attorneyHistoryError, setAttorneyHistoryError] = useState(false);

  useEffect(() => {
    if (!TASKS_AND_DEADLINES_ENABLED) return;
    let current = true;
    clientTasksForClient(id).then((records) => { if (current) { setTasks(records); setTasksError(false); } }).catch(() => { if (current) setTasksError(true); }).finally(() => { if (current) setTasksLoading(false); });
    return () => { current = false; };
  }, [id]);

  useEffect(() => {
    let current = true;
    getClientAttorneyHistory(id).then((records) => { if (current) { setAttorneyHistory(records); setAttorneyHistoryError(false); } }).catch(() => { if (current) setAttorneyHistoryError(true); });
    return () => { current = false; };
  }, [id]);

  if (!client) return <main className={styles.page}><Link className={styles.backLink} href="/clients"><ArrowLeft size={17} aria-hidden="true" />Back to Clients</Link><section className={styles.unavailable}><Users size={30} aria-hidden="true" /><h1>Client record unavailable</h1><p>This client could not be found.</p><Link href="/clients">View Clients</Link></section></main>;

  return <main className={styles.page}>
    <Link className={styles.backLink} href="/clients"><ArrowLeft size={17} aria-hidden="true" />Back to Clients</Link>
    <div className={styles.heading}><div><h1>Client Information</h1><div className={actionStyles.toolbar}>{role !== "staff" && <button className={actionStyles.recordButton} type="button" onClick={() => setEditing(true)}>Edit client</button>}{role === "admin" && <button className={actionStyles.dangerButton} type="button" disabled={archiving} onClick={async () => { const confirmed = await confirm({ title: "Archive client", description: "The record will be hidden from active lists and can be restored later by an Admin.", subject: client.petitionerName, confirmLabel: "Archive client", tone: "danger" }); if (!confirmed) return; setArchiving(true); setActionError(""); try { await archiveClient(id); showToast("Client archived."); router.push("/clients"); } catch (error) { setActionError(error instanceof Error ? error.message : "Unable to archive client."); } finally { setArchiving(false); } }}>Archive client</button>}</div></div>{role === "secretary" && <button className={styles.addAppointment} type="button" onClick={() => setAddingAppointment(true)}><Plus size={18} aria-hidden="true" /> Add Appointment</button>}</div>
    {actionError && <p role="alert" className={actionStyles.error}>{actionError}</p>}
    {editing && <EditClientDialog client={client} attorneys={attorneys} onSave={async (input, choice) => { await editClient(id, input, choice); showToast("Client updated successfully."); }} onClose={() => setEditing(false)} />}
    {addingAppointment && role === "secretary" && <AddClientAppointmentDialog clientId={client.id} clientName={client.petitionerName} onClose={() => setAddingAppointment(false)} onSaved={() => showToast("Appointment added successfully.")} />}
    <div className={styles.columns}>
      <div className={styles.mainColumn}>
        <section className={styles.card} aria-labelledby="petitioner-details-heading"><div className={styles.cardHeader}><span className={styles.icon}><UserRound size={21} aria-hidden="true" /></span><div><h2 id="petitioner-details-heading">Petitioner Details</h2><p>Primary contact information</p></div><span className={client.status === "Active" ? styles.activeBadge : styles.inactiveBadge}>{client.status}</span></div><dl className={styles.detailGrid}><Detail label="Name" value={client.petitionerName} /><Detail label="Age" value={ageFromBirthdate(client.petitionerBirthdate)} /><Detail label="Birthdate" value={displayDate(client.petitionerBirthdate)} /><Detail label="Sex" value={client.petitionerSex ?? "Not recorded"} /><Detail label="Birthplace" value={client.petitionerBirthplace ?? "Not recorded"} /><Detail label="Full residential address" value={client.petitionerAddress} /><Detail label="Contact number" value={client.petitionerContact} /><Detail label="Email address" value={client.petitionerEmail} /><Detail label="Facebook account" value={client.petitionerFacebook ?? "Not provided"} /></dl></section>
        <section className={styles.card} aria-labelledby="respondent-details-heading"><div className={styles.cardHeader}><span className={styles.icon}><Users size={21} aria-hidden="true" /></span><div><h2 id="respondent-details-heading">Respondent Details</h2><p>Associated party information</p></div></div><dl className={styles.detailGrid}><Detail label="Name" value={client.respondentName} /><Detail label="Age" value={ageFromBirthdate(client.respondentBirthdate)} /><Detail label="Birthdate" value={displayDate(client.respondentBirthdate)} /><Detail label="Sex" value={client.respondentSex ?? "Not recorded"} /><Detail label="Birthplace" value={client.respondentBirthplace ?? "Not recorded"} /><Detail label="Full residential address" value={client.respondentAddress} /><Detail label="Contact number" value={client.respondentContact} /><Detail label="Email address" value={client.respondentEmail} /><Detail label="Facebook account" value={client.respondentFacebook ?? "Not provided"} /></dl></section>
      </div>
      <div className={styles.sideColumn}>
        <section className={styles.card} aria-labelledby="representation-heading"><div className={styles.cardHeader}><span className={styles.icon}><BriefcaseBusiness size={20} aria-hidden="true" /></span><div><h2 id="representation-heading">Legal Representation</h2></div></div>{client.attorneyId ? <dl className={styles.sideDetails}><Detail label="Name of attorney" value={client.attorneyName} /><Detail label="Contact number" value={client.attorneyContact} /><Detail label="Email address" value={client.attorneyEmail} /></dl> : <p className={styles.noAttorney}>No current attorney</p>}</section>
        {(attorneyHistory.length > 0 || attorneyHistoryError) && <section className={styles.card} aria-labelledby="former-attorneys-heading"><div className={styles.cardHeader}><span className={styles.icon}><BriefcaseBusiness size={20} aria-hidden="true" /></span><div><h2 id="former-attorneys-heading">Former attorney history</h2></div></div>{attorneyHistoryError ? <p className={styles.noAttorney} role="alert">Attorney history could not be loaded. Reload to try again.</p> : <ul className={styles.formerAttorneys}>{attorneyHistory.map((entry) => <li key={entry.id}><strong>{entry.attorneyName}</strong><span>Link removed when client was restored · {new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric" }).format(new Date(entry.detachedAt))}</span></li>)}</ul>}</section>}
        <section className={styles.card} aria-labelledby="status-heading"><div className={styles.cardHeader}><span className={styles.icon}><CalendarDays size={20} aria-hidden="true" /></span><div><h2 id="status-heading">Status</h2></div></div>{role === "staff" ? <p>{client.status}</p> : <><label className={styles.statusControl} htmlFor="client-status">Client status<select id="client-status" value={client.status} disabled={statusSaving} onChange={async (event) => { const nextStatus = event.target.value as ClientStatus; if (nextStatus === client.status) return; setStatusSaving(true); setActionError(""); try { await setStatus(client.id, nextStatus); showToast("Client status updated successfully."); } catch (error) { setActionError(error instanceof Error ? error.message : "Unable to update client status."); } finally { setStatusSaving(false); } }}><option value="Active">Active</option><option value="Inactive">Inactive</option></select></label><p className={styles.statusHint}>Changes are saved to the client record.</p></>}</section>
        <ClientSessions clientId={id} />
      </div>
    </div>
    <ClientProcedures clientId={id} />
    {TASKS_AND_DEADLINES_ENABLED && (
      <section className={`${styles.card} ${styles.tasksCard}`} aria-labelledby="tasks-heading">
        <div className={styles.cardHeader}><span className={styles.icon}><ClipboardList size={20} aria-hidden="true" /></span><div><h2 id="tasks-heading">Tasks / Assignments</h2></div></div>
        {tasksLoading ? <p className={styles.emptyTasks}>Loading tasks…</p> : tasksError ? <p className={styles.emptyTasks} role="alert">Tasks could not be loaded. Reload to try again.</p> : tasks.length ? <div className={styles.taskTableWrap} tabIndex={0} role="region" aria-label="Tasks table"><table className={styles.taskTable}>
          <thead><tr><th scope="col">Task name</th><th scope="col">Assigned personnel</th><th scope="col">Deadline</th><th scope="col">Status</th></tr></thead>
          <tbody>{tasks.map((task) => <tr key={task.id}><td><strong>{task.title}</strong></td><td>{task.assignedName}</td><td>{displayDate(task.dueDate)}</td><td><div className={styles.taskStatuses}>{task.status === "awaiting_approval" && <span className={`${styles.taskStatus} ${styles.awaiting}`}>Awaiting approval</span>}{task.status === "needs_changes" && <span className={`${styles.taskStatus} ${styles.changes}`}>Needs changes</span>}<span className={`${styles.taskStatus} ${styles[task.deadlineStatus.replace(" ", "").toLowerCase()]}`}>{task.deadlineStatus}</span></div></td></tr>)}</tbody>
        </table></div> : <p className={styles.emptyTasks}>No tasks are tracked for this client yet.</p>}
        <Link className={styles.taskLink} href={`/deadlines?client=${id}`}>{role === "admin" ? "Add Task / View Deadlines" : "View Deadlines"}</Link>
      </section>
    )}
    <RecordNotes target={{ kind: "client", id }} />
  </main>;
}
