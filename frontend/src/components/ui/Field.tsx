import { useId, type InputHTMLAttributes } from "react";

import { PhoneNumberInput } from "./PhoneNumberInput";

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };

/** A labelled input. The hint is a description, not part of the name. */
export function Field({ label, hint, ...input }: Props) {
  const id = useId();
  const Input = input.type === "tel" ? PhoneNumberInput : "input";
  return (
    <div className="field">
      <label htmlFor={id}>{label}{input.required && <span className="required-marker" aria-hidden="true"> *</span>}</label>
      <Input id={id} aria-label={label} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
