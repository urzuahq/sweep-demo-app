import type { User } from "../../types.js";
import { html, type SafeHtml } from "../../util/html.js";
import { csrfInput } from "../components.js";
import { layout } from "../layout.js";

export interface UsersPageState {
  user: User;
  csrfToken: string;
  notice?: string;
  users: User[];
  message?: string;
}

export function usersPage(state: UsersPageState): SafeHtml {
  return layout({
    title: "Users",
    user: state.user,
    csrfToken: state.csrfToken,
    notice: state.notice,
    current: "/admin/users",
    body: html`
      ${state.message ? html`<p class="error-summary" role="alert">${state.message}</p>` : ""}
      <table>
        <caption class="visually-hidden">Registered users</caption>
        <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Change role</th></tr></thead>
        <tbody>
          ${state.users.map(
            (u) => html`<tr>
              <th scope="row">${u.name}</th>
              <td>${u.email}</td>
              <td>${u.role}</td>
              <td>
                <form method="post" action="/admin/users/${u.id}/role" class="inline">
                  ${csrfInput(state.csrfToken)}
                  <label class="visually-hidden" for="role-${u.id}">Role for ${u.name}</label>
                  <select id="role-${u.id}" name="role">
                    <option value="member"${u.role === "member" ? html` selected` : ""}>member</option>
                    <option value="admin"${u.role === "admin" ? html` selected` : ""}>admin</option>
                  </select>
                  <button type="submit">Save</button>
                </form>
              </td>
            </tr>`,
          )}
        </tbody>
      </table>`,
  });
}
