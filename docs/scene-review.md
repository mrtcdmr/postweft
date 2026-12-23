# Scene and back-catalog review

Run `node bin/scene-review.mjs catalog.json` locally. Use one brand's verified public catalog at a time. The command prints JSON and never modifies a post or the queue.

```json
{
  "locale": "en",
  "items": [{
    "id": "VIDEO_ID",
    "public": true,
    "published": "2026-01-01T12:00:00Z",
    "duration": 35,
    "title": "How prices changed",
    "opening": "Prices doubled",
    "scenes": [{"at":0,"label":"Opening","text":"Prices doubled"},{"at":3,"label":"Comparison","text":"Here is how prices changed."}],
    "topics": ["prices"],
    "evergreen": true,
    "question": "Which year should we compare next?",
    "curve": [[0.01,1.1],[0.02,1.04]]
  }]
}
```

Use the actual spoken opening and transcript, in seconds. Omit curve for unknown retention. Each pair contains elapsedVideoTimeRatio and audienceWatchRatio from [YouTube Analytics](https://developers.google.com/youtube/analytics/channel_reports#video-audience-retention). Replays can exceed 1. The three largest downward changes are percentage-point differences between observed samples. They can span cuts and reflect skips. Never equate them with exact exits or proof of a bad scene.

To fetch fresh reports, enable YouTube Analytics API, set adaptive.retention to true, reconnect YouTube with `node bin/connect.mjs youtube` for read-only Analytics consent, then add `--youtube`. Only use your own YouTube IDs. An unavailable report has no inferred dips. Without the flag no network or credentials are required.

The title check flags unmatched literal terms and digits for editorial review. It cannot verify claims or match all inflections. Use excluded for trailers. Only earlier public entries sharing a topic qualify for related-video suggestions. Evergreen entries become review candidates after seven days. Community copy stays a draft. Refresh visibility before applying any suggestion.
