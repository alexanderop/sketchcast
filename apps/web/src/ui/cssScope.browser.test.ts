// The CSS recipe of the Effect UI components, checked in Chromium: a root carries `data-c="Name"`
// and its stylesheet is `@scope ([data-c="Name"]) to (:scope [data-c] > *) { ... }`. The rules
// reach the component's own elements and a child component's root, and nothing inside the child.
import { describe, expect, it } from "vite-plus/test";

const SCOPE = (name: string) => `@scope ([data-c="${name}"]) to (:scope [data-c] > *)`;

const PARENT_CSS = `
${SCOPE("Parent")} {
  :scope { display: grid; padding: 3px; }
  h1 { color: rgb(255, 0, 0); }
  .label { font-size: 21px; }
  > [data-c="Child"] { margin-left: 7px; padding: 9px; }
  .pulse { animation: parent-pulse 1s infinite; }
  .borrowed { animation: inner-pulse 1s infinite; }
}
@keyframes parent-pulse { to { opacity: 0.5; } }
${SCOPE("Inner")} {
  .pulse { animation: inner-pulse 1s infinite; }
  @keyframes inner-pulse { to { opacity: 0.5; } }
}
`;

const CHILD_CSS = `
${SCOPE("Child")} {
  :scope { padding: 2px; }
  h1 { font-size: 13px; }
}
`;

const HTML = `
<section data-c="Parent">
  <h1 id="parent-title">Parent</h1>
  <span class="label" id="parent-label">label</span>
  <span class="pulse" id="parent-pulse">pulse</span>
  <span class="borrowed" id="borrowed-pulse">pulse</span>
  <article data-c="Child" id="child">
    <h1 id="child-title">Child</h1>
    <span class="label" id="child-label">label</span>
    <section data-c="Parent" id="nested">
      <h1 id="nested-title">Nested parent</h1>
    </section>
  </article>
</section>
<div data-c="Inner"><span class="pulse" id="inner-pulse">pulse</span></div>
`;

// Builds the page for one test and removes it again, pass or fail.
const page = () => {
  const style = document.createElement("style");
  style.textContent = PARENT_CSS + CHILD_CSS;
  const root = document.createElement("div");
  root.innerHTML = HTML;
  document.head.append(style);
  document.body.append(root);
  const css = (id: string) => getComputedStyle(document.getElementById(id)!);
  return {
    css,
    animations: (id: string) => document.getElementById(id)!.getAnimations().length,
    [Symbol.dispose]() {
      style.remove();
      root.remove();
    },
  };
};

describe("@scope with a lower boundary at the next component", () => {
  it("styles the component's own elements, bare selectors included", () => {
    using p = page();
    expect(p.css("parent-title").color).toBe("rgb(255, 0, 0)");
    expect(p.css("parent-label").fontSize).toBe("21px");
  });

  it("does not reach inside a child component", () => {
    using p = page();
    expect(p.css("child-title").color).not.toBe("rgb(255, 0, 0)");
    expect(p.css("child-label").fontSize).not.toBe("21px");
    expect(p.css("child-title").fontSize).toBe("13px");
  });

  it("reaches a child's root, so the parent can place it", () => {
    using p = page();
    expect(p.css("child").marginLeft).toBe("7px");
  });

  it("lets the child's own :scope rule win over the parent's for the same property", () => {
    using p = page();
    // Same specificity; the nearer scope root wins.
    expect(p.css("child").paddingTop).toBe("2px");
  });

  it("styles a component nested inside a child again from its own root", () => {
    using p = page();
    expect(p.css("nested").display).toBe("grid");
    expect(p.css("nested-title").color).toBe("rgb(255, 0, 0)");
  });

  it("finds keyframes declared outside the scope", () => {
    using p = page();
    expect(p.animations("parent-pulse")).toBe(1);
  });

  it("finds keyframes declared inside a scope, from any scope: names are document-wide", () => {
    using p = page();
    expect(p.animations("inner-pulse")).toBe(1);
    expect(p.animations("borrowed-pulse")).toBe(1);
  });
});
