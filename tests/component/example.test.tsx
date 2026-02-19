/**
 * Example component test (jsdom environment via the "component" vitest project).
 * Use React Testing Library for rendering and assertions.
 *
 * This file exists as a structural placeholder.
 * Add real tests below as coverage is expanded per the test plan.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function Hello({ name }: { name: string }) {
  return <p>Hello {name}</p>;
}

describe("Hello (placeholder component)", () => {
  it("renders the name", () => {
    render(<Hello name="World" />);
    expect(screen.getByText("Hello World")).toBeInTheDocument();
  });
});
