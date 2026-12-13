import type { MaintenanceWindow } from "../../repositories/equipment.js";
import type { BookingDetail, Equipment, User } from "../../types.js";
import { html, type SafeHtml } from "../../util/html.js";
import { csrfInput, dateTimeCell, emptyState, errorSummary, field, type FormErrors, statusBadge, textarea } from "../components.js";
import { layout } from "../layout.js";

interface Viewer {
  user: User;
  csrfToken: string;
  notice?: string;
}

export interface EquipmentListState extends Viewer {
  items: Equipment[];
  categories: string[];
  filter: { category?: string; search?: string };
}

export function equipmentListPage(state: EquipmentListState): SafeHtml {
  const { items, categories, filter } = state;
  return layout({
    title: "Equipment",
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/equipment",
    body: html`
      <form method="get" action="/equipment" class="filters" role="search" aria-label="Filter equipment">
        <div class="field">
          <label for="f-search">Search</label>
          <input id="f-search" name="search" type="search" value="${filter.search ?? ""}">
        </div>
        <div class="field">
          <label for="f-category">Category</label>
          <select id="f-category" name="category">
            <option value="">All categories</option>
            ${categories.map((c) => html`<option value="${c}"${c === filter.category ? html` selected` : ""}>${c}</option>`)}
          </select>
        </div>
        <button type="submit">Apply</button>
      </form>
      ${items.length === 0
        ? emptyState("No equipment matches those filters.")
        : html`<table>
            <caption class="visually-hidden">Available equipment</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Category</th><th scope="col">Location</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              ${items.map(
                (item) => html`<tr>
                  <th scope="row"><a href="/equipment/${item.id}">${item.name}</a></th>
                  <td>${item.category}</td>
                  <td>${item.location || "-"}</td>
                  <td><a href="/equipment/${item.id}#book">Book<span class="visually-hidden"> ${item.name}</span></a></td>
                </tr>`,
              )}
            </tbody>
          </table>`}`,
  });
}

function bookedBy(booking: BookingDetail, viewer: User): string {
  if (booking.userId === viewer.id) return "You";
  return viewer.role === "admin" ? booking.userName : "Another member";
}

export interface BookingFormState {
  values?: Record<string, string>;
  errors?: FormErrors;
  message?: string;
}

export interface EquipmentDetailState extends Viewer {
  item: Equipment;
  schedule: BookingDetail[];
  maintenance: MaintenanceWindow[];
  form?: BookingFormState;
}

function maintenanceSection(item: Equipment, windows: MaintenanceWindow[]): SafeHtml {
  if (windows.length === 0) return html``;
  return html`<section aria-labelledby="maintenance-heading">
        <h2 id="maintenance-heading">Maintenance</h2>
        <table>
          <caption class="visually-hidden">Planned maintenance for ${item.name}</caption>
          <thead><tr><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Reason</th></tr></thead>
          <tbody>${windows.map((w) => html`<tr><td>${dateTimeCell(w.startsAt)}</td><td>${dateTimeCell(w.endsAt)}</td><td>${w.reason || "-"}</td></tr>`)}</tbody>
        </table>
      </section>`;
}

export function equipmentDetailPage(state: EquipmentDetailState): SafeHtml {
  const { item, schedule, maintenance, form = {} } = state;
  const { values = {}, errors = {} } = form;
  return layout({
    title: item.name,
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/equipment",
    body: html`
      <dl class="details">
        <dt>Category</dt><dd>${item.category}</dd>
        <dt>Location</dt><dd>${item.location || "Not specified"}</dd>
        <dt>Status</dt><dd>${statusBadge(item.status)}</dd>
        ${item.description ? html`<dt>Description</dt><dd>${item.description}</dd>` : ""}
      </dl>

      <section aria-labelledby="schedule-heading">
        <h2 id="schedule-heading">Upcoming bookings</h2>
        ${schedule.length === 0
          ? emptyState("Nothing booked yet.")
          : html`<table>
              <caption class="visually-hidden">Upcoming bookings for ${item.name}</caption>
              <thead><tr><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Booked by</th></tr></thead>
              <tbody>${schedule.map((b) => html`<tr><td>${dateTimeCell(b.startsAt)}</td><td>${dateTimeCell(b.endsAt)}</td><td>${bookedBy(b, state.user)}</td></tr>`)}</tbody>
            </table>`}
      </section>

      ${maintenanceSection(item, maintenance)}

      <section aria-labelledby="book-heading" id="book">
        <h2 id="book-heading">Book this equipment</h2>
        ${item.status !== "active"
          ? html`<p>This equipment is retired and cannot be booked.</p>`
          : html`<form method="post" action="/bookings" novalidate class="card">
              ${errorSummary(form.message, errors)}
              ${csrfInput(state.csrfToken)}
              <input type="hidden" name="equipmentId" value="${item.id}">
              ${field({ name: "startsAt", label: "Start (UTC)", type: "datetime-local", value: values.startsAt, error: errors.startsAt, required: true, step: 1800, hint: "Times are in UTC, on the half hour." })}
              ${field({ name: "endsAt", label: "End (UTC)", type: "datetime-local", value: values.endsAt, error: errors.endsAt, required: true, step: 1800 })}
              ${textarea({ name: "note", label: "Note (optional)", value: values.note, error: errors.note, rows: 2 })}
              <button type="submit">Book</button>
            </form>`}
      </section>`,
  });
}

export interface EquipmentFormState extends Viewer {
  item?: Equipment;
  values?: Record<string, string>;
  errors?: FormErrors;
  message?: string;
}

export function equipmentFormPage(state: EquipmentFormState): SafeHtml {
  const { item, errors = {} } = state;
  const values = state.values ?? {
    name: item?.name ?? "",
    category: item?.category ?? "",
    location: item?.location ?? "",
    description: item?.description ?? "",
  };
  const action = item ? `/admin/equipment/${item.id}` : "/admin/equipment";
  return layout({
    title: item ? `Edit ${item.name}` : "Add equipment",
    user: state.user,
    csrfToken: state.csrfToken,
    current: "/admin/equipment",
    body: html`<form method="post" action="${action}" novalidate class="card">
      ${errorSummary(state.message, errors)}
      ${csrfInput(state.csrfToken)}
      ${field({ name: "name", label: "Name", value: values.name, error: errors.name, required: true })}
      ${field({ name: "category", label: "Category", value: values.category, error: errors.category, required: true })}
      ${field({ name: "location", label: "Location", value: values.location, error: errors.location })}
      ${textarea({ name: "description", label: "Description", value: values.description, error: errors.description, rows: 4 })}
      <button type="submit">${item ? "Save changes" : "Add equipment"}</button>
      <a href="/admin/equipment">Cancel</a>
    </form>`,
  });
}

export interface AdminEquipmentState extends Viewer {
  items: Equipment[];
}

export function adminEquipmentPage(state: AdminEquipmentState): SafeHtml {
  return layout({
    title: "Manage equipment",
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/admin/equipment",
    body: html`
      <p><a href="/admin/equipment/new" class="button">Add equipment</a></p>
      ${state.items.length === 0
        ? emptyState("No equipment has been added yet.")
        : html`<table>
            <caption class="visually-hidden">All equipment</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>
              ${state.items.map(
                (item) => html`<tr>
                  <th scope="row"><a href="/equipment/${item.id}">${item.name}</a></th>
                  <td>${item.category}</td>
                  <td>${statusBadge(item.status)}</td>
                  <td class="actions">
                    <a href="/admin/equipment/${item.id}/edit">Edit<span class="visually-hidden"> ${item.name}</span></a>
                    <form method="post" action="/admin/equipment/${item.id}/${item.status === "active" ? "retire" : "restore"}" class="inline">
                      ${csrfInput(state.csrfToken)}
                      <button type="submit" class="link-button">${item.status === "active" ? "Retire" : "Restore"}<span class="visually-hidden"> ${item.name}</span></button>
                    </form>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table>`}`,
  });
}

