import { formatDateTime } from "../util/time.js";
import { html, type SafeHtml } from "../util/html.js";
import type { BookingStatus, EquipmentStatus } from "../types.js";

export type FormErrors = Record<string, string>;

export interface FieldOptions {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "datetime-local" | "number";
  value?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  autocomplete?: string;
  step?: number;
}

export function field(options: FieldOptions): SafeHtml {
  const id = `f-${options.name}`;
  const describedBy = [options.hint ? `${id}-hint` : "", options.error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return html`<div class="field${options.error ? " has-error" : ""}">
    <label for="${id}">${options.label}${options.required ? html` <span class="required" aria-hidden="true">*</span>` : ""}</label>
    <input id="${id}" name="${options.name}" type="${options.type ?? "text"}" value="${options.value ?? ""}"
      ${options.required ? html`required` : ""}
      ${options.autocomplete ? html`autocomplete="${options.autocomplete}"` : ""}
      ${options.step ? html`step="${options.step}"` : ""}
      ${options.error ? html`aria-invalid="true"` : ""}
      ${describedBy ? html`aria-describedby="${describedBy}"` : ""}>
    ${options.hint ? html`<p class="hint" id="${id}-hint">${options.hint}</p>` : ""}
    ${options.error ? html`<p class="error" id="${id}-error">${options.error}</p>` : ""}
  </div>`;
}

export function textarea(options: Omit<FieldOptions, "type" | "step"> & { rows?: number }): SafeHtml {
  const id = `f-${options.name}`;
  const describedBy = [options.hint ? `${id}-hint` : "", options.error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return html`<div class="field${options.error ? " has-error" : ""}">
    <label for="${id}">${options.label}</label>
    <textarea id="${id}" name="${options.name}" rows="${options.rows ?? 3}"
      ${options.error ? html`aria-invalid="true"` : ""}
      ${describedBy ? html`aria-describedby="${describedBy}"` : ""}>${options.value ?? ""}</textarea>
    ${options.hint ? html`<p class="hint" id="${id}-hint">${options.hint}</p>` : ""}
    ${options.error ? html`<p class="error" id="${id}-error">${options.error}</p>` : ""}
  </div>`;
}

/** Summary shown above a form so keyboard and screen reader users hear the problems first. */
export function errorSummary(message: string | undefined, errors: FormErrors): SafeHtml {
  const entries = Object.entries(errors);
  if (!message && entries.length === 0) return html``;
  return html`<div class="error-summary" role="alert">
    <p>${message ?? "Please fix the following:"}</p>
    ${entries.length
      ? html`<ul>${entries.map(([name, text]) => html`<li><a href="#f-${name}">${text}</a></li>`)}</ul>`
      : ""}
  </div>`;
}

export function csrfInput(token: string): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${token}">`;
}

export function dateTimeCell(iso: string): SafeHtml {
  return html`<time datetime="${iso}">${formatDateTime(iso)}</time>`;
}

export function statusBadge(status: BookingStatus | EquipmentStatus): SafeHtml {
  return html`<span class="badge badge-${status}">${status}</span>`;
}

export function emptyState(message: string): SafeHtml {
  return html`<p class="empty">${message}</p>`;
}
