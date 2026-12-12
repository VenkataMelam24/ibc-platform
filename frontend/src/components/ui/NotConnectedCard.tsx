import { PlugZap, type LucideIcon } from "lucide-react";


type NotConnectedCardProps = {
  title: string;
  description: string;
  icon?: LucideIcon;
  badge?: string;
};


export default function NotConnectedCard({
  badge = "Not connected yet",
  description,
  icon: Icon = PlugZap,
  title,
}: NotConnectedCardProps) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex gap-4">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[#C0392B]">
          <Icon size={20} />
        </span>
        <div>
          <span className="inline-flex rounded-full border border-[#E8B96A]/35 bg-[#E8B96A]/15 px-3 py-1 text-xs font-bold text-[#8A5A12]">
            {badge}
          </span>
          <h2 className="mt-3 text-xl font-extrabold text-gray-900">{title}</h2>
          <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-gray-500">
            {description}
          </p>
        </div>
      </div>
    </section>
  );
}
