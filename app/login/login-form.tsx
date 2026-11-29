"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setError("");
        startTransition(async () => {
          const result = await signIn({
            email: String(form.get("email") ?? ""),
            password: String(form.get("password") ?? ""),
          });
          if (!result.ok) {
            setError(result.message);
            return;
          }
          router.push(nextPath);
          router.refresh();
        });
      }}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <Field label="이메일">
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="name@company.co.kr"
            className={inputClass}
          />
        </Field>
        <Field label="비밀번호">
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="비밀번호 입력"
            className={inputClass}
          />
        </Field>
        <PrimaryButton type="submit" pending={pending}>
          로그인
        </PrimaryButton>
      </section>
    </form>
  );
}
