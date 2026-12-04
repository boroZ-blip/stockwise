import type { InputHTMLAttributes } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  /** A01 draws both fields in sw/error when sign-in fails. */
  invalid?: boolean;
};

export function Input({ label, hint, invalid = false, id, className = "", ...props }: InputProps) {
  const inputId = id ?? props.name;

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium leading-5 text-body">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={hint ? `${inputId}-hint` : undefined}
        className={[
          // Measured from A01/A02: the field box is 48 px high, radius 12,
          // 1 px border and a 14 px inset.
          "mt-1 h-12 w-full rounded-xl border bg-surface px-3.5 text-base text-ink",
          "placeholder:text-muted",
          invalid ? "border-danger" : "border-line",
          className,
        ]
          .join(" ")
          .trim()}
        {...props}
      />
      {hint ? (
        <p id={`${inputId}-hint`} className="mt-4 text-sm leading-5 text-body">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
