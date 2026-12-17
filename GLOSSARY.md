# YouTube Digest

Watches the YouTube Channels each User has chosen, writes a Summary of every Video they publish, and delivers them in a regular Digest so the User can decide what is worth watching in full.

## Language

### People and access

**User**:
A person on the **Allowlist** who has signed in, keeps their own **Subscriptions** and receives **Digests**.
_Avoid_: Reader, owner, account, member

**Admin**:
The one **User** who manages the **Allowlist** and can see every **User**'s **Error** Videos.
_Avoid_: Owner, superuser, moderator

**Allowlist**:
The email addresses the **Admin** has allowed to sign in.
_Avoid_: Whitelist, members, family list

### Channels and Videos

**Channel**:
A YouTube channel that one or more **Users** have a **Subscription** to. A podcast is tracked as the Channel it publishes on.
_Avoid_: Source, feed, podcast

**Subscription**:
A **User**'s link to a **Channel** whose **Videos** they want in their **Digest**, carrying that User's own description and tags. Two Users subscribed to one Channel have two Subscriptions to the same Channel.
_Avoid_: Follow, tracked channel, watchlist

**Unavailable**:
A **Channel** that can no longer be checked for new **Videos**, usually because it was deleted.
_Avoid_: Dead, broken, deleted

**Video**:
A single upload published by a **Channel**. Shorts and live streams that have not finished are never Videos.
_Avoid_: Episode, issue, post

**Summary**:
The AI-written account of one **Video**, short enough to decide whether to watch it in full. Every **User** subscribed to the Video's **Channel** sees the same Summary.
_Avoid_: Recap, abstract, conspect

**Digest**:
A periodic message to a **User** listing the **Videos** from their **Channels** that they have not received yet, each with its **Summary**.
_Avoid_: Newsletter, report, notification

### Video status

Every **Video** is in exactly one of these states.

**New**:
A **Video** that has been found and has no **Summary** yet, including between **Attempts**.
_Avoid_: Queued, waiting, pending

**Processing**:
A **Video** whose **Summary** is being written right now.
_Avoid_: In progress, summarizing, running

**Done**:
A **Video** that has its **Summary**.
_Avoid_: Completed, summarized, finished

**Error**:
A **Video** whose **Summary** could not be written within every allowed **Attempt**. It keeps the reason and stays this way until a **Retry**.
_Avoid_: Failed, broken

**Skipped**:
A **Video** deliberately left without a **Summary** because it is too long. It stays this way until a **Retry**.
_Avoid_: Ignored, excluded

### Writing Summaries

**Attempt**:
One try at writing a **Video**'s **Summary**. A Video gets a limited number of them; being turned away by a rate limit does not count as one.
_Avoid_: Try, run

**Retry**:
A **User**'s request to try an **Error** or **Skipped** **Video** again, which returns it to **New** with a fresh set of **Attempts**.
_Avoid_: Rerun, resubmit
