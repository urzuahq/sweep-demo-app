import type { User } from "../../types.js";
import { html, type SafeHtml } from "../../util/html.js";
import { layout } from "../layout.js";

export function errorPage(status: number, message: string, user: User | null): SafeHtml {
  return layout({
    title: status === 404 ? "Not found" : "Something went wrong",
    user,
    body: html`<p>${message}</p><p><a href="/">Back to the start</a></p>`,
  });
}
