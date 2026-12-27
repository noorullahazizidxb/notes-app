/** Inline error shown under a sign-in or account form; announced to screen readers. */
export const FormError = ({ message }: { message: string | null }) =>
  message ? (
    <p
      role="alert"
      className="rounded-xl border border-[color:var(--color-danger)] px-3.5 py-2.5 text-sm font-medium text-[color:var(--color-danger)]"
    >
      {message}
    </p>
  ) : null;

export default FormError;
