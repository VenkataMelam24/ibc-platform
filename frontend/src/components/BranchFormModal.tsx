import { FormEvent, useMemo, useState } from "react";

import type { BranchDetail, BranchOpeningHour, BranchPayload } from "../types/branch";


const dayNames = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];


function defaultOpeningHours(): BranchOpeningHour[] {
  return dayNames.map((_, index) => ({
    day_of_week: index + 1,
    is_closed: false,
    opening_time: null,
    closing_time: null,
  }));
}


function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}


function decimalToNull(value: string): string | null {
  return value.trim() === "" ? null : value;
}


export default function BranchFormModal({
  branch,
  isSaving,
  mode,
  onClose,
  onSubmit,
}: {
  branch?: BranchDetail | null;
  isSaving: boolean;
  mode: "create" | "edit";
  onClose: () => void;
  onSubmit: (payload: BranchPayload) => Promise<void>;
}) {
  const initialHours = useMemo(
    () =>
      branch?.opening_hours?.length
        ? branch.opening_hours.map((hour) => ({ ...hour }))
        : defaultOpeningHours(),
    [branch],
  );
  const [form, setForm] = useState({
    name: branch?.name ?? "",
    code: branch?.code ?? "",
    address: branch?.address ?? "",
    city: branch?.city ?? "Berlin",
    country: branch?.country ?? "Germany",
    timezone: branch?.timezone ?? "Europe/Berlin",
    phone: branch?.phone ?? "",
    email: branch?.email ?? "",
    google_maps_url: branch?.google_maps_url ?? "",
    opening_date: branch?.opening_date ?? "",
    monthly_rent: branch?.monthly_rent ?? "",
    monthly_fixed_cost_estimate: branch?.monthly_fixed_cost_estimate ?? "",
    branch_type: branch?.branch_type ?? "IBC_OPERATED",
    internal_notes: branch?.internal_notes ?? "",
  });
  const [openingHours, setOpeningHours] = useState(initialHours);
  const [weekdayFill, setWeekdayFill] = useState({
    opening_time: "11:00",
    closing_time: "22:00",
  });
  const [weekendFill, setWeekendFill] = useState({
    opening_time: "12:00",
    closing_time: "23:00",
  });

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateHour(
    dayOfWeek: number,
    field: keyof BranchOpeningHour,
    value: string | boolean | null,
  ) {
    setOpeningHours((current) =>
      current.map((hour) => {
        if (hour.day_of_week !== dayOfWeek) {
          return hour;
        }

        if (field === "is_closed" && value === true) {
          return {
            ...hour,
            is_closed: true,
            opening_time: null,
            closing_time: null,
          };
        }

        return {
          ...hour,
          [field]: value,
        };
      }),
    );
  }

  function applyHours(days: number[], openingTime: string, closingTime: string) {
    setOpeningHours((current) =>
      current.map((hour) =>
        days.includes(hour.day_of_week)
          ? {
              ...hour,
              is_closed: false,
              opening_time: openingTime,
              closing_time: closingTime,
            }
          : hour,
      ),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit({
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      address: emptyToNull(form.address),
      city: form.city.trim() || "Berlin",
      country: form.country.trim() || "Germany",
      timezone: form.timezone.trim() || "Europe/Berlin",
      phone: emptyToNull(form.phone),
      email: emptyToNull(form.email),
      google_maps_url: emptyToNull(form.google_maps_url),
      opening_date: emptyToNull(form.opening_date),
      monthly_rent: decimalToNull(form.monthly_rent),
      monthly_fixed_cost_estimate: decimalToNull(form.monthly_fixed_cost_estimate),
      branch_type: form.branch_type.trim() || "IBC_OPERATED",
      internal_notes: emptyToNull(form.internal_notes),
      opening_hours: openingHours.map((hour) => ({
        day_of_week: hour.day_of_week,
        is_closed: hour.is_closed,
        opening_time: hour.is_closed ? null : hour.opening_time,
        closing_time: hour.is_closed ? null : hour.closing_time,
      })),
    });
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 px-4 py-8">
      <div className="mx-auto max-w-5xl rounded-lg bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-neutral-200 px-6 py-5">
          <div>
            <h2 className="text-xl font-semibold">
              {mode === "create" ? "Add Branch" : "Edit Branch"}
            </h2>
            <p className="mt-1 text-sm text-neutral-500">
              Configure branch information, financial setup, and operating hours.
            </p>
          </div>
          <button
            className="rounded-md border border-neutral-300 px-3 py-2 text-sm font-semibold hover:bg-neutral-100"
            type="button"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <form className="space-y-6 px-6 py-6" onSubmit={handleSubmit}>
          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
              Basic Information
            </h3>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field label="Branch Name" value={form.name} required onChange={(value) => updateField("name", value)} />
              <Field label="Branch Code" value={form.code} required onChange={(value) => updateField("code", value)} />
              <Field label="City" value={form.city} onChange={(value) => updateField("city", value)} />
              <Field label="Country" value={form.country} onChange={(value) => updateField("country", value)} />
              <Field label="Timezone" value={form.timezone} required onChange={(value) => updateField("timezone", value)} />
              <Field label="Phone" value={form.phone} onChange={(value) => updateField("phone", value)} />
              <Field label="Email" type="email" value={form.email} onChange={(value) => updateField("email", value)} />
              <Field label="Google Maps URL" value={form.google_maps_url} onChange={(value) => updateField("google_maps_url", value)} />
              <Field label="Opening Date" type="date" value={form.opening_date} onChange={(value) => updateField("opening_date", value)} />
              <Field label="Branch Type" value={form.branch_type} onChange={(value) => updateField("branch_type", value)} />
            </div>
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-medium text-neutral-700">
                Address
              </span>
              <textarea
                className="min-h-24 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10"
                value={form.address}
                onChange={(event) => updateField("address", event.target.value)}
              />
            </label>
          </section>

          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
              Financial Setup
            </h3>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field label="Monthly Rent" type="number" step="0.01" value={form.monthly_rent} onChange={(value) => updateField("monthly_rent", value)} />
              <Field label="Monthly Fixed Cost Estimate" type="number" step="0.01" value={form.monthly_fixed_cost_estimate} onChange={(value) => updateField("monthly_fixed_cost_estimate", value)} />
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
              Opening Hours
            </h3>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <QuickFill
                buttonLabel="Apply to weekdays"
                label="Weekday quick-fill"
                values={weekdayFill}
                onChange={setWeekdayFill}
                onApply={() =>
                  applyHours([1, 2, 3, 4, 5], weekdayFill.opening_time, weekdayFill.closing_time)
                }
              />
              <QuickFill
                buttonLabel="Apply to weekend"
                label="Weekend quick-fill"
                values={weekendFill}
                onChange={setWeekendFill}
                onApply={() =>
                  applyHours([6, 7], weekendFill.opening_time, weekendFill.closing_time)
                }
              />
            </div>

            <div className="mt-4 overflow-hidden rounded-lg border border-neutral-200">
              {openingHours.map((hour) => (
                <div
                  className="grid gap-3 border-b border-neutral-200 p-4 last:border-b-0 md:grid-cols-[1fr_auto_auto_auto]"
                  key={hour.day_of_week}
                >
                  <div className="font-medium">{dayNames[hour.day_of_week - 1]}</div>
                  <label className="flex items-center gap-2 text-sm text-neutral-600">
                    <input
                      checked={hour.is_closed}
                      type="checkbox"
                      onChange={(event) =>
                        updateHour(hour.day_of_week, "is_closed", event.target.checked)
                      }
                    />
                    Closed
                  </label>
                  <input
                    className="h-10 rounded-md border border-neutral-300 px-3 text-sm disabled:bg-neutral-100"
                    disabled={hour.is_closed}
                    type="time"
                    value={hour.opening_time ?? ""}
                    onChange={(event) =>
                      updateHour(
                        hour.day_of_week,
                        "opening_time",
                        event.target.value || null,
                      )
                    }
                  />
                  <input
                    className="h-10 rounded-md border border-neutral-300 px-3 text-sm disabled:bg-neutral-100"
                    disabled={hour.is_closed}
                    type="time"
                    value={hour.closing_time ?? ""}
                    onChange={(event) =>
                      updateHour(
                        hour.day_of_week,
                        "closing_time",
                        event.target.value || null,
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
              Internal Notes
            </h3>
            <textarea
              className="mt-4 min-h-28 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10"
              value={form.internal_notes}
              onChange={(event) => updateField("internal_notes", event.target.value)}
            />
          </section>

          <div className="flex justify-end gap-3 border-t border-neutral-200 pt-5">
            <button
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-semibold hover:bg-neutral-100"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="rounded-md bg-neutral-950 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Saving..." : "Save Branch"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


function Field({
  label,
  onChange,
  required,
  step,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  required?: boolean;
  step?: string;
  type?: string;
  value: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-neutral-700">{label}</span>
      <input
        className="h-11 w-full rounded-md border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10"
        required={required}
        step={step}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}


function QuickFill({
  buttonLabel,
  label,
  onApply,
  onChange,
  values,
}: {
  buttonLabel: string;
  label: string;
  onApply: () => void;
  onChange: (value: { opening_time: string; closing_time: string }) => void;
  values: { opening_time: string; closing_time: string };
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input
          className="h-10 rounded-md border border-neutral-300 px-3 text-sm"
          type="time"
          value={values.opening_time}
          onChange={(event) =>
            onChange({ ...values, opening_time: event.target.value })
          }
        />
        <input
          className="h-10 rounded-md border border-neutral-300 px-3 text-sm"
          type="time"
          value={values.closing_time}
          onChange={(event) =>
            onChange({ ...values, closing_time: event.target.value })
          }
        />
        <button
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm font-semibold hover:bg-white"
          type="button"
          onClick={onApply}
        >
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
