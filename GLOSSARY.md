# YouTube Digest

Watches the YouTube Channels each User has chosen, writes a Summary of every Video they publish while a User is subscribed, and delivers them in a periodic Digest so the User can decide what is worth watching in full.

## Language

### People and access

**User**:
A person who has signed in while their email was on the Allowlist. Someone taken off it keeps their Subscriptions, but can't use the app or receive Digests until they are added back.
_Avoid_: Reader, owner, account, member

**Admin**:
The one **User** who manages the **Allowlist** and, besides their own **Subscriptions**, can see and **Retry** the **Error** Videos of every **Channel**.
_Avoid_: Owner, superuser, moderator

**Allowlist**:
The email addresses the **Admin** has allowed to sign in.
_Avoid_: Whitelist, members, family list

### Channels and Videos

**Channel**:
A YouTube channel that a **User** has subscribed to.
_Avoid_: Source, feed, podcast

**Subscription**:
A **User**'s link to a **Channel** whose **Videos** they want in their **Digest**, carrying that User's own **Note** and **Tags**. Two Users subscribed to one Channel have two Subscriptions to the same Channel.
_Avoid_: Follow, tracked channel, watchlist

**Tag**:
A private, free-form label a **User** puts on a **Subscription** to filter their **Channels** and **Videos**. Tags never change a **Summary**, which is the same for every User.
_Avoid_: Label, category, folder

**Note**:
A **User**'s private, free-form text on a **Subscription**, for example why they subscribed. Only that User sees it.
_Avoid_: Description, comment

**Video**:
A single upload published by a **Channel** while at least one **User** has a **Subscription** to it. Shorts are never Videos, and a live stream or premiere becomes one only once it has finished.
_Avoid_: Episode, issue, post

**Summary**:
The AI-written overview of one **Video**, short enough to decide whether to watch it in full. Every **User** subscribed to the Video's **Channel** sees the same Summary.
_Avoid_: Recap, abstract, conspect

**Digest**:
A periodic message to a **User**, sent on the **Digest schedule**, listing the **Videos** from their **Channels**, published since they subscribed, that they have not received yet. Only **Done**, **Error** and **Skipped** Videos go in: Done ones with their **Summary**, the others with the reason they have none. **New** and **Processing** Videos wait for a later Digest, and a Video received as Error or Skipped is sent once more only when a **Retry** makes it Done.
_Avoid_: Newsletter, report, notification

**Digest schedule**:
How often and when **Digests** go out. One Digest schedule applies to the whole app, the same for every **User**.
_Avoid_: Delivery time, send time, period

### Channel status

Every **Channel** is in exactly one of these states.

**Active**:
A **Channel** with at least one **Subscription** that is not **Unavailable**.
_Avoid_: Live, enabled, working

**Unavailable**:
A **Channel** with at least one **Subscription** whose checks have been failing for a while, usually because it was deleted. Checks continue, and it becomes **Active** as soon as one works.
_Avoid_: Dead, broken, deleted

**Idle**:
A **Channel** with no **Subscriptions** left. It is not checked but keeps its **Videos**, and becomes **Active** when a **User** subscribes again.
_Avoid_: Paused, inactive, orphaned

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
One try at writing a **Video**'s **Summary**. A Video gets a limited number of them. Being turned away because a usage limit is reached, for the minute or for the day, does not count as one; every other failure does.
_Avoid_: Try, run

**Retry**:
A request to try an **Error** or **Skipped** **Video** again, made by any **User** subscribed to its **Channel**; the **Admin** can also Retry any **Error** Video. It returns the Video to **New** with a fresh set of **Attempts**; since the Video is shared, every User subscribed to its Channel sees the result.
_Avoid_: Rerun, resubmit
