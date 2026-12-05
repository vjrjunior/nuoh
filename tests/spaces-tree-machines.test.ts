import { beforeEach, describe, expect, test } from "bun:test";
import { find, makeCx, type Node, own, texts } from "./app-mocks";
import { app, click, pathTo, reset, setup, space } from "./spaces-tree-harness";

beforeEach(reset);

const drawn = (view: { render(): Node }, key: string) => pathTo(view.render(), key)?.at(-1) as Node | undefined;

function withVps(machine: Record<string, unknown>, layout = "ready") {
  const view = setup();
  app.spaces = [...app.spaces, space("r1", { name: "api", machine: "vps" })];
  app.machines = [{ name: null, layout: "ready" }, { name: "vps", layout }];
  (view as unknown as { core: unknown }).core = [{ name: "vps", target: "me@vps", ...machine }];
  return view;
}

describe("spaces by machine", () => {
  test("without another machine the tree is as it was, with no heads", () => {
    const view = setup();
    expect(drawn(view, "machine-local")).toBeUndefined();
  });

  test("with another machine, this computer's tree sits under its head and the other's spaces under theirs", () => {
    const view = withVps({ state: "connected" });
    expect(texts(drawn(view, "machine-local") as Node)).toContain("This computer");
    expect(texts(drawn(view, "machine-vps") as Node)).toContain("vps");
    expect(drawn(view, "remote-r1")).toBeDefined();
    click(view, "remote-r1");
    expect(app.runs).toContainEqual(["space.select", { id: "r1" }]);
  });

  test("a folded machine is remembered and hides its spaces", () => {
    const view = withVps({ state: "connected" });
    click(view, "machine-vps");
    expect(app.shared["spaces.machines.folded"]).toEqual(["vps"]);
    expect(drawn(view, "remote-r1")).toBeUndefined();
  });

  test("a machine that needs a login says so and offers its command with Copy", () => {
    const view = withVps({ state: "needs_login" });
    expect(texts(drawn(view, "machine-vps") as Node)).toContain("needs login");
    expect(texts(drawn(view, "login-vps") as Node)).toEqual(["hc machine login vps", "Copy"]);
    const copied = makeCx();
    const button = find(drawn(view, "login-vps") as Node, (node) => node.key === "login-vps-copy") as Node;
    button.handlers.click?.[0]?.({}, copied);
    expect(copied.clipboard).toEqual(["hc machine login vps"]);
  });

  test("a rebuilt machine offers Connect, which forgets and adds it again", async () => {
    const view = withVps({ state: "unreachable", why: 'a different core answers there ("abc")', via: false });
    expect(texts(drawn(view, "machine-vps") as Node)).toContain("Connect");
    const spawned: Promise<unknown>[] = [];
    const run = makeCx({ spawn: (body: (cx: unknown) => Promise<unknown>) => spawned.push(body(run)) });
    (view as unknown as { reconnect(group: unknown, cx: unknown): void }).reconnect((view as unknown as { machineGroups(): { name: string }[] }).machineGroups()[1], run);
    await Promise.all(spawned);
    expect(app.hcCalls.filter((args) => args[1] !== "ls")).toEqual([
      ["machine", "rm", "vps", "--json"],
      ["machine", "add", "me@vps", "--name", "vps", "--json"],
    ]);
  });

  test("a failed Connect shows why on the button", async () => {
    app.hcFails.add("add");
    const view = withVps({ state: "unreachable", why: 'a different core answers there ("abc")' });
    const spawned: Promise<unknown>[] = [];
    const run = makeCx({ spawn: (body: (cx: unknown) => Promise<unknown>) => spawned.push(body(run)) });
    (view as unknown as { reconnect(group: unknown, cx: unknown): void }).reconnect((view as unknown as { machineGroups(): { name: string }[] }).machineGroups()[1], run);
    await Promise.all(spawned);
    expect(own(drawn(view, "machine-vps-connect") as Node, "tooltip")).toEqual([["no add"]]);
  });

  test("a machine whose agents stop on disconnect shows a warning that opens the fix", () => {
    const view = withVps({ state: "connected", keeps_running_after_logout: false });
    click(view, "machine-vps-warn");
    expect(app.overlays).toEqual([{ mod: "machine-add", kind: "dialog", width: 560 }]);
  });

  test("an empty machine still loading says so, and a ready one offers a space there", () => {
    let view = withVps({ state: "connected" }, "loading");
    app.spaces = app.spaces.filter((one) => one.id !== "r1");
    expect(texts(drawn(view, "loading-vps") as Node)).toEqual(["Loading…"]);
    view = withVps({ state: "connected" });
    app.spaces = app.spaces.filter((one) => one.id !== "r1");
    click(view, "there-vps");
    expect(app.runs).toContainEqual(["space.new", { machine: "vps" }]);
  });

  test("colors of spaces Herdr hasn't listed yet stay while a machine loads", () => {
    app.shared["space.colors"] = { gone: "ansi3" };
    const view = withVps({ state: "connected" }, "loading");
    view.render();
    expect((app.shared["space.colors"] as Record<string, string>).gone).toBe("ansi3");
    app.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
    view.render();
    expect((app.shared["space.colors"] as Record<string, string>).gone).toBeUndefined();
  });
});

describe("space marks", () => {
  test("Color draws a dot in the space's color instead of its letter", () => {
    app.options = { space_marks: "color" };
    const view = setup();
    expect(texts(drawn(view, "head-x") as Node)).not.toContain("X");
    app.options = { space_marks: "letter" };
    expect(texts(drawn(view, "head-x") as Node)).toContain("X");
  });

  test("a name that starts with an emoji shows the emoji as its mark, and the name without it", () => {
    const view = setup();
    app.spaces = [space("x", { name: "🚀 launch", active: true })];
    const row = drawn(view, "head-x") as Node;
    expect(texts(row)).toContain("🚀");
    expect(texts(row)).toContain("launch");
    expect(texts(row)).not.toContain("🚀 launch");
  });
});

describe("a space's color", () => {
  test("the menu carries the space's color for its Color… item", () => {
    app.shared["space.colors"] = { x: "ansi4" };
    const view = setup();
    view.render();
    const path = pathTo(view.render(), "head-x") as Node[];
    for (const node of path) node.handlers["down:right"]?.[0]?.({}, makeCx());
    const menu = app.overlays.find((spec) => spec.mod === "menu");
    expect(menu?.props.color).toEqual({ space: "x", color: "ansi4" });
    expect(menu?.height).toBe(292);
  });
});
