# Platform rules (check before every post)

Limits change; when a publish fails with a limit error, believe the error and update this file.

## Instagram
- Reels: vertical 9:16, 1080x1920, H.264 + AAC; short ones (10-30 s) tend to reach more people. Cover: a frame or JPG.
- Trial Reels (`--trial manual` or `--trial auto`): shown only to non-followers first and kept off the profile grid.
  `manual` stays a trial until you share it in the Instagram app; `auto` (`SS_PERFORMANCE`) lets Instagram share it to
  followers automatically if it performs well in the first ~72 hours. Needs an eligible public professional account
  (typically 1,000+ followers) and has a daily cap (~5-20/day). Use it to test hooks or formats, not to spam identical videos.
- Caption: max 2,200 characters, **max 5 hashtags** (more are rejected or hurt reach). Put the hook in the first line.
- Carousels: 2-10 images/videos (Meta has started to allow more; keep 10 until the docs say otherwise). Use 4:5
  (1080x1350) for all slides: the first slide sets the crop for the rest. One caption for the whole carousel.
- Stories: 9:16 image or short video; there is no caption, and link stickers cannot be added through the API.
- The API has a daily publishing limit per account; check it with `GET /{ig-user-id}/content_publishing_limit`.
- Keep text away from the bottom ~350 px and the right ~150 px of the video (buttons and caption cover it).
- Comments/DMs: answer like a person; DMs can only be answered within 24 hours of the person's last message.

## Threads
- Text up to 500 characters. Images and videos (9:16 or square) supported. Carousels: 2-20 images/videos.
- The first hashtag becomes the post's topic, so do not put hashtags in the text: set `threads.topicTag` instead.
- The API has daily limits for posts and replies; check them with `GET /me/threads_publishing_limit`.

## Facebook Page
- Only a Page: Facebook's API does not post to personal profiles.
- Reels: 9:16, at least 540x960, **3 to 90 seconds** (the queue script checks), at most 30 a day. Facebook processes a Reel after
  the request, so it appears a few minutes after its time. The cover is Facebook's choice (`--cover` is for Instagram).
- Pictures: one, or 2-10 together (no videos among them). Several are shown side by side as a collage, not to swipe through, so
  a carousel that tells a story step by step works better as a Reel here.
- Text: the first web address in it gets a preview. Facebook refuses the post when it cannot open that address.
- No stories.

## YouTube Shorts
- Vertical 9:16 video up to 3 minutes becomes a Short by itself. Same MP4 as the reel works.
- Title: max 100 characters, no `<` or `>` (the queue script checks). Description: max 5,000 bytes. Up to 3 hashtags
  show above the title; more than 60 hashtags and YouTube ignores all of them. `#Shorts` is optional.
- Scheduled Shorts are uploaded early as private with a publish time; YouTube publishes them itself.
- `madeForKids` in config must be true for content made for children (legal requirement in many countries).
- The API has a daily upload limit per project; a few Shorts a day are fine.

## TikTok (drafts)
- Same 9:16 MP4. Caption max 2,200 characters, **max 5 hashtags** (the queue script cuts extras).
- Without TikTok's app audit, the API can only deliver the video to the app inbox as a draft (this is what we do) or
  post it as private. The user posts it from the app; the caption is sent to their phone to paste.
- Use only music you own or the built-in generator; TikTok's own sounds can be added in the app.
- Do not automate the TikTok website or app.

## X
- Text posts with optional links use a weighted limit of 280 characters. Links count as 23 and emoji as 2.
- `--dry` shows the estimated publish charge in USD. Check [X's usage prices](https://docs.x.com/x-api/getting-started/pricing) when quoting it.
- If publication cannot be confirmed, check the account on X before retrying.

## Everywhere
- No other brands' names, logos or music you do not own. The built-in music generator makes license-free music.
- Do not post people's photos, names or private messages without their permission.
- Accessibility: captions on every video with speech, and alt text for images (`--alt`, `--alt-file`): up to 1,000 characters
  per picture. Instagram takes it for photos and the photos of a carousel, not for Reels and stories; Threads also for videos;
  Facebook for pictures.
- AI label (`--ai-label yes`): needed when an AI voice, photo, video or song could be taken for real. That includes a Reel with
  an AI voice-over. Not needed for drawings, animation, obvious effects and small corrections. Since December 2026 Instagram
  leaves posts without a needed label out of its recommendations, and an account that keeps doing it as a whole. On a Facebook
  Page a Reel gets the label with the post, pictures and texts right after it. YouTube
  also wants it for music made with AI, but not for scripts, captions or a copy of your own voice. TikTok: the switch
  "AI-generated content" in the app; it cannot be removed after posting.

## Bluesky (AT Protocol)
- Length: max **300 characters** (links and `#hashtags` are encoded as UTF-8 byte-offset facets automatically).
- Media: text-only or up to **4 images** (`.jpg`, `.png`, `.webp`) with optional `--alt` descriptions.
- Auth: official AT Protocol (`com.atproto.server.createSession`) with `bluesky.handle` in `config.json` and `BLUESKY_APP_PASSWORD` in `.env` (free, no app review).

## LinkedIn (Posts REST API)
- Length: max **3,000 characters**.
- Media: text-only or a single image (`--image` + optional `--alt`).
- Auth: official LinkedIn REST API (`/rest/posts`) with `linkedin.authorUrn` (`urn:li:person:...` or `urn:li:organization:...`) in `config.json` and `LINKEDIN_TOKEN` in `.env`.
