import type { ReactNode } from "react";


type PageHeaderProps = {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  meta?: ReactNode;
};


export default function PageHeader({
  action,
  meta,
  subtitle,
  title,
}: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">{title}</h1>
          {meta}
        </div>
        {subtitle ? (
          <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-500">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
