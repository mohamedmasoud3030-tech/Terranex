'use client';

import { useRef, useState, type RefObject } from 'react';

type FileFieldProps = Readonly<{
  name?: string;
  accept?: string;
  required?: boolean;
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  onFile?: (file: File | undefined) => void;
}>;

/**
 * Native file inputs render in the browser's own locale ("Choose File / No
 * file chosen"), leaking English into Arabic screens. The real input stays in
 * the DOM with the same name/accept/required so form submission and
 * validation are unchanged; it is visually hidden, the Arabic button forwards
 * the click, and the chosen file name is read back in the page language.
 */
export function FileField({ name, accept, required, disabled, inputRef, onFile }: FileFieldProps) {
  const innerRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const setRefs = (el: HTMLInputElement | null) => {
    innerRef.current = el;
    if (inputRef) inputRef.current = el;
  };
  return (
    <span className="file-field">
      <input
        ref={setRefs}
        className="sr-only"
        type="file"
        name={name}
        accept={accept}
        required={required}
        disabled={disabled}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          setFileName(file?.name ?? '');
          onFile?.(file);
        }}
      />
      <button
        type="button"
        className="button secondary sm"
        disabled={disabled}
        onClick={() => innerRef.current?.click()}
      >
        اختر ملفًا
      </button>
      <small className="muted">{fileName || 'لم يُختر ملف'}</small>
    </span>
  );
}
