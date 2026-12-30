import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ReminderStatusBadge } from "@/components/late-territory/reminder-status-badge";

describe("ReminderStatusBadge", () => {
  it("donne la date d'un rappel récent", () => {
    render(<ReminderStatusBadge lastReminder="2026-12-20" isRecent={true} />);
    expect(screen.getByText("Rappelé le 20 déc. 2026")).toBeInTheDocument();
  });

  it("propose de relancer quand le rappel est ancien", () => {
    render(<ReminderStatusBadge lastReminder="2026-12-01" isRecent={false} />);
    expect(
      screen.getByText("À relancer · rappelé le 01 déc. 2026")
    ).toBeInTheDocument();
  });

  it("signale l'absence de rappel", () => {
    render(<ReminderStatusBadge lastReminder={null} isRecent={false} />);
    expect(screen.getByText("Pas de rappel")).toBeInTheDocument();
  });
});
