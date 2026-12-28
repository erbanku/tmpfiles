import { expect, it } from "vitest";
import { mediaType } from "./media";
import { byteRange, fileUrls } from "../../worker/http";
import { utcSecond } from "../../worker/lifetime";
import { anonymousName } from "./name";

import { objectKey, randomId } from "../../worker/store";
it("keeps random links independent of storage and lifetime", () => {
  const id = randomId();
  expect(id).toMatch(/^[0-9a-f]{16}$/);
  expect(fileUrls("", { id, name: "a.pdf" })).toMatchObject({
    download: `/d/${id}.pdf`,
    short_download: `/d/${id}`,
  });
  expect(fileUrls("", { id, name: "README" }).download).toBe(`/d/${id}`);
  expect(objectKey(id,"a.pdf",1798267481664)).toBe("2026/12/26/"+id+"_a.pdf");
  expect(utcSecond("20261226", "064441")).toBe(1798267481);
  expect(utcSecond("20260230", "121212")).toBeNull();
});
it("anonymizes names independently without changing extensions", async () => {
  expect(await anonymousName("private.tar.GZ")).toMatch(/^[a-f0-9]{16}\.tar\.GZ$/);
  const first = await anonymousName("confidential.plan.PDF");
  expect(first).toMatch(/^[a-f0-9]{16}\.PDF$/);
  expect(await anonymousName("confidential.plan.PDF")).not.toBe(first);
  expect(await anonymousName(".env")).toMatch(/^[a-f0-9]{16}$/);
});

it("groups files strictly over 500 MB under the large storage prefix", () => {
  const date = Date.UTC(2026, 11, 26);
  expect(objectKey("1234", "demo.bin", date, "web", 500_000_000)).toBe("2026/12/26/1234_demo.bin");
  expect(objectKey("1234", "demo.bin", date, "web", 500_000_001)).toBe("large/2026/12/26/1234_demo.bin");
  expect(objectKey("1234", "demo.bin", date, "sharex", 500_000_001)).toBe("large/ShareX/2026/12/26/1234_demo.bin");
});

it("supports bounded, open and suffix ranges for playback", () => {
  expect(byteRange("bytes=0-1", 10)).toEqual({ offset: 0, length: 2 });
  expect(byteRange("bytes=6-", 10)).toEqual({ offset: 6, length: 4 });
  expect(byteRange("bytes=-3", 10)).toEqual({ offset: 7, length: 3 });
  expect(byteRange("bytes=8-30", 10)).toEqual({ offset: 8, length: 2 });
  expect(byteRange("bytes=10-", 10)).toBeNull();
  expect(byteRange("bytes=-0", 10)).toBeNull();
  expect(byteRange("bytes=0-1,4-5", 10)).toBeUndefined();
});

it("recognizes media from upload metadata or stored filenames", () => {
  expect(mediaType("clip.MP4", "application/octet-stream")).toBe("video/mp4");
  expect(mediaType("song.mp3", "")).toBe("audio/mpeg");
  expect(mediaType("recording.webm", "audio/webm")).toBe("audio/webm");
  expect(mediaType("note.txt", "text/plain")).toBeUndefined();
});
