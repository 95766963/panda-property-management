import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="brand-mark">P</div>
        <p className="eyebrow">PANDA PROPERTIES</p>
        <h1>Welcome back</h1>
        <p className="muted">Sign in to manage the rental portfolio.</p>
        <LoginForm />
      </section>
      <aside className="login-art" aria-hidden="true">
        <div className="art-copy">
          <span>Vancouver portfolio</span>
          <strong>Every property.<br />One clear view.</strong>
        </div>
      </aside>
    </main>
  );
}
