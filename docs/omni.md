# Gemini Omni video provider

`lib/omni.mjs` exports `generateVideo({ prompt, apiKey, fetchImpl, saveState, previousState })`, `videoModel`, and `videoSummary`. It uses Google's Gemini Interactions REST API and returns a validated MP4 `Buffer`. The provider makes one synchronous generation request. If interrupted after receiving an interaction ID, persist the callback's `{ id }`; pass it back as `previousState` to recover with GET without creating another video. An unfinished GET response throws so the caller can retry recovery later.

Generation uses `gemini-omni-1.2-flash`, 9:16, and 6 seconds. Standard 720p video pricing is approximately **$0.07/second**, or **$0.42 per clip plus input**; check Google's [current pricing](https://ai.google.dev/gemini-api/docs/pricing) before a paid run. API docs: [Gemini Omni video generation](https://ai.google.dev/gemini-api/docs/omni).

The provider does not publish or save files. Supply the key through the caller; never log it. `fetchImpl` supports isolated mock tests.
