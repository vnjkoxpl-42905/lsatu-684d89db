import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MessageFaces } from "./ObservatoryWidgets";

const unread = [
  {
    id: "t1", name: "Celia Moreno", initial: "C", snippet: "Can we move Friday to 5?",
    timeLabel: "9:12 am", receivedAt: "2026-11-18T09:12:00", hasAttachments: false,
    route: "/inbox/t1",
  },
];

describe("MessageFaces", () => {
  it("shows a face, preview and time for each unread thread", () => {
    const onOpen = vi.fn();
    render(<MessageFaces unread={{ state: "ready", total: 1, rows: unread }} onOpen={onOpen} />);
    const list = screen.getByRole("list", { name: "Unread message previews" });
    fireEvent.click(within(list).getByRole("button", { name: /Celia Moreno.*Can we move Friday to 5\?.*9:12 am/ }));
    expect(onOpen).toHaveBeenCalledWith("/inbox/t1");
  });

  it("never shows an empty inbox while loading or failed", () => {
    const { rerender } = render(<MessageFaces unread={{ state: "loading", total: null, rows: [] }} onOpen={vi.fn()} />);
    expect(screen.queryByText("No unread conversations.")).toBeNull();
    rerender(<MessageFaces unread={{ state: "error", total: null, rows: [] }} onOpen={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Messages could not be checked.");
  });
});
