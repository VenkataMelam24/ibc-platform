import { ArrowRight, LogIn, Repeat, Shirt } from "lucide-react";
import { Link } from "react-router-dom";


const requestCards = [
  {
    description: "Review and manage staff shift cover requests.",
    icon: Repeat,
    path: "/branch-manager/cover-requests",
    title: "Cover Requests",
    tone: "text-[#2980B9] bg-[#2980B9]/10",
  },
  {
    description: "Review and manage staff workwear requests.",
    icon: Shirt,
    path: "/branch-manager/workwear",
    title: "Workwear Requests",
    tone: "text-[#C0392B] bg-[#C0392B]/10",
  },
  {
    description: "Review and approve manual attendance sign-in/sign-out requests.",
    icon: LogIn,
    path: "/branch-manager/manual-signin-requests",
    title: "Manual Sign-In Requests",
    tone: "text-[#27AE60] bg-[#27AE60]/10",
  },
];


export default function BranchManagerRequestsPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#E8B96A]">
          Branch Manager
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-gray-900">
          Requests
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          Manage staff cover requests, workwear requests, and manual attendance approvals.
        </p>
      </header>

      <section className="grid gap-4 lg:grid-cols-3">
        {requestCards.map((card) => (
          <Link
            className="group rounded-3xl border border-gray-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-[#C0392B]/25 hover:shadow-md"
            key={card.path}
            to={card.path}
          >
            <span
              className={[
                "inline-flex h-12 w-12 items-center justify-center rounded-2xl",
                card.tone,
              ].join(" ")}
            >
              <card.icon size={23} />
            </span>
            <h2 className="mt-5 text-xl font-black text-gray-900">{card.title}</h2>
            <p className="mt-2 text-sm leading-6 text-gray-500">
              {card.description}
            </p>
            <span className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-800 transition group-hover:border-[#C0392B]/30 group-hover:text-[#C0392B]">
              Open {card.title}
              <ArrowRight size={16} />
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
