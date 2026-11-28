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
      className="space-y-4 px-5 py-4"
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
      <Field label="이메일">
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      <Field label="비밀번호">
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </Field>
      <PrimaryButton type="submit" pending={pending}>
        로그인
      </PrimaryButton>
    </form>
  );
}
