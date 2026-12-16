# Paid generation and recovery

Start with a trusted working copy. Keep its private files out of source control.
Preview paid narration without sending any text to a provider.

```sh
node video/voice.mjs work/demo --quote
```

Read the JSON summary. ElevenLabs estimates use one credit per character, and
other providers show input characters or estimated tokens. Confirm the rate for
your model and plan. After explicit approval of the shown work, substitute
the returned ID below. A quote ID identifies the request and is not a secret.

```sh
node video/voice.mjs work/demo --approve QUOTE_ID
node video/build.mjs work/demo
```

A normal build stops if paid speech is missing. It can reuse already generated
audio. Manual recordings are preserved. To deliberately buy a new take, add
`--force` to **both** commands for quoting and approving speech. This needs a
new approval. Free local providers need no quote. Custom commands run under
your control and PostWeft cannot estimate or prevent any charges they incur.

[Gemini media](media.md) uses the same local job journal. Keep
`.postweft-paid/`, the voice directory (including its hidden cache) and the
assets together. The cache contains private media and may use additional disk space.

## After an interruption

1. Stop any concurrent editor or build. If the process died, verify that no job
   is running before removing only the empty lock directory identified in the error.
2. Request the same quote. Completed work is reused. If a video interaction ID was
   saved, the approved command retrieves that interaction with GET. No new video
   request is sent. Changed prompts, models or scripts can require a new approval.
3. If the outcome is uncertain and there is no operation ID, automatic retry is
   blocked. Check provider activity and billing. Restore a backup if available.
   Only after confirming the request did not run, or explicitly accepting another
   charge, move the specific pending job JSON reported by the CLI to a safe
   location outside the project, quote again and approve. Keep all other entries.
   A lost cache or a different workspace cannot guarantee deduplication.

Generation approval never schedules a post. Review the final media, caption,
destination, time and any platform fee separately.
