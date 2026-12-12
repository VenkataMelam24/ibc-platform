import type { LucideIcon } from "lucide-react";


type StatCardProps = {
  icon: LucideIcon;
  label: string;
  value: string | number;
  subtitle?: string;
  trend?: string;
  accentClassName?: string;
};


export default function StatCard({
  accentClassName = "bg-[#E8B96A]/20 text-[#3D0F0F]",
  icon: Icon,
  label,
  subtitle,
  trend,
  value,
}: StatCardProps) {
  return (
    <article className="group rounded-xl border border-gray-200/80 bg-white p-6 shadow-sm shadow-gray-900/5 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-gray-900/10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-500">{label}</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-gray-950">
            {value}
          </p>
        </div>
        <span
          className={`inline-flex h-11 w-11 items-center justify-center rounded-full ${accentClassName}`}
        >
          <Icon size={20} strokeWidth={2.2} />
        </span>
      </div>
      {subtitle || trend ? (
        <p className="mt-4 text-sm text-gray-500">
          {trend ? <span className="font-semibold text-emerald-600">{trend}</span> : null}
          {trend && subtitle ? " · " : null}
          {subtitle}
        </p>
      ) : null}
    </article>
  );
}
