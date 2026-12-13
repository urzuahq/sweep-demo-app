import type { User } from "../types.js";
import { html, type SafeHtml } from "../util/html.js";

export interface PageOptions {
  title: string;
  user: User | null;
  csrfToken?: string;
  notice?: string;
  current?: string;
  body: SafeHtml;
}

const NOTICES: Record<string, string> = {
  booked: "Booking confirmed.",
  cancelled: "Booking cancelled.",
  signedout: "You have been signed out.",
  saved: "Changes saved.",
  created: "Equipment added.",
  retired: "Equipment retired; upcoming bookings were cancelled.",
  restored: "Equipment restored.",
  role: "Role updated.",
  collected: "Marked as collected. Return it by the end of your booking.",
  returned: "Marked as returned.",
};

export function noticeText(code: string | undefined): string | undefined {
  return code ? NOTICES[code] : undefined;
}

function navLink(href: string, label: string, current?: string): SafeHtml {
  const active = current === href;
  return html`<li><a href="${href}"${active ? html` aria-current="page"` : ""}>${label}</a></li>`;
}

function nav(user: User | null, csrfToken: string | undefined, current?: string): SafeHtml {
  if (!user) {
    return html`<ul>
      ${navLink("/login", "Sign in", current)}
      ${navLink("/register", "Create account", current)}
    </ul>`;
  }
  return html`<ul>
    ${navLink("/equipment", "Equipment", current)}
    ${navLink("/bookings", "My bookings", current)}
    ${user.role === "admin"
      ? [
          navLink("/admin/equipment", "Manage equipment", current),
          navLink("/admin/bookings", "All bookings", current),
          navLink("/admin/users", "Users", current),
        ]
      : ""}
    <li>
      <form method="post" action="/logout" class="inline">
        <input type="hidden" name="_csrf" value="${csrfToken ?? ""}">
        <button type="submit" class="link-button">Sign out (${user.name})</button>
      </form>
    </li>
  </ul>`;
}

export function layout(options: PageOptions): SafeHtml {
  const notice = noticeText(options.notice);
  return html`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${options.title} - Gearroom</title>
  <link rel="stylesheet" href="/static/styles.css">
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <a class="brand" href="/">Gearroom</a>
    <nav aria-label="Main">${nav(options.user, options.csrfToken, options.current)}</nav>
  </header>
  <main id="main" tabindex="-1">
    ${notice ? html`<p class="notice" role="status">${notice}</p>` : ""}
    <h1>${options.title}</h1>
    ${options.body}
  </main>
  <footer class="site-footer"><p>Gearroom equipment booking</p></footer>
</body>
</html>`;
}
