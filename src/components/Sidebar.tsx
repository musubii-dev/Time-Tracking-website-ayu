"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";

const icons = {
  board: <path d="M3 3h5v18H3zM10 3h5v12h-5zM17 3h4v8h-4z" />,
  dashboard: <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />,
  purchases: <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />,
  time: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" />,
  absences: <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 14l6 6M15 14l-6 6" />,
  staff: <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />,
  source: <path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />,
  spend: <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
  profit: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  people: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />,
  kiosk: <path d="M4 4h16v12H4zM8 20h8M12 16v4" />,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

const sections = [
  {
    label: "Purchasing",
    links: [
      { href: "/board", label: "Overview", icon: "board" as const },
      { href: "/", label: "Dashboard", icon: "dashboard" as const },
      { href: "/to-source", label: "Need to source", icon: "source" as const },
      { href: "/purchases", label: "Purchases", icon: "purchases" as const },
      { href: "/spend", label: "Spend by site", icon: "spend" as const },
      { href: "/profit", label: "Profit", icon: "profit" as const },
      { href: "/people", label: "By person", icon: "people" as const },
    ],
  },
  {
    label: "Time tracking",
    links: [
      { href: "/timesheets", label: "Timesheets", icon: "time" as const },
      { href: "/absences", label: "Absences", icon: "absences" as const },
      { href: "/staff", label: "Staff", icon: "staff" as const },
      { href: "/kiosk", label: "Open time clock", icon: "kiosk" as const },
    ],
  },
];

export default function Sidebar({ user }: { user: { name: string; admin: boolean } }) {
  const pathname = usePathname();
  // Time tracking pages need the admin password.
  const shown = user.admin ? sections : sections.filter((s) => s.label !== "Time tracking");
  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-mark">◆</span>
        Purchase Hub
      </Link>
      <nav className="nav" aria-label="Main">
        {shown.map((s) => (
          <div key={s.label} style={{ display: "contents" }}>
            <div className="nav-label">{s.label}</div>
            {s.links.map((l) => (
              <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
                <Icon name={l.icon} />
                {l.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <form action={logout} className="sidebar-foot">
        <div className="sidebar-user">
          Signed in as
          <strong>{user.name}</strong>
        </div>
        <button className="btn ghost" style={{ width: "100%" }}>
          <Icon name="logout" /> Sign out
        </button>
      </form>
    </aside>
  );
}
