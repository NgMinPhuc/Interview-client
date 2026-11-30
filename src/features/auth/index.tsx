import { Prompt, TerminalWindow } from '../../ui';

/** Stubs: replaced by the auth feature. */
export function LoginPage() {
  return (
    <main className="mx-auto max-w-md p-6">
      <TerminalWindow title="login" as="h1">
        <Prompt>TODO feature: login</Prompt>
      </TerminalWindow>
    </main>
  );
}

export function RegisterPage() {
  return (
    <main className="mx-auto max-w-md p-6">
      <TerminalWindow title="register" as="h1">
        <Prompt>TODO feature: register</Prompt>
      </TerminalWindow>
    </main>
  );
}
