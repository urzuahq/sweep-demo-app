import { describe, expect, it } from "vitest";
import { escapeHtml, html, raw } from "../../src/util/html.js";

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;");
  });
});

describe("html template", () => {
  it("escapes interpolated strings", () => {
    expect(html`<p>${"<script>"}</p>`.value).toBe("<p>&lt;script&gt;</p>");
  });

  it("does not double-escape nested templates", () => {
    const inner = html`<b>${"a&b"}</b>`;
    expect(html`<p>${inner}</p>`.value).toBe("<p><b>a&amp;b</b></p>");
  });

  it("renders arrays and skips empty values", () => {
    expect(html`<ul>${[1, 2].map((n) => html`<li>${n}</li>`)}${null}${false}${undefined}</ul>`.value).toBe(
      "<ul><li>1</li><li>2</li></ul>",
    );
  });

  it("passes raw values through", () => {
    expect(html`${raw("<hr>")}`.value).toBe("<hr>");
  });
});
