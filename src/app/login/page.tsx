import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="center-page">
      <LoginForm next={typeof next === "string" ? next : "/"} />
    </main>
  );
}
