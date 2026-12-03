"use client";

import { useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { addClientSchema, ageFromBirthdate, clientFieldSchemas, latestBirthdateForAgeOne, sexOptions, type ClientField, type ClientInput } from "@/lib/validation/client";
import RecordNameSearch from "@/components/record-name-search";
import DateCalendar from "@/components/date-calendar";
import type { NameMatch } from "@/lib/actions/records";
import styles from "./clients.module.css";

type Values = Record<ClientField, string>;
const emptyValues = Object.fromEntries(Object.keys(clientFieldSchemas).map((key) => [key, ""])) as Values;

export default function AddClientDialog({ onSave, existingClients, attorneys }: { onSave: (client: ClientInput, attorneyId?: string) => Promise<void>; existingClients: { petitionerName: string; petitionerBirthdate: string }[]; attorneys: { id: string; full_name: string; contact_no: string; email: string }[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<Values>(emptyValues);
  const [touched, setTouched] = useState<Partial<Record<ClientField, boolean>>>({});
  const [formError, setFormError] = useState("");
  const [attorneyMode, setAttorneyMode] = useState<"new" | "existing">("new");
  const [selectedAttorney, setSelectedAttorney] = useState<NameMatch | null>(null);
  const [saving, setSaving] = useState(false);

  function close() { dialogRef.current?.close(); }
  function reset() { setValues(emptyValues); setTouched({}); setFormError(""); setAttorneyMode("new"); setSelectedAttorney(null); }

  async function save() {
    const chosen = attorneyMode === "existing" ? selectedAttorney : null;
    if (attorneyMode === "existing" && !chosen) { setFormError("Select an existing attorney from the search results."); dialogRef.current?.querySelector<HTMLElement>("[role=combobox]")?.focus(); return; }
    const result = addClientSchema.safeParse(chosen ? { ...values, attorneyName: chosen.name, attorneyContact: chosen.contact, attorneyEmail: chosen.detail } : values);
    if (!result.success) {
      setTouched(Object.fromEntries(Object.keys(clientFieldSchemas).map((key) => [key, true])));
      setFormError("Check the highlighted fields before saving.");
      const invalidFields = new Set(result.error.issues.map((issue) => issue.path[0]));
      const formOrder: ClientField[] = [
        "petitionerName", "petitionerBirthdate", "petitionerSex", "petitionerBirthplace", "petitionerContact", "petitionerEmail", "petitionerFacebook", "petitionerAddress",
        "respondentName", "respondentBirthdate", "respondentSex", "respondentBirthplace", "respondentContact", "respondentEmail", "respondentFacebook", "respondentAddress",
        "attorneyName", "attorneyContact", "attorneyEmail",
      ];
      const firstInvalid = formOrder.find((key) => invalidFields.has(key));
      if (typeof firstInvalid === "string") requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>(`#client-${firstInvalid}`)?.focus());
      return;
    }
    const duplicate = existingClients.some((client) => client.petitionerName.toLocaleLowerCase().trim() === result.data.petitionerName.toLocaleLowerCase().trim() && client.petitionerBirthdate === result.data.petitionerBirthdate);
    if (duplicate) {
      setFormError("A client with this name and birthdate already exists.");
      return;
    }
    setSaving(true);
    try { await onSave(result.data, chosen?.id); close(); }
    catch { setFormError("Unable to save client. Check for an existing record and try again."); }
    finally { setSaving(false); }
  }

  function field(key: ClientField, label: string, options: { type?: string; placeholder?: string; multiline?: boolean; autoFocus?: boolean; required?: boolean; maxLength?: number } = {}) {
    const required = options.required ?? true;
    const result = clientFieldSchemas[key].safeParse(values[key]);
    const error = touched[key] && !result.success ? result.error.issues[0]?.message : undefined;
    const id = `client-${key}`;
    const shared = {
      id,
      value: values[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setValues((current) => ({ ...current, [key]: event.target.value })); setFormError(""); },
      onBlur: () => setTouched((current) => ({ ...current, [key]: true })),
      "aria-invalid": Boolean(error) as boolean,
      "aria-describedby": error ? `${id}-error` : undefined,
      required,
      maxLength: options.maxLength,
    };
    return <div className={styles.formField} key={key}>
      <label htmlFor={id}>{label}{required && <> <span aria-hidden="true">*</span></>}</label>
      {options.multiline ? (
        <textarea {...shared} rows={2} placeholder={options.placeholder} />
      ) : options.type === "date" ? (
        <DateCalendar
          id={id}
          calendarLabel={key.startsWith("petitioner") ? "Petitioner Birthdate" : "Respondent Birthdate"}
          value={values[key]}
          maxDate={latestBirthdateForAgeOne()}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(nextValue) => {
            setValues((current) => ({ ...current, [key]: nextValue }));
            setFormError("");
          }}
          onBlur={() => setTouched((current) => ({ ...current, [key]: true }))}
        />
      ) : (
        <input {...shared} type={options.type ?? "text"} placeholder={options.placeholder} autoFocus={options.autoFocus} />
      )}
      {error && <small className={styles.fieldError} id={`${id}-error`}>{error}</small>}
    </div>;
  }

  function person(prefix: "petitioner" | "respondent") {
    const birthdateKey = `${prefix}Birthdate` as ClientField;
    const sexKey = `${prefix}Sex` as ClientField;
    const age = ageFromBirthdate(values[birthdateKey]);
    const sexResult = clientFieldSchemas[sexKey].safeParse(values[sexKey]);
    const sexError = touched[sexKey] && !sexResult.success ? "Select a sex option" : undefined;
    return <div className={styles.formGrid}>
      {field(`${prefix}Name`, "Full name", { placeholder: "Enter full name", autoFocus: prefix === "petitioner" })}
      {field(birthdateKey, "Birthdate", { type: "date" })}
      <div className={styles.formField}><label htmlFor={`${prefix}-age`}>Age</label><input id={`${prefix}-age`} type="text" value={age === null || age < 1 ? "" : String(age)} placeholder="Calculated from birthdate" readOnly aria-readonly="true" /></div>
      <div className={styles.formField}><label htmlFor={`client-${sexKey}`}>Sex <span aria-hidden="true">*</span></label><select id={`client-${sexKey}`} required value={values[sexKey]} onChange={(event) => { setValues((current) => ({ ...current, [sexKey]: event.target.value })); setFormError(""); }} onBlur={() => setTouched((current) => ({ ...current, [sexKey]: true }))} aria-invalid={Boolean(sexError)} aria-describedby={sexError ? `client-${sexKey}-error` : undefined}><option value="">Select sex</option>{sexOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select>{sexError && <small className={styles.fieldError} id={`client-${sexKey}-error`}>{sexError}</small>}</div>
      {field(`${prefix}Birthplace`, "Birthplace", { placeholder: "City / Municipality, Province", maxLength: 200 })}
      {field(`${prefix}Contact`, "Contact number", { type: "tel", placeholder: "09XX-XXX-XXXX" })}
      {field(`${prefix}Email`, "Email address", { type: "email", placeholder: "name@example.com" })}
      {field(`${prefix}Facebook`, "Facebook account", { placeholder: "Name, username, or profile link (optional)", required: false, maxLength: 200 })}
      <div className={styles.wide}>{field(`${prefix}Address`, "Full residential address", { multiline: true, placeholder: "Street, Barangay, City, Province" })}</div>
    </div>;
  }

  return <>
    <button className={styles.addButton} type="button" onClick={() => dialogRef.current?.showModal()}><UserPlus size={18} aria-hidden="true" />Add Clients</button>
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="add-client-title" onClose={reset}>
      <div className={styles.dialogHeader}><div className={styles.dialogTitle}><UserPlus size={20} aria-hidden="true" /><h2 id="add-client-title">Add New Client</h2></div><button className={styles.iconButton} type="button" aria-label="Close Add New Client" onClick={close}><X size={20} aria-hidden="true" /></button></div>
      <div className={styles.dialogBody} data-client-dialog-body>
        <section className={styles.formSection} aria-labelledby="petitioner-heading"><h3 id="petitioner-heading">Petitioner / Client Details</h3>{person("petitioner")}</section>
        <section className={styles.formSection} aria-labelledby="respondent-heading"><h3 id="respondent-heading">Respondent Details</h3>{person("respondent")}</section>
        <section className={styles.formSection} aria-labelledby="attorney-heading">
          <h3 id="attorney-heading">Legal Counsel Information</h3>
          <div className={styles.attorneyChoices} role="group" aria-label="Attorney choice">
            <button type="button" className={styles.attorneyChoice} aria-pressed={attorneyMode === "new"} onClick={() => { setAttorneyMode("new"); setFormError(""); }}><UserPlus size={17} aria-hidden="true" />Add Attorney</button>
            <button type="button" className={styles.attorneyChoice} aria-pressed={attorneyMode === "existing"} onClick={() => { setAttorneyMode("existing"); setFormError(""); }}>Existing Attorney</button>
          </div>
          {attorneyMode === "new" ? <div className={styles.formGrid}>{field("attorneyName", "Name of attorney", { placeholder: "Attorney full name" })}{field("attorneyContact", "Attorney contact number", { type: "tel", placeholder: "09XX-XXX-XXXX" })}<div className={styles.wide}>{field("attorneyEmail", "Attorney email address", { type: "email", placeholder: "attorney@example.com" })}</div></div> : <div className={styles.existingAttorney}><RecordNameSearch kind="attorney" label="Select attorney" value={selectedAttorney} onChange={(item) => { setSelectedAttorney(item); setFormError(""); }} />{attorneys.length === 0 && <p>No existing attorneys are available. Choose Add Attorney to enter one.</p>}{selectedAttorney && <dl className={styles.attorneyDetails}><div><dt>Name</dt><dd>{selectedAttorney.name}</dd></div><div><dt>Contact number</dt><dd>{selectedAttorney.contact}</dd></div><div><dt>Email address</dt><dd>{selectedAttorney.detail}</dd></div></dl>}</div>}
        </section>
      </div>
        <div className={styles.dialogFooter}><div className={styles.saveMessage}>{formError && <p className={styles.formError} role="alert">{formError}</p>}</div><div><button className={styles.cancelButton} type="button" onClick={close}>Cancel</button><button className={styles.saveButton} type="button" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save Client"}</button></div></div>
    </dialog>
  </>;
}
