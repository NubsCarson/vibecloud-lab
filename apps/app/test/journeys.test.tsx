import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App.tsx";
import { createVibeCloudStore } from "../src/state/store.ts";
import { createMockApiHarness } from "./fixtures.ts";

describe("VibeCloud v1 UI journeys and spec invariants", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState({}, "", "#home");
  });

  it("enforces RBAC hidden-never-disabled: Developer sees no Meter or Billing nav; Owner sees Provider | Markup | You pay receipt", async () => {
    const devHarness = createMockApiHarness({ role: "Developer" });
    window.history.replaceState({}, "", "#projects");
    const devStore = createVibeCloudStore(devHarness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await devStore.hydrate();
    });

    const { unmount } = render(<App store={devStore} />);
    expect(screen.queryByRole("button", { name: "Billing" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Billing meter" })).toBeNull();

    act(() => {
      devStore.navigate("usage");
    });
    expect(screen.queryByRole("table", { name: "Usage receipt" })).toBeNull();
    unmount();

    const ownerHarness = createMockApiHarness({ role: "Owner" });
    window.history.replaceState({}, "", "#usage");
    const ownerStore = createVibeCloudStore(ownerHarness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await ownerStore.hydrate();
    });

    render(<App store={ownerStore} />);
    expect(screen.getByRole("button", { name: "Billing" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Billing meter" })).toBeTruthy();

    const receipt = screen.getByRole("table", { name: "Usage receipt" });
    expect(within(receipt).getByText("Provider")).toBeTruthy();
    expect(within(receipt).getByText("Markup")).toBeTruthy();
    expect(within(receipt).getByText("You pay")).toBeTruthy();
    expect(within(receipt).getByText("$15.34")).toBeTruthy();
    expect(within(receipt).getByText("$3.06")).toBeTruthy();
    expect(within(receipt).getByText("$18.40")).toBeTruthy();
    expect(within(receipt).getByText("$0.00")).toBeTruthy();
  });

  it("declined auto top-up leaves wallet balance unchanged, turns auto top-up off, and displays Owner/Billing alert", async () => {
    const harness = createMockApiHarness({ role: "Owner" });
    window.history.replaceState({}, "", "#usage");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    const autoSwitch = screen.getByRole("switch", { name: "Auto top-up" });
    expect(autoSwitch.getAttribute("data-state")).toBe("checked");
    expect(harness.getState().billing.wallet.balanceCents).toBe(4500);

    fireEvent.click(screen.getByRole("button", { name: /Simulate Declined Card/i }));

    await waitFor(() => {
      expect(screen.getByText(/Auto top-up was declined/i)).toBeTruthy();
    });
    expect(harness.getState().billing.wallet.balanceCents).toBe(4500);
    expect(screen.getByRole("switch", { name: "Auto top-up" }).getAttribute("data-state")).toBe("unchecked");
  });

  it("failed production deploy leaves live prod v41 untouched and spends its single-use approval", async () => {
    const harness = createMockApiHarness({ role: "Owner" });
    window.history.replaceState({}, "", "#ship");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    expect(screen.getByText("prod v41")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Simulate failed deploy/i }));
    const passkeyBtn = await screen.findByRole("button", { name: /Approve with passkey/i });
    fireEvent.click(passkeyBtn);

    await waitFor(() => {
      expect(screen.getByText(/Simulated deploy failure/i)).toBeTruthy();
    });
    expect(screen.getByText("prod v41")).toBeTruthy();
    expect(harness.getState().deployments.find((d) => d.status === "live")?.version).toBe(41);
    expect(harness.getState().approvals.find((a) => a.id === "apr_prod_42")?.status).toBe("spent");
  });

  it("client #review/:token bare shell opens with zero login, supports pinning a comment and approving", async () => {
    const harness = createMockApiHarness({ authenticated: false });
    window.history.replaceState({}, "", "#review/tidewater-v4");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    expect(screen.queryByRole("complementary", { name: "Workspace navigation" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Harbor Booking" })).toBeTruthy();
    expect(screen.getByText("v4")).toBeTruthy();
    expect(screen.getByText(/New since your last visit/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pin a comment on the prototype" }));
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ines Ortega" } });
    fireEvent.change(screen.getByLabelText("What should change here?"), {
      target: { value: "Show tide time beside each arrival" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));

    await waitFor(() => {
      expect(screen.getByText("Show tide time beside each arrival")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Approve v4" }));
    await waitFor(() => {
      expect(screen.getByText("Approved")).toBeTruthy();
    });
  });

  it("Staff Console sorts organizations lowest-margin-first and Support View logs a Staff entry in Team Activity", async () => {
    const harness = createMockApiHarness({ role: "Owner", isStaff: true });
    window.history.replaceState({}, "", "#admin");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    const table = screen.getByRole("table", { name: "Organizations lowest margin first" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]?.textContent).toContain("Kite Dev");
    expect(rows[1]?.textContent).toContain("Tidewater Studio");

    const supportButtons = within(table).getAllByRole("button", { name: /Support View/i });
    const tidewaterSupportButton = supportButtons[1];
    expect(tidewaterSupportButton).toBeDefined();
    if (tidewaterSupportButton) {
      fireEvent.click(tidewaterSupportButton);
    }

    await waitFor(() => {
      expect(
        harness.getState().activity.some(
          (entry) => entry.actorRole === "Staff" && entry.summary.includes("Tidewater Studio read-only"),
        ),
      ).toBe(true);
    });

    act(() => {
      store.navigate("team", { sub: "activity" });
    });
    await waitFor(() => {
      expect(screen.getByText(/VibeCloud support opened Tidewater Studio read-only/i)).toBeTruthy();
    });
  });

  it("renders Agents ($0 own subscription), Project Settings (Cleaned up savings + 1-click export), Prefs, and Pricing", async () => {
    const harness = createMockApiHarness({ role: "Owner" });
    window.history.replaceState({}, "", "#agents");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    expect(screen.getByText("$0 VibeCloud billing")).toBeTruthy();

    act(() => {
      store.navigate("settings", { sub: "machines" });
    });
    await waitFor(() => {
      expect(screen.getByText(/Saved \$4\.20 this month/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Reap idle containers/i }));
    await waitFor(() => {
      expect(screen.getByText(/Saved \$6\.00 this month/i)).toBeTruthy();
    });

    act(() => {
      store.navigate("prefs");
    });
    await waitFor(() => {
      expect(screen.getByText("Production deploys")).toBeTruthy();
      expect(screen.getAllByText("Always").length).toBeGreaterThanOrEqual(3);
    });

    act(() => {
      store.navigate("pricing");
    });
    await waitFor(() => {
      expect(screen.getByText(/Transparent dollar pricing\. Zero credits\./i)).toBeTruthy();
      expect(screen.getByText("$15")).toBeTruthy();
    });
  });

  it("supports write-only secrets (never reveals value), 1-click Cloudflare Export, deal key redemption, and full paid-balance refund", async () => {
    const harness = createMockApiHarness({ role: "Owner" });
    window.history.replaceState({}, "", "#settings/secrets");
    const store = createVibeCloudStore(harness.api, { autoHydrate: false, enableSse: false });
    await act(async () => {
      await store.hydrate();
    });

    render(<App store={store} />);
    const secretVal = "sk_live_never_show_in_dom_4242";
    fireEvent.change(screen.getByLabelText("Variable name"), { target: { value: "STRIPE_SECRET_KEY" } });
    fireEvent.change(screen.getByLabelText("Value (write-only)"), { target: { value: secretVal } });
    fireEvent.click(screen.getByRole("button", { name: /Add \/ rotate secret/i }));
    const passkeySave = await screen.findByRole("button", { name: /Save encrypted secret/i });
    fireEvent.click(passkeySave);

    await waitFor(() => {
      expect(screen.getByText("STRIPE_SECRET_KEY")).toBeTruthy();
    });
    expect(document.body.textContent).not.toContain(secretVal);

    act(() => {
      store.navigate("settings", { sub: "code" });
    });
    const exportBtn = await screen.findByRole("button", { name: /Export bundle/i });
    fireEvent.click(exportBtn);
    await waitFor(() => {
      expect(screen.getByText("alchemy.run.ts")).toBeTruthy();
      expect(screen.getByText(".env.example")).toBeTruthy();
    });

    act(() => {
      store.navigate("usage");
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Deal key")).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText("Deal key"), { target: { value: "VC-LAUNCH-50" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply key" }));
    await waitFor(() => {
      expect(screen.getByText("VC-LAUNCH-50")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Refund paid balance/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirm refund/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Refund $45.00" }));
    await waitFor(() => {
      expect(harness.getState().billing.wallet.balanceCents).toBe(0);
      expect(harness.getState().billing.autoTopUp.enabled).toBe(false);
    });
  });
});
