import Sidebar from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="shell">
      <Sidebar user={{ name: user.name, admin: user.admin }} />
      <main className="main">{children}</main>
    </div>
  );
}
