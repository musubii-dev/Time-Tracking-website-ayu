import { listEmployees } from "@/lib/time";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const staff = await listEmployees();
  return (
    <main className="center-page">
      <LoginForm next={typeof next === "string" ? next : "/"} staff={staff.map((e) => ({ id: e.id, name: e.name }))} />
    </main>
  );
}
