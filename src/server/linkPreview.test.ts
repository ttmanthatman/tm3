import assert from "node:assert/strict";
import test from "node:test";
import { fetchLinkPreview, parseLinkPreview } from "./linkPreview.js";
import { youtubePlaylistId, youtubeVideoId } from "../shared/youtube.js";

test("link previews prefer a likely article hero over header logos and controls", () => {
  const preview = parseLinkPreview(
    `<!doctype html>
      <html>
        <head><title>一篇文章</title></head>
        <body>
          <header><img src="/_nuxt/img/m-header-logo2.png" alt="header logo" style="width:260px"></header>
          <img src="/_nuxt/img/speech-play.png" alt="">
          <main class="article-details"><img src="https://cdn.example.com/media/post/hero.png?w=921" alt=""></main>
          <footer><img src="/footer-logo.png" alt="footer logo"></footer>
        </body>
      </html>`,
    "https://example.com/news/44483/"
  );

  assert.equal(preview.image, "https://cdn.example.com/media/post/hero.png?w=921");
});

test("link previews recognize common lazy-loaded hero image attributes", () => {
  const preview = parseLinkPreview(
    `<html><head><title>Lazy</title></head><body><img src="/logo.png"><img data-src="/article/cover.jpg" class="article-hero" width="1200" height="675"></body></html>`,
    "https://example.com/story"
  );

  assert.equal(preview.image, "https://example.com/article/cover.jpg");
});

test("YouTube thumbnails use the video ID even when metadata is unavailable", async (t) => {
  const id = "M7lc1UVf-VE";
  const original = `https://youtu.be/${id}?t=18`;
  const fetchMetadata = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  assert.deepEqual(await fetchLinkPreview(original), {
    url: original,
    title: "YouTube 视频",
    siteName: "YouTube",
    image: `/api/youtube/${id}/thumbnail`,
    youtubeVideoId: id
  });
  assert.equal(fetchMetadata.mock.callCount(), 1);
  assert.equal(youtubeVideoId(`https://www.youtube.com/shorts/${id}`), id);
  assert.equal(youtubeVideoId(`https://m.youtube.com/watch?v=${id}`), id);
  assert.equal(youtubeVideoId(`https://www.youtube.com.example.org/shorts/${id}`), null);
  assert.equal(youtubeVideoId(`https://youtu.be/${id}/unrelated`), null);
});

test("YouTube playlist shares take precedence over a single video and preserve playlist order", async (t) => {
  const id = "PLQq8ihLjKiJY";
  const url = `https://www.youtube.com/playlist?list=${id}`;
  const entries = [
    { videoId: "SWY1VaeMl_8", title: "全解读" },
    { videoId: "JyzgWEjTPKQ", title: "第 01 封" },
    { videoId: "SWY1VaeMl_8", title: "全解读" }
  ];
  const loadPlaylist = t.mock.fn(async (_id: string) => ({ title: "魔鬼家书分集解说", entries }));
  for (const share of [
    url,
    `${url}&si=sample`,
    `https://m.youtube.com/watch?v=JyzgWEjTPKQ&list=${id}&index=2`,
    `https://youtu.be/JyzgWEjTPKQ?list=${id}`
  ]) {
    assert.deepEqual(await fetchLinkPreview(share, loadPlaylist), {
      url,
      title: "魔鬼家书分集解说",
      siteName: "YouTube",
      youtubePlaylist: { id, entries }
    });
  }
  assert.deepEqual(loadPlaylist.mock.calls.map(({ arguments: args }) => args[0]), [id, id, id, id]);
  assert.equal(youtubePlaylistId(`https://www.youtube.com.example.org/playlist?list=${id}`), null);
  assert.equal(youtubePlaylistId(`https://www.youtube.com/redirect?list=${id}`), null);
  assert.equal(youtubePlaylistId(`https://www.youtube.com:4242/playlist?list=${id}`), null);
  assert.equal(youtubePlaylistId(`${url}%2Fmore`), null);
});
