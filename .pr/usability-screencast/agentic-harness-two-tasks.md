# Agent Canvas user test: two agentic-harness backlog tasks

Recorded on 2026-12-05 in a real light/Mono Agent Canvas session using the `claude-code` profile.

## Recording

- [Watch or download the MP4](./agentic-harness-two-tasks.mp4)
- Duration: 17:59
- Format: H.264, 1152×800, 12 fps

## Tasks completed during the recording

1. Added quick access to earlier user messages in the current conversation. The history is searchable, newest-first, keyboard accessible, and selecting a message fills the composer without sending it.
2. Added the H-13 shared harness rule to write proposals, explanations, results, announcements, and UI text in the reader's language.

## Delivered changes

- OpenHands: [PR #10 — Composer: quick access to your previous messages](https://github.com/nikitosl/OpenHands/pull/10)
- agentic-harness: [PR #13 — Rules: write for the reader, not the implementation](https://github.com/nikitosl/agentic-harness/pull/13)

## User-test findings

- Live UI testing found that the first history popover was clipped by the composer and that a long conversation could omit early user messages. Both issues were fixed before merge.
- The final UI check verified insertion without automatic sending and Escape returning focus to the history button.
- Full OpenHands tests are slow in this local environment and include five failures reproducible on clean `main`; targeted tests, lint, and builds passed.
- The right-side plan and run status made long agent work understandable, but most progress details still require reading the central transcript.
