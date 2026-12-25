import { afterEach, describe, expect, it, vi } from "vitest";
import { enhancePhoto, photoModes } from "./photoProcessing";

const pngHeader = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const jpegHeader = [0xff, 0xd8, 0xff, 0xe0];

function photoFile(header = pngHeader, type = "image/png", name = "demo.png") {
  return new File([Uint8Array.from(header)], name, { type });
}

function imageHarness(width: number, height: number, values: number[][]) {
  const data = new Uint8ClampedArray(
    values.flatMap(([light, alpha = 255]) => [light, light, light, alpha]),
  );
  const bitmap = { width, height, close: vi.fn() };
  const context = {
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ width, height, data })),
    putImageData: vi.fn(),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => context),
    toBlob: vi.fn((callback: BlobCallback, type: string) =>
      callback(new Blob(["encoded"], { type })),
    ),
  };
  vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
  const decode = vi.fn(() => Promise.resolve(bitmap));
  vi.stubGlobal("createImageBitmap", decode);
  return { bitmap, canvas, context, data, decode };
}

afterEach(() => vi.unstubAllGlobals());

describe("enhancePhoto", () => {
  it("lifts shadows while leaving whites and PNG transparency intact", async () => {
    const { bitmap, data, canvas } = imageHarness(4, 1, [
      [30],
      [247],
      [255],
      [20, 0],
    ]);

    const result = await enhancePhoto(photoFile(), "brighten");

    expect(photoModes).toEqual(["auto", "brighten", "sharpen"]);
    expect(data[0]).toBeGreaterThan(55);
    expect(data[4]).toBe(247);
    expect(data[8]).toBe(255);
    expect(Array.from(data.slice(12))).toEqual([20, 20, 20, 0]);
    expect(result.blob.type).toBe("image/png");
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("encodes an enhanced WebP as lossless PNG with its transparency", async () => {
    const { data, decode } = imageHarness(2, 1, [
      [38, 0],
      [45, 128],
    ]);
    const file = new File(["RIFF....WEBP"], "sample.webp");
    const result = await enhancePhoto(file, "auto");
    expect(decode).toHaveBeenCalledWith(
      expect.objectContaining({ type: "image/webp" }),
    );
    expect(result.blob.type).toBe("image/png");
    expect([data[3], data[7]]).toEqual([0, 128]);
  });

  it("adapts automatic lift to the exposure", async () => {
    const dark = imageHarness(2, 1, [[35], [55]]);
    await enhancePhoto(photoFile(), "auto");
    expect(dark.data[0]).toBeGreaterThan(35);
    expect(dark.data[0]).toBeLessThan(65);

    const bright = imageHarness(2, 1, [[195], [245]]);
    await enhancePhoto(photoFile(), "auto");
    expect([bright.data[0], bright.data[4]]).toEqual([195, 245]);
  });

  it("strengthens local contrast gently and ignores fully transparent neighbors", async () => {
    const { data } = imageHarness(3, 3, [
      [90],
      [90],
      [90],
      [90],
      [140],
      [90],
      [90],
      [90],
      [90],
    ]);
    await enhancePhoto(photoFile(), "sharpen");
    expect(data[16]).toBe(154);
    expect(data[0]).toBe(90);

    const cutout = imageHarness(3, 3, [
      [0, 0],
      [0, 0],
      [0, 0],
      [150],
      [150, 128],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    await enhancePhoto(photoFile(), "sharpen");
    expect(Array.from(cutout.data.slice(16, 20))).toEqual([150, 150, 150, 128]);
  });

  it("uses detected JPEG type and resizes the long edge proportionally", async () => {
    const { bitmap, context, canvas, decode } = imageHarness(1, 1, [[30]]);
    bitmap.width = 4000;
    bitmap.height = 3000;

    const result = await enhancePhoto(
      photoFile(jpegHeader, "", "unknown"),
      "auto",
    );

    expect(decode.mock.calls).toEqual([
      [expect.objectContaining({ type: "image/jpeg" })],
    ]);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2048, 1536);
    expect(canvas.toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      "image/jpeg",
      0.92,
    );
    expect(result).toMatchObject({
      originalWidth: 4000,
      originalHeight: 3000,
      width: 2048,
      height: 1536,
    });
  });

  it("rejects misleading extensions, recognizes HEIC and checks the file limit before decoding", async () => {
    const { decode } = imageHarness(1, 1, [[0]]);
    const gif = photoFile([0x47, 0x49, 0x46, 0x38], "image/png");
    const heic = new File(["....ftypheic"], "camera.raw");
    const oversized = new File(
      [new Uint8Array(20 * 1024 * 1024 + 1)],
      "photos.png",
    );

    await expect(enhancePhoto(gif, "auto")).rejects.toThrow(
      "请选择 JPEG、PNG 或 WebP",
    );
    await expect(enhancePhoto(heic, "auto")).rejects.toThrow(
      "暂不支持 HEIC 或 HEIF",
    );
    await expect(enhancePhoto(oversized, "auto")).rejects.toThrow("20 MB");
    expect(decode).not.toHaveBeenCalled();
  });

  it("aborts a running decode and closes a late bitmap", async () => {
    const { bitmap, decode, context } = imageHarness(1, 1, [[30]]);
    let finishDecode: (photo: typeof bitmap) => void = () => {};
    decode.mockReturnValue(
      new Promise((resolve) => {
        finishDecode = resolve;
      }),
    );
    const controller = new AbortController();
    const pending = enhancePhoto(photoFile(), "auto", controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce());

    controller.abort();
    await rejected;
    finishDecode(bitmap);
    await vi.waitFor(() => expect(bitmap.close).toHaveBeenCalledOnce());
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("aborts during encoding and releases the canvas", async () => {
    const { canvas } = imageHarness(1, 1, [[30]]);
    canvas.toBlob.mockImplementation(() => {});
    const controller = new AbortController();
    const pending = enhancePhoto(photoFile(), "auto", controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.waitFor(() => expect(canvas.toBlob).toHaveBeenCalledOnce());

    controller.abort();
    await rejected;
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });
});
