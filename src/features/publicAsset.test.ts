// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

function setDocument(assets?: Record<string, [string, string]>) {
  vi.stubGlobal("document", {
    getElementById: (id: string) =>
      id === "visionops-assets" && assets
        ? { textContent: JSON.stringify(assets) }
        : null,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("keeps the Vite public base path when the document has no embedded assets", async () => {
  setDocument();
  const { publicAsset, standalone } = await import("./publicAsset");
  expect(standalone).toBe(false);
  expect(publicAsset("demo/photo.png")).toBe(
    `${import.meta.env.BASE_URL}demo/photo.png`,
  );
});

it("reuses a blob URL with the original MIME type and binary bytes", async () => {
  setDocument({ "demo/photo.png": ["image/png", "AP+Afw=="] });
  const { publicAsset, standalone } = await import("./publicAsset");
  expect(standalone).toBe(true);
  const url = publicAsset("demo/photo.png");
  try {
    expect(url).toMatch(/^blob:/);
    expect(publicAsset("demo/photo.png")).toBe(url);
    const response = await fetch(url);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([0, 255, 128, 127]),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
});

it("preserves UTF-8 Chinese text in embedded JSON", async () => {
  const report = { title: "设备铭牌与仪表", note: "请补光后拍清型号" };
  const bytes = new TextEncoder().encode(JSON.stringify(report));
  setDocument({
    "demo/sources.json": [
      "application/json",
      btoa(String.fromCharCode(...bytes)),
    ],
  });
  const { publicAsset } = await import("./publicAsset");
  const url = publicAsset("demo/sources.json");
  try {
    const response = await fetch(url);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual(report);
  } finally {
    URL.revokeObjectURL(url);
  }
});

it("reports missing embedded files without falling back to a local path", async () => {
  setDocument({});
  const { publicAsset } = await import("./publicAsset");
  expect(() => publicAsset("demo/missing.png")).toThrow(/离线文件缺少资源/);
});

it("refuses all draft operations without opening IndexedDB in standalone mode", async () => {
  setDocument({});
  const open = vi.fn(() => {
    throw new Error("Unexpected IndexedDB access");
  });
  vi.stubGlobal("indexedDB", { open });
  const drafts = await import("./photoDraft");
  const draft = {
    photos: [{ unreadableName: "A01.jpg" }],
    selectedIndex: 0,
  };
  for (const operation of [
    drafts.getDraftInfo,
    drafts.getPhotoDraft,
    () => drafts.savePhotoDraft(draft),
    drafts.deletePhotoDraft,
  ]) {
    await expect(operation()).rejects.toThrow(/storage is unavailable/);
  }
  expect(open).not.toHaveBeenCalled();
});
