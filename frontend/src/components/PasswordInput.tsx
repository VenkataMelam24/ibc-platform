import { useId, useState } from "react";


type PasswordInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  autoComplete?: string;
  minLength?: number;
};


export default function PasswordInput({
  autoComplete,
  disabled = false,
  label,
  minLength,
  name,
  onChange,
  placeholder,
  required = false,
  value,
}: PasswordInputProps) {
  const [isVisible, setIsVisible] = useState(false);
  const generatedId = useId();
  const inputId = name ?? generatedId;

  return (
    <label className="block" htmlFor={inputId}>
      {label ? (
        <span className="mb-2 block text-sm font-medium text-neutral-200">
          {label}
        </span>
      ) : null}
      <div className="relative">
        <input
          id={inputId}
          name={name}
          autoComplete={autoComplete}
          className="h-12 w-full rounded-md border border-neutral-700 bg-neutral-950 px-4 pr-12 text-base text-white outline-none transition focus:border-amber-300 focus:ring-2 focus:ring-amber-300/20 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={disabled}
          minLength={minLength}
          placeholder={placeholder}
          required={required}
          type={isVisible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          aria-label={isVisible ? "Hide password" : "Show password"}
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-amber-100/80 transition hover:bg-neutral-800 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={disabled}
          type="button"
          onClick={() => setIsVisible((current) => !current)}
        >
          {isVisible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
    </label>
  );
}


function EyeIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}


function EyeOffIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6A2 2 0 0 0 12 14a2 2 0 0 0 1.4-.6" />
      <path d="M9.2 5.4A10.8 10.8 0 0 1 12 5c6 0 9.5 7 9.5 7a16.4 16.4 0 0 1-2.7 3.4" />
      <path d="M6.2 6.7A16.5 16.5 0 0 0 2.5 12S6 19 12 19a10.6 10.6 0 0 0 4.1-.8" />
    </svg>
  );
}
