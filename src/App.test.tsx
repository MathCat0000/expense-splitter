// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("guest application flow", () => {
  it("opens the seeded dashboard from the landing CTA", async () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "Try as a Guest" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try as a Guest" }));

    expect(await screen.findByText("Shared money, clear decisions.")).toBeInTheDocument();
    expect(screen.getAllByText("Trip to Japan")).toHaveLength(2);
    expect(screen.getByText("Expense timeline")).toBeInTheDocument();
  });

  it("switches theme from the landing page", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
  });

  it("exposes seeded categories in the expense form and activity filter", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Try as a Guest" }));

    const categoryFilter = screen.getByLabelText("Filter by category");
    expect(categoryFilter).toHaveDisplayValue("All categories");
    expect(screen.getByRole("option", { name: "Accommodation" })).toBeInTheDocument();

    fireEvent.change(categoryFilter, { target: { value: "category:accommodation" } });
    expect(screen.getByText("Shinjuku hotel (3 nights)")).toBeInTheDocument();
    expect(screen.queryByText("Sushi Dai at Tsukiji")).not.toBeInTheDocument();

    fireEvent.click((await screen.findAllByRole("button", { name: "Add expense" }))[0]);
    expect(screen.getAllByRole("option", { name: "Accommodation" }).length).toBeGreaterThan(1);
  });

  it("enters the dashboard without retaining landing anchors and prevents self-settlement", async () => {
    window.history.pushState({}, "", "/#how-it-works");
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Try as a Guest" }));

    expect(window.location.hash).toBe("");
    const from = screen.getAllByLabelText("From").find((element) => element.tagName === "SELECT") as HTMLSelectElement;
    const to = screen.getAllByLabelText("To").find((element) => element.tagName === "SELECT") as HTMLSelectElement;
    expect([...to.options].map((option) => option.value)).not.toContain(from.value);
  });

  it("adds a same-currency expense through the modal form", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Try as a Guest" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Add expense" }))[0]);

    fireEvent.change(screen.getAllByLabelText("Description").at(-1)!, { target: { value: "Test dinner" } });
    fireEvent.change(screen.getAllByLabelText("Amount").at(-1)!, { target: { value: "42.50" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add expense" })[1]);

    await waitFor(() => expect(screen.getByText("Test dinner")).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("Expense added");
  });
});
