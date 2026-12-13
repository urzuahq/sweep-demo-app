import type { BookingDetail, User } from "../../types.js";
import { html, raw, type SafeHtml } from "../../util/html.js";
import { csrfInput, dateTimeCell, emptyState, statusBadge } from "../components.js";
import { layout } from "../layout.js";

const NOTE_PREVIEW_LENGTH = 60;

function notePreview(note: string): string {
  if (!note) return "-";
  return note.length > NOTE_PREVIEW_LENGTH ? `${note.slice(0, NOTE_PREVIEW_LENGTH)}…` : note;
}

export interface BookingsPageState {
  user: User;
  csrfToken: string;
  notice?: string;
  bookings: BookingDetail[];
  scope: "upcoming" | "all";
  now: Date;
}

export function myBookingsPage(state: BookingsPageState): SafeHtml {
  const { bookings, scope, now } = state;
  return layout({
    title: "My bookings",
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/bookings",
    body: html`
      <p>
        ${scope === "upcoming" ? html`Showing upcoming bookings. <a href="/bookings?scope=all">Show all</a>` : html`Showing all bookings. <a href="/bookings">Show upcoming only</a>`}
      </p>
      ${bookings.length === 0
        ? emptyState("You have no bookings. Pick something from the equipment list to get started.")
        : html`<table>
            <caption class="visually-hidden">Your bookings</caption>
            <thead><tr><th scope="col">Equipment</th><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Note</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>
              ${bookings.map((b) => {
                const cancellable = b.status === "confirmed" && new Date(b.startsAt) > now;
                return html`<tr>
                  <th scope="row"><a href="/equipment/${b.equipmentId}">${b.equipmentName}</a></th>
                  <td>${dateTimeCell(b.startsAt)}</td>
                  <td>${dateTimeCell(b.endsAt)}</td>
                  <td>${raw(notePreview(b.note).replace(/\r?\n/g, "<br>"))}</td>
                  <td>${statusBadge(b.status)}</td>
                  <td>${cancellable
                    ? html`<form method="post" action="/bookings/${b.id}/cancel" class="inline">
                        ${csrfInput(state.csrfToken)}
                        <button type="submit" class="link-button">Cancel<span class="visually-hidden"> booking for ${b.equipmentName}</span></button>
                      </form>`
                    : ""}</td>
                </tr>`;
              })}
            </tbody>
          </table>`}`,
  });
}

export interface AllBookingsState {
  user: User;
  csrfToken: string;
  notice?: string;
  bookings: BookingDetail[];
  scope: "upcoming" | "all";
  now: Date;
}

export function allBookingsPage(state: AllBookingsState): SafeHtml {
  const { bookings, scope, now } = state;
  return layout({
    title: "All bookings",
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/admin/bookings",
    body: html`
      <p>
        ${scope === "upcoming" ? html`<a href="/admin/bookings?scope=all">Include past and cancelled</a>` : html`<a href="/admin/bookings">Upcoming only</a>`}
      </p>
      ${bookings.length === 0
        ? emptyState("There are no bookings to show.")
        : html`<table>
            <caption class="visually-hidden">Bookings across the team</caption>
            <thead><tr><th scope="col">Equipment</th><th scope="col">Booked by</th><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>
              ${bookings.map((b) => html`<tr>
                <th scope="row">${b.equipmentName}</th>
                <td>${b.userName}</td>
                <td>${dateTimeCell(b.startsAt)}</td>
                <td>${dateTimeCell(b.endsAt)}</td>
                <td>${statusBadge(b.status)}</td>
                <td>${b.status === "confirmed" && new Date(b.startsAt) > now
                  ? html`<form method="post" action="/bookings/${b.id}/cancel" class="inline">
                      ${csrfInput(state.csrfToken)}
                      <input type="hidden" name="returnTo" value="/admin/bookings">
                      <button type="submit" class="link-button">Cancel<span class="visually-hidden"> booking for ${b.equipmentName}</span></button>
                    </form>`
                  : ""}</td>
              </tr>`)}
            </tbody>
          </table>`}`,
  });
}
