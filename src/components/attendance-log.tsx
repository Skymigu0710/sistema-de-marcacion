"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { addManualEntry, deleteEntry, updateEntry } from "@/app/actions/admin";
import { duration, WEEKDAYS } from "@/lib/format";
import { weekdayOf } from "@/lib/time";
import type { LogEntry, LogRow, LogStatus } from "@/server/attendance-log";
import { Form } from "./form";

const STATUS: Record<LogStatus, { label: string; className: string }> = {
  ABSENT: { label: "Falta", className: "bg-red-100 text-red-800" },
  LATE: { label: "Tardanza", className: "bg-amber-100 text-amber-800" },
  OPEN: { label: "En curso", className: "bg-sky-100 text-sky-800" },
  OK: { label: "Correcto", className: "bg-emerald-100 text-emerald-800" },
};

const dayLabel = (date: string) => `${WEEKDAYS[weekdayOf(date)]} ${date}`;

/** Ventana flotante con el elemento nativo <dialog> (cierra con Esc o tocando fuera). */
function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-black/40"
      aria-label={title}
    >
      {open && (
        <div className="max-h-[85dvh] overflow-y-auto p-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold">{title}</h2>
            <button type="button" onClick={onClose} className="btn btn-secondary px-3 py-2 text-sm" aria-label="Cerrar">
              Cerrar
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Formulario para agregar una marcación. Con `employees` deja elegir trabajador y día. */
function AddEntryForm({
  employees,
  employeeId,
  date,
  defaultDate,
}: {
  employees?: { id: string; name: string }[];
  employeeId?: string;
  date?: string;
  defaultDate?: string;
}) {
  return (
    <Form action={addManualEntry} submit="Agregar marcación" className="grid gap-3 sm:grid-cols-2">
      {employees ? (
        <>
          <div>
            <label className="label" htmlFor="m-employee">Trabajador</label>
            <select id="m-employee" name="employeeId" required className="input">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="m-date">Día del turno</label>
            <input id="m-date" name="date" type="date" required defaultValue={defaultDate} className="input" />
          </div>
        </>
      ) : (
        <>
          <input type="hidden" name="employeeId" value={employeeId} />
          <input type="hidden" name="date" value={date} />
        </>
      )}
      <div>
        <label className="label" htmlFor="m-kind">Tipo</label>
        <select id="m-kind" name="kind" className="input">
          <option value="IN">Entrada</option>
          <option value="OUT">Salida</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="m-time">Hora</label>
        <input id="m-time" name="time" type="time" required className="input" />
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="nextDay" className="h-5 w-5" /> La hora es del día siguiente (solo turno nocturno)
      </label>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="m-reason">Motivo</label>
        <input id="m-reason" name="reason" required minLength={3} maxLength={200} className="input" />
      </div>
    </Form>
  );
}

/** Botón general para agregar una marcación manual a cualquier trabajador y día. */
export function ManualEntryButton({ employees, defaultDate }: { employees: { id: string; name: string }[]; defaultDate: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary">
        Agregar marcación manual
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Agregar marcación manual">
        <AddEntryForm employees={employees} defaultDate={defaultDate} />
      </Modal>
    </>
  );
}

function EntryItem({ entry, editable }: { entry: LogEntry; editable: boolean }) {
  return (
    <li className="py-2 text-sm">
      <p>
        <span className={entry.kind === "IN" ? "font-medium text-emerald-700" : "font-medium text-rose-700"}>
          {entry.kind === "IN" ? "Entrada" : "Salida"}
        </span>{" "}
        {entry.time}
        {entry.nextDay && <span className="text-slate-500"> (día siguiente)</span>}
        {entry.manual && <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Manual</span>}
      </p>
      {entry.manual && entry.note && <p className="text-xs text-slate-500">Motivo: {entry.note}</p>}
      {editable && (
        <details className="mt-1">
          <summary className="cursor-pointer text-indigo-600">Editar o eliminar</summary>
          <div className="mt-2 space-y-3 rounded-lg bg-slate-50 p-3">
            <Form action={updateEntry} submit="Guardar cambio" className="grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="id" value={entry.id} />
              <div>
                <label className="label" htmlFor={`t-${entry.id}`}>Hora</label>
                <input id={`t-${entry.id}`} name="time" type="time" required defaultValue={entry.time} className="input" />
              </div>
              <label className="flex min-h-11 items-center gap-2 self-end text-sm">
                <input type="checkbox" name="nextDay" defaultChecked={entry.nextDay} className="h-5 w-5" /> Día siguiente
              </label>
              <div className="sm:col-span-2">
                <label className="label" htmlFor={`r-${entry.id}`}>Motivo</label>
                <input id={`r-${entry.id}`} name="reason" required minLength={3} maxLength={200} className="input" />
              </div>
            </Form>
            <Form action={deleteEntry} submit="Eliminar marcación" submitClassName="btn btn-danger" className="space-y-2">
              <input type="hidden" name="id" value={entry.id} />
              <div>
                <label className="label" htmlFor={`d-${entry.id}`}>Motivo para eliminar</label>
                <input id={`d-${entry.id}`} name="reason" required minLength={3} className="input" />
              </div>
            </Form>
          </div>
        </details>
      )}
    </li>
  );
}

function describe(r: LogRow): string {
  switch (r.status) {
    case "ABSENT":
      return "No registró ninguna marcación en este turno y pasó la hora límite, por eso cuenta como falta. Agrega su entrada abajo si sí asistió.";
    case "LATE":
      return `Llegó ${duration(r.lateMinutes)} después de la hora de entrada más la tolerancia.`;
    case "OPEN":
      return "Marcó entrada y todavía no tiene salida.";
    default:
      return "Asistencia sin observaciones.";
  }
}

function DayDetail({ row, showName, editable }: { row: LogRow; showName: boolean; editable: boolean }) {
  const st = STATUS[row.status];
  return (
    <div className="space-y-4">
      <div>
        {showName && <p className="font-semibold">{row.employeeName}</p>}
        <p className="text-sm text-slate-600">{dayLabel(row.date)}</p>
        <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-medium ${st.className}`}>{st.label}</span>
      </div>

      <p className="text-sm text-slate-700">{describe(row)}</p>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div className="col-span-2">
          <dt className="text-slate-500">Turno</dt>
          <dd className="font-medium">{row.shiftName}{row.shiftRange && ` (${row.shiftRange})`}</dd>
        </div>
        <div><dt className="text-slate-500">Entrada</dt><dd className="font-medium">{row.clockIn ?? "—"}</dd></div>
        <div><dt className="text-slate-500">Salida</dt><dd className="font-medium">{row.clockOut ?? "—"}</dd></div>
        <div><dt className="text-slate-500">Horas trabajadas</dt><dd className="font-medium">{duration(row.workedMinutes)}</dd></div>
        <div><dt className="text-slate-500">Tardanza</dt><dd className="font-medium">{duration(row.lateMinutes)}</dd></div>
        <div><dt className="text-slate-500">Salida antes</dt><dd className="font-medium">{duration(row.earlyLeaveMinutes)}</dd></div>
      </dl>

      <section>
        <h3 className="mb-1 text-sm font-semibold">Marcaciones</h3>
        {row.entries.length === 0 ? (
          <p className="text-sm text-slate-500">Sin marcaciones.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {row.entries.map((e) => (
              <EntryItem key={e.id} entry={e} editable={editable} />
            ))}
          </ul>
        )}
      </section>

      {editable && (
        <section className="border-t border-slate-100 pt-3">
          <h3 className="mb-2 text-sm font-semibold">Agregar marcación a este día</h3>
          <AddEntryForm employeeId={row.employeeId} date={row.date} />
        </section>
      )}
    </div>
  );
}

/**
 * Registro diario en tarjetas. Al tocar un día se abre su resumen en una ventana flotante.
 * Con `editable` (solo admin) permite agregar, editar y eliminar marcaciones.
 */
export function AttendanceLog({ rows, showName = false, editable = false }: { rows: LogRow[]; showName?: boolean; editable?: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const keyOf = (r: LogRow) => `${r.employeeId}|${r.date}`;
  const current = rows.find((r) => keyOf(r) === selected) ?? null;

  if (rows.length === 0) return <p className="text-sm text-slate-500">No hay registros en este periodo.</p>;
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => {
          const st = STATUS[r.status];
          return (
            <li key={keyOf(r)}>
              <button
                type="button"
                onClick={() => setSelected(keyOf(r))}
                className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 py-3 text-left text-sm hover:bg-slate-50"
              >
                <span className="min-w-0">
                  {showName && <span className="block font-medium">{r.employeeName}</span>}
                  <span className={showName ? "block text-slate-500" : "block font-medium"}>{dayLabel(r.date)}</span>
                  {r.status !== "ABSENT" && (
                    <span className="block text-slate-600">
                      Entrada {r.clockIn ?? "—"} · Salida {r.clockOut ?? "—"}
                      {r.workedMinutes > 0 && ` · ${duration(r.workedMinutes)}`}
                    </span>
                  )}
                  {r.lateMinutes > 0 && <span className="block text-xs text-amber-700">Tardanza: {duration(r.lateMinutes)}</span>}
                  {r.earlyLeaveMinutes > 0 && <span className="block text-xs text-amber-700">Salió {duration(r.earlyLeaveMinutes)} antes</span>}
                </span>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${st.className}`}>{st.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Modal open={current !== null} onClose={() => setSelected(null)} title="Resumen del día">
        {current && <DayDetail row={current} showName={showName} editable={editable} />}
      </Modal>
    </>
  );
}
