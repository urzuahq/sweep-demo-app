import { COLLECT_EARLY_MINUTES } from "../../services/bookings.js";
import type { BookingDetail, User } from "../../types.js";
import { html, type SafeHtml } from "../../util/html.js";
import { csrfInput, dateTimeCell, emptyState, statusBadge } from "../components.js";
import { layout } from "../layout.js";

function canCollect(b: BookingDetail, now: Date): boolean {
  const opens = new Date(b.startsAt).getTime() - COLLECT_EARLY_MINUTES * 60_000;
  return b.status === "confirmed" && !b.collectedAt && now.getTime() >= opens && now < new Date(b.endsAt);
}

function isOverdue(b: BookingDetail, now: Date): boolean {
  return Boolean(b.collectedAt) && !b.returnedAt && new Date(b.endsAt) <= now;
}

function handover(b: BookingDetail, now: Date): SafeHtml {
  if (isOverdue(b, now)) return html` <span class="badge badge-overdue">overdue</span>`;
  if (b.returnedAt) return html` <span class="badge">returned</span>`;
  if (b.collectedAt) return html` <span class="badge">collected</span>`;
  return html``;
}

function returnLink(label: string, b: BookingDetail, returnTo?: string): SafeHtml {
  const href = returnTo ? `/bookings/${b.id}/return?returnTo=${encodeURIComponent(returnTo)}` : `/bookings/${b.id}/return`;
  return html`<a href="${href}">${label}<span class="visually-hidden"> ${b.equipmentName}</span></a>`;
}

function actionForm(action: string, label: string, b: BookingDetail, csrfToken: string, returnTo?: string): SafeHtml {
  return html`<form method="post" action="/bookings/${b.id}/${action}" class="inline">
    ${csrfInput(csrfToken)}
    ${returnTo ? html`<input type="hidden" name="returnTo" value="${returnTo}">` : ""}
    <button type="submit" class="link-button">${label}<span class="visually-hidden"> ${b.equipmentName}</span></button>
  </form>`;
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
            <thead><tr><th scope="col">Equipment</th><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>
              ${bookings.map((b) => {
                const cancellable = b.status === "confirmed" && !b.collectedAt && new Date(b.startsAt) > now;
                return html`<tr>
                  <th scope="row"><a href="/equipment/${b.equipmentId}">${b.equipmentName}</a></th>
                  <td>${dateTimeCell(b.startsAt)}</td>
                  <td>${dateTimeCell(b.endsAt)}</td>
                  <td>${statusBadge(b.status)}${handover(b, now)}</td>
                  <td class="actions">${canCollect(b, now) ? actionForm("collect", "Collect", b, state.csrfToken) : ""}
                    ${b.collectedAt && !b.returnedAt ? returnLink("Return", b) : ""}
                    ${cancellable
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
                <td>${statusBadge(b.status)}${handover(b, now)}</td>
                <td class="actions">${b.collectedAt && !b.returnedAt ? returnLink("Mark returned", b, "/admin/bookings") : ""}
                  ${b.status === "confirmed" && !b.collectedAt && new Date(b.startsAt) > now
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
