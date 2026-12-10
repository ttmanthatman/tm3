import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import Fastify from "fastify";
import { registerYouTubeRoutes } from "./youtube.js";

test("YouTube media validates the ID and requires authentication before fetching", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  const id = "jNQXAC9IVRw";
  const authorized = { authorization: "Bearer test" };
  const thumbnail = t.mock.fn(async (_id: string) => Buffer.from("jpeg"));
  const contentType = 'video/mp4; codecs="avc1.4D401E, mp4a.40.2"';
  const openVideo = t.mock.fn(async (_id: string) => ({
    stream: Readable.from([Buffer.from("video"), Buffer.from("audio")]),
    contentType
  }));
  registerYouTubeRoutes(app, {
    requireMediaAuth: async (request, reply) => {
      if (request.headers.authorization !== authorized.authorization) await reply.code(401).send();
    },
    thumbnail,
    openVideo
  });

  for (const resource of ["thumbnail", "video"]) {
    assert.equal((await app.inject(`/api/youtube/${id}/${resource}`)).statusCode, 401);
    assert.equal((await app.inject({ url: `/api/youtube/not-an-id/${resource}`, headers: authorized })).statusCode, 400);
  }
  assert.equal(thumbnail.mock.callCount(), 0);
  assert.equal(openVideo.mock.callCount(), 0);

  const image = await app.inject({ url: `/api/youtube/${id}/thumbnail`, headers: authorized });
  assert.equal(image.statusCode, 200);
  assert.equal(image.headers["content-type"], "image/jpeg");
  assert.equal(image.body, "jpeg");

  const video = await app.inject({ url: `/api/youtube/${id}/video`, headers: authorized });
  assert.equal(video.statusCode, 200);
  assert.equal(video.headers["content-type"], contentType);
  assert.equal(video.headers["cache-control"], "private, no-store");
  assert.equal(video.body, "videoaudio");
  assert.equal(openVideo.mock.calls[0].arguments[0], id);

  openVideo.mock.mockImplementationOnce(async () => { throw new Error("upstream error"); });
  const error = await app.inject({ url: `/api/youtube/${id}/video`, headers: authorized });
  assert.equal(error.statusCode, 502);
  assert.deepEqual(error.json(), { message: "YouTube 视频暂时无法播放" });
});
