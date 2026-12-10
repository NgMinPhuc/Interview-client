import { useId, type TextareaHTMLAttributes } from 'react';
import { Field } from './Field';
import { CONTROL_CLASS, describedBy } from './fieldUtils';

interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  error?: string;
  hint?: string;
  id?: string;
}

export function TextArea({ label, error, hint, id, rows = 5, className = '', ...rest }: TextAreaProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <Field id={fieldId} label={label} error={error} hint={hint}>
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, error, hint)}
        className={`${CONTROL_CLASS} resize-y ${className}`}
        {...rest}
      />
    </Field>
  );
}
