"use client";

import { useRouter } from "next/navigation";
import { useText } from "@/components/locale-context";

export function LogoutButton() {
  const { text: t } = useText();
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }
  return <button className="logout-button" onClick={logout} title={t("Sign out","退出登录")} aria-label={t("Sign out","退出登录")}>↗</button>;
}
