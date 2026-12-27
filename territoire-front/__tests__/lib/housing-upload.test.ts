import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatSize,
  MAX_CHUNK,
  MIN_CHUNK,
  remainingTime,
  sendFile,
  vintageOf,
} from "@/lib/housing-upload";
import * as api from "@/lib/housing-data-api";
import { HousingUpload } from "@/models/housing-data";
import { jsonResponse } from "../test-utils";

const SIZE = 2 * MAX_CHUNK + 100;
const FILE = new Blob([new Uint8Array(SIZE)]);
const upload = (received = 0) =>
  ({ id: "e1", fileSize: SIZE, received }) as HousingUpload;

/** Serveur d'essai : garde ce qu'il a reçu ; `answer` peut répondre autre chose. */
function server(
  answer: (size: number, call: number) => Response | Error | null = () => null
) {
  let received = 0;
  const sizes: number[] = [];
  const put = vi
    .spyOn(api, "putHousingChunk")
    .mockImplementation(async (_, position, chunk) => {
      sizes.push(chunk.size);
      const other = answer(chunk.size, sizes.length);
      if (other instanceof Error) throw other;
      if (other) return other;
      expect(position).toBe(received);
      received += chunk.size;
      return jsonResponse(upload(received));
    });
  vi.spyOn(api, "fetchHousingUpload").mockImplementation(async () =>
    upload(received)
  );
  return { sizes, put, start: (value: number) => (received = value) };
}

const send = (from = 0, controller = new AbortController()) => {
  const progress: number[] = [];
  const result = sendFile(upload(from), FILE, controller.signal, (next) =>
    progress.push(next.received)
  );
  return { progress, result, controller };
};

describe("Envoi en morceaux", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("envoie le fichier par morceaux de 5 Mo et dit où il en est", async () => {
    const { sizes } = server();
    const { progress, result } = send();
    expect((await result).received).toBe(SIZE);
    expect(sizes).toEqual([MAX_CHUNK, MAX_CHUNK, 100]);
    expect(progress).toEqual([MAX_CHUNK, 2 * MAX_CHUNK, SIZE]);
  });

  it("reprend là où le serveur s'est arrêté", async () => {
    const { sizes, start } = server();
    start(2 * MAX_CHUNK);
    await send(2 * MAX_CHUNK).result;
    expect(sizes).toEqual([100]);
  });

  it("coupe les morceaux que le serveur web trouve trop gros", async () => {
    const { sizes } = server((size) =>
      size > 1024 * 1024 ? new Response("<html>", { status: 413 }) : null
    );
    expect((await send().result).received).toBe(SIZE);
    expect(Math.max(...sizes.slice(3))).toBeLessThanOrEqual(1024 * 1024);
  });

  it("explique un refus même des plus petits morceaux", async () => {
    const { sizes } = server(() => new Response("", { status: 413 }));
    await expect(send().result).rejects.toThrow(/limite d'envoi/);
    expect(sizes.at(-1)).toBe(MIN_CHUNK);
  });

  it("retente après une coupure ou une panne, puis abandonne", async () => {
    const { sizes } = server((_, call) =>
      call === 1
        ? new TypeError("Failed to fetch")
        : call === 2
          ? new Response("", { status: 502 })
          : null
    );
    const { result } = send();
    await vi.runAllTimersAsync();
    expect((await result).received).toBe(SIZE);
    expect(sizes.slice(0, 3)).toEqual([
      MAX_CHUNK,
      MAX_CHUNK / 2,
      MAX_CHUNK / 4,
    ]);

    vi.restoreAllMocks();
    server(() => new TypeError("Failed to fetch"));
    vi.spyOn(api, "fetchHousingUpload").mockRejectedValue(new Error("coupé"));
    const lost = send().result;
    const failure = expect(lost).rejects.toThrow(/reprenez plus tard/);
    await vi.runAllTimersAsync();
    await failure;
  });

  it("montre le motif d'un fichier refusé sans insister", async () => {
    const { put } = server(() => jsonResponse({ error: "Pas un ZIP" }, 400));
    await expect(send().result).rejects.toThrow("Pas un ZIP");
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("s'arrête à la demande, même pendant une attente", async () => {
    server(() => new TypeError("Failed to fetch"));
    const { result, controller } = send();
    const stopped = expect(result).rejects.toThrow(/pause/);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await stopped;

    const already = new AbortController();
    already.abort();
    await expect(send(0, already).result).rejects.toThrow();
  });
});

describe("Libellés de l'envoi", () => {
  it("lit le millésime dans le nom du fichier de la BDNB", () => {
    expect(vintageOf("open_data_millesime_2026-02-b_dep91_csv.zip")).toBe(
      "2026-02.b"
    );
    expect(vintageOf("base_imb_91.csv.gz")).toBe("");
  });

  it("donne une taille et un temps lisibles", () => {
    expect(formatSize(346841946)).toBe("347 Mo");
    expect(formatSize(1200)).toBe("1 ko");
    expect(remainingTime(100, 1000, 500)).toBeNull();
    expect(remainingTime(0, 5000, 500)).toBeNull();
    expect(remainingTime(100, 5000, 500)).toBe("moins d'une minute");
    expect(remainingTime(100, 60000, 350)).toBe("environ 4 min");
  });
});
