"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
    });
    setLoading(false);
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.error || "Sign in failed / 登录失败");
      return;
    }
    router.replace("/rentals");
    router.refresh();
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <label>Email address / 邮箱<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password / 密码<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={loading}>{loading ? "Signing in / 登录中…" : "Sign in / 登录"}</button>
    </form>
  );
}
