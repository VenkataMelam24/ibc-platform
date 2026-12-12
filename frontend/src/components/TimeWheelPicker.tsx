import { Clock, X } from "lucide-react";
import { useMemo, useState } from "react";


type TimeWheelPickerProps = {
  value?: string | null;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
};

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = [0, 15, 30, 45];
const PERIODS = ["AM", "PM"] as const;


export default function TimeWheelPicker({
  disabled = false,
  label = "Time",
  onChange,
  value,
}: TimeWheelPickerProps) {
  const initialTime = useMemo(() => parseTime(value), [value]);
  const [isOpen, setIsOpen] = useState(false);
  const [hour, setHour] = useState(initialTime.hour);
  const [minute, setMinute] = useState(initialTime.minute);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(initialTime.period);

  function openPicker() {
    if (disabled) return;
    const nextTime = parseTime(value);
    setHour(nextTime.hour);
    setMinute(nextTime.minute);
    setPeriod(nextTime.period);
    setIsOpen(true);
  }

  function handleDone() {
    onChange(toTwentyFourHourTime(hour, minute, period));
    setIsOpen(false);
  }

  return (
    <>
      <button
        className={[
          "flex min-h-12 w-full items-center justify-between rounded-xl border border-gray-200 bg-white px-3 text-left outline-none transition",
          disabled
            ? "cursor-not-allowed opacity-60"
            : "hover:border-[#E8B96A] focus:border-[#E8B96A] focus:ring-2 focus:ring-[#E8B96A]/25",
        ].join(" ")}
        disabled={disabled}
        type="button"
        onClick={openPicker}
      >
        <span>
          <span className="block text-xs font-black uppercase tracking-[0.08em] text-gray-500">
            {label}
          </span>
          <span className="mt-0.5 block text-sm font-black text-gray-900">
            {value ? formatDisplayTime(value) : "Select time"}
          </span>
        </span>
        <Clock className="shrink-0 text-[#C0392B]" size={18} />
      </button>

      {isOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/30 px-3 sm:items-center">
          <section className="w-full max-w-md rounded-t-3xl border border-gray-200 bg-white p-4 shadow-xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.16em] text-[#E8B96A]">
                  {label}
                </p>
                <h2 className="mt-1 text-lg font-black text-gray-900">
                  Select Time
                </h2>
              </div>
              <button
                aria-label="Close time picker"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50"
                type="button"
                onClick={() => setIsOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="relative mt-5 grid grid-cols-3 gap-3">
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-11 -translate-y-1/2 rounded-xl border border-[#E8B96A]/40 bg-[#E8B96A]/10" />
              <WheelColumn
                ariaLabel="Hour"
                items={HOURS}
                selected={hour}
                renderItem={(item) => String(item).padStart(2, "0")}
                onSelect={setHour}
              />
              <WheelColumn
                ariaLabel="Minute"
                items={MINUTES}
                selected={minute}
                renderItem={(item) => String(item).padStart(2, "0")}
                onSelect={setMinute}
              />
              <WheelColumn
                ariaLabel="AM PM"
                items={PERIODS}
                selected={period}
                renderItem={(item) => item}
                onSelect={setPeriod}
              />
            </div>

            <div className="mt-5 rounded-2xl bg-gray-50 px-4 py-3 text-center text-2xl font-black text-gray-900">
              {String(hour).padStart(2, "0")}:{String(minute).padStart(2, "0")} {period}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                className="min-h-12 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700 hover:bg-gray-50"
                type="button"
                onClick={() => setIsOpen(false)}
              >
                Cancel
              </button>
              <button
                className="min-h-12 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-white hover:bg-[#A93226]"
                type="button"
                onClick={handleDone}
              >
                Done
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}


function WheelColumn<T extends string | number>({
  ariaLabel,
  items,
  onSelect,
  renderItem,
  selected,
}: {
  ariaLabel: string;
  items: readonly T[];
  selected: T;
  renderItem: (item: T) => string;
  onSelect: (item: T) => void;
}) {
  return (
    <div
      aria-label={ariaLabel}
      className="relative h-48 snap-y snap-mandatory overflow-y-auto rounded-2xl border border-gray-200 bg-white px-1 py-[78px]"
      role="listbox"
      tabIndex={0}
    >
      {items.map((item) => {
        const isSelected = item === selected;
        return (
          <button
            aria-selected={isSelected}
            className={[
              "h-11 w-full snap-center rounded-xl text-center text-lg font-black transition",
              isSelected
                ? "bg-[#E8B96A]/15 text-[#C0392B]"
                : "text-gray-500 hover:bg-gray-50 hover:text-gray-900",
            ].join(" ")}
            key={String(item)}
            role="option"
            type="button"
            onClick={() => onSelect(item)}
          >
            {renderItem(item)}
          </button>
        );
      })}
    </div>
  );
}


function parseTime(value?: string | null) {
  if (!value) {
    return { hour: 9, minute: 0, period: "AM" as const };
  }
  const [rawHour, rawMinute] = value.slice(0, 5).split(":").map(Number);
  const period: "AM" | "PM" = rawHour >= 12 ? "PM" : "AM";
  const hour = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return {
    hour,
    minute: nearestMinuteStep(rawMinute),
    period,
  };
}


function nearestMinuteStep(minute: number) {
  if (!Number.isFinite(minute)) return 0;
  return MINUTES.reduce((closest, option) =>
    Math.abs(option - minute) < Math.abs(closest - minute) ? option : closest,
  );
}


function toTwentyFourHourTime(
  hour: number,
  minute: number,
  period: "AM" | "PM",
) {
  let nextHour = hour % 12;
  if (period === "PM") {
    nextHour += 12;
  }
  return `${String(nextHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}


function formatDisplayTime(value: string) {
  const parsed = parseTime(value);
  return `${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")} ${parsed.period}`;
}
