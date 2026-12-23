"use client";

import { FieldShell } from "@/components/enquiry/fields";
import { useSite } from "@/components/layout/SiteProvider";
import { cn } from "@/lib/utils";

const inputClass = "w-full min-w-0 bg-transparent py-0.5 text-[0.98rem] font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-soft/65";

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="text-[0.8125rem] leading-snug font-medium text-error">
      {children}
    </p>
  );
}

/** Name and mobile, both compulsory, side by side in the enquiry card. Labels come from the welcome pop-up settings. */
export function ContactFields({
  id,
  name,
  phone,
  onName,
  onPhone,
  errors,
}: {
  id: string;
  name: string;
  phone: string;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  errors: { name?: string; phone?: string };
}) {
  const { welcomePopup: text } = useSite();
  const cell = "justify-start px-4 py-3";
  return (
    <div className="grid grid-cols-2 divide-x divide-line border-b border-line">
      <FieldShell label={`${text.nameLabel || "Your name"} *`} htmlFor={`${id}-name`} className={cn(cell, errors.name && "bg-error/5")}>
        <input
          id={`${id}-name`}
          value={name}
          onChange={(e) => onName(e.target.value)}
          autoComplete="name"
          maxLength={120}
          required
          placeholder={text.namePlaceholder || "Full name"}
          className={inputClass}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`}>{errors.name}</FieldError>
      </FieldShell>
      <FieldShell label={`${text.phoneLabel || "Mobile number"} *`} htmlFor={`${id}-phone`} className={cn(cell, errors.phone && "bg-error/5")}>
        <div className="flex items-baseline gap-1.5">
          <span aria-hidden className="text-[0.98rem] font-medium text-ink-soft">
            +91
          </span>
          <input
            id={`${id}-phone`}
            value={phone}
            onChange={(e) => onPhone(e.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            maxLength={16}
            required
            placeholder="98765 43210"
            className={inputClass}
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? `${id}-phone-error` : undefined}
          />
        </div>
        <FieldError id={`${id}-phone-error`}>{errors.phone}</FieldError>
      </FieldShell>
    </div>
  );
}
