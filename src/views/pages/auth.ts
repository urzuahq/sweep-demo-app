import { errorSummary, field, type FormErrors } from "../components.js";
import { html, type SafeHtml } from "../../util/html.js";
import { layout } from "../layout.js";

export interface AuthFormState {
  values?: Record<string, string>;
  errors?: FormErrors;
  message?: string;
  notice?: string;
}

export function loginPage(state: AuthFormState = {}): SafeHtml {
  const { values = {}, errors = {} } = state;
  return layout({
    title: "Sign in",
    user: null,
    current: "/login",
    notice: state.notice,
    body: html`<form method="post" action="/login" novalidate class="card narrow">
      ${errorSummary(state.message, errors)}
      ${field({ name: "email", label: "Email", type: "email", value: values.email, error: errors.email, required: true, autocomplete: "username" })}
      ${field({ name: "password", label: "Password", type: "password", error: errors.password, required: true, autocomplete: "current-password" })}
      <button type="submit">Sign in</button>
      <p>No account yet? <a href="/register">Create one</a>.</p>
    </form>`,
  });
}

export function registerPage(state: AuthFormState = {}): SafeHtml {
  const { values = {}, errors = {} } = state;
  return layout({
    title: "Create account",
    user: null,
    current: "/register",
    body: html`<form method="post" action="/register" novalidate class="card narrow">
      ${errorSummary(state.message, errors)}
      ${field({ name: "name", label: "Full name", value: values.name, error: errors.name, required: true, autocomplete: "name" })}
      ${field({ name: "email", label: "Email", type: "email", value: values.email, error: errors.email, required: true, autocomplete: "email" })}
      ${field({ name: "password", label: "Password", type: "password", error: errors.password, hint: "At least 10 characters.", required: true, autocomplete: "new-password" })}
      <button type="submit">Create account</button>
      <p>Already registered? <a href="/login">Sign in</a>.</p>
    </form>`,
  });
}
