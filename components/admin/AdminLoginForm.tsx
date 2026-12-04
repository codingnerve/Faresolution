"use client";

import { useActionState, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Field, FormAlert, fixFieldsTitle, inputClass } from "@/components/forms/fields";
import { Button } from "@/components/ui/Button";
import { adminLoginAction } from "@/lib/admin/actions";
import { cn } from "@/lib/utils";

/** The demo admin sign-in. The server action checks everything; a success redirects from there. */
export function AdminLoginForm() {
  const id = useId();
  const [state, formAction, pending] = useActionState(adminLoginAction, undefined);
  // Controlled, so it survives the form reset after an attempt; the password does not.
  const [username, setUsername] = useState("");
  /** A result from before the page was last left, no longer worth showing. */
  const [dismissed, setDismissed] = useState<typeof state>(undefined);
  const latest = useRef(state);
  const formRef = useRef<HTMLFormElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const error = pending || state === dismissed ? null : (state?.error ?? null);

  useEffect(() => {
    latest.current = state;
  }, [state]);

  // The disabled button drops keyboard focus: put it where the next attempt starts.
  useEffect(() => {
    if (error) passwordRef.current?.focus();
  }, [error]);

  // Cache Components hides this page on navigation instead of unmounting it, so
  // a typed password or an old error must not be waiting on the next visit.
  useLayoutEffect(() => {
    const form = formRef.current;
    return () => {
      form?.reset();
      setUsername("");
      setDismissed(latest.current);
    };
  }, []);

  return (
    <form ref={formRef} noValidate aria-label="Demo admin sign in" action={formAction} className="space-y-6">
      <FormAlert
        showSummary={false}
        items={[]}
        summaryTitle={(count) => fixFieldsTitle(count, "signing in")}
        retryMessage={error}
        fieldHref={(name) => `#${id}-${name}`}
        onJump={() => {}}
      />
      <Field id={`${id}-username`} label="Username" errorId={`${id}-username-error`}>
        <input
          id={`${id}-username`}
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className={cn(inputClass, "h-11")}
        />
      </Field>
      <Field id={`${id}-password`} label="Password" errorId={`${id}-password-error`}>
        <input
          ref={passwordRef}
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="current-password"
          className={cn(inputClass, "h-11")}
        />
      </Field>
      <div>
        <Button type="submit" size="lg" disabled={pending}>
          Sign in
        </Button>
        <p role="status" className="type-meta mt-3">
          {pending ? "Signing in…" : null}
        </p>
      </div>
    </form>
  );
}
