# The Gemini Summary Writer gives Gemini the YouTube URL instead of fetching captions

The v1 Summary Writer sends each Video's public YouTube URL straight to Gemini, which watches the Video itself, rather than downloading captions or audio and summarizing the text. YouTube blocks caption and audio downloads from cloud IP ranges such as GitHub's runners, and the workarounds need paid residential proxies or a machine on a home connection.

## Considered Options

- **Captions through a residential proxy, summarized by any model**: paid, and unofficial caption fetching keeps breaking as YouTube tightens its token checks.
- **Captions or audio fetched from a home machine**: reserved for a future local-model Summary Writer, not v1.

## Consequences

- We depend on a Gemini feature that is still in preview, with a daily free-tier cap on hours of video.
- With the Gemini Summary Writer, only public Videos work: private, unlisted, members-only or deleted Videos use up their Attempts and end in Error.
