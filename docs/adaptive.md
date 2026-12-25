# Adaptive Learning

Use a separate `POSTWEFT_HOME` for each brand and account. All observations, decisions, evidence and active experiments stay in that home's `state/adaptive.json`. Existing 72-hour reviews and approved lessons remain independent. No timer starts on installation.

## Start with observations

Add this section to config.json. Only use the short default for a Shorts-only channel.

```json
{
  "adaptive": {
    "mode": "manual",
    "youtubeKind": "short",
    "tiktok": false,
    "posts": {
      "youtube:VIDEO_ID": { "kind": "long" },
      "youtube:TRAILER_ID": { "exclude": true },
      "instagram:MEDIA_ID": { "variant": "4", "opening": "The actual first spoken line" }
    }
  }
}
```

On mixed channels omit youtubeKind and tag each video short or long. Tag trailers and external trials with exclude. Openings of a test (`queue-add --test`) are collected as a group of their own, "trial", and shown under `openings` in the report, side by side at the same age; they never influence the times or hooks of normal Reels. The collector skips other Trial Reels identified in the PostWeft queue. Supply the actual opening when it differs from the title or caption. Set variant to the active decision ID only on posts that used that experiment. Use separate accounts or homes when testing unrelated audiences.

Run `node bin/adaptive.mjs collect` every five minutes and `node bin/adaptive.mjs review` daily from the repo with the correct environment. For example, add these entries to your scheduler after replacing the paths and making Node and Codex available on PATH.

```cron
*/5 * * * * cd /path/to/postweft && POSTWEFT_HOME=/path/to/account node bin/adaptive.mjs collect
13 22 * * * cd /path/to/postweft && POSTWEFT_HOME=/path/to/account node bin/adaptive.mjs review
```

Use `node bin/adaptive.mjs report` for the latest observations, groups, decisions and connection problems. The first two checkpoints allow up to 10 minutes of delay, later ones allow 60. Missing checkpoints remain absent. A lock prevents overlapping runs. Check API quotas before scheduling. Collection reads the latest 50 items per connected account, or 20 on TikTok.

- YouTube uses public videos and Data API statistics. Instagram Reels and Threads use Insights permissions. Instagram tries average watch time where available.
- TikTok is opt-in. Enable Display API video.list access, set adaptive.tiktok to true and reconnect with `node bin/connect.mjs tiktok`. Drafts are excluded. Posting behavior stays unchanged.
- Use `node bin/adaptive.mjs import observations.json` instead of collection for a current authorized analytics export. Provide an array of objects with platform, id, at (ISO publication timestamp with zone), kind and numeric views. Optional fields include opening, variant, likes, comments, shares, saved, reach, avgSeconds, engaged, stayPct and followers. Use the same platform definitions for all observations. The first valid sample per checkpoint wins. Imports use the current measurement time.
- No X data is fetched. Missing metrics are never inferred from views.

## Choose a mode

Manual is the default. It records and reports only. Guided proposes changes. Inspect the sources, reason and scope, then use `node bin/adaptive.mjs approve ID` for a current proposal within 24 hours. Autonomous applies eligible decisions immediately. Switching to manual disables policy use while retaining history.

Guided and autonomous review require a signed-in Codex CLI with live search and JSON event support. They send the group's metrics, IDs and opening excerpts to that provider and consume account quota. Review checks for an official URL in completed web events. Missing evidence or failed research leaves the existing policy in place. Run review again within seven days. Treat generated suggestions as editorial guidance only.

Compare 30 minutes, 2, 12, 24, 48 hours and 7 days. The 24-hour reading is provisional. At 48 hours and seven days, review by platform, format and weekday/weekend in the configured time zone. A time preference requires three paired observations per candidate in 90 days, at least two candidates, and a unique leader on both two-hour and later median views. This is observational evidence. Rotate comparable posts across allowed windows before drawing conclusions.

Active times only prioritize valid slots on the next available day. Existing queue entries, explicit times, blackout windows, spacing and daily caps stay intact. Apply active opening guidance when drafting and use `node bin/verify-copy.mjs --ai --platform instagram --kind reel draft.txt` to review copy. Opening experiments require measured retention. Rollback requires a tagged post published after activation. Returning to the previous policy is recorded in the decision history. Publication always requires separate authorization.
