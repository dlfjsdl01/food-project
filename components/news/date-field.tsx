import { useId } from "react";

type DateFieldProps = {
  label: string;
  name: string;
  value?: string;
  max: string;
  required?: boolean;
};

export function DateField({ label, name, value, max, required }: DateFieldProps) {
  const id = useId();
  // Keep padding and the visible outline outside the native field on iOS (WebKit 301648).
  return (
    <label htmlFor={id} className="col-span-full grid min-w-0 grid-cols-1 gap-1 text-sm sm:col-span-1">
      {label}
      <span className="block h-11 w-full max-w-full min-w-0 box-border rounded-md bg-card px-3 inset-ring inset-ring-input focus-within:inset-ring-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <input
          id={id}
          name={name}
          type="date"
          max={max}
          required={required}
          defaultValue={value}
          className="block h-full w-full min-w-0 max-w-full appearance-none border-0 bg-transparent p-0 text-[17px] outline-none dark:scheme-dark"
        />
      </span>
    </label>
  );
}
