<img src="app/icon.svg" width="72" alt="Splice logo, two pixel strands joined by a slash">

# Splice

Agents deserve better than a spinner.

Splice lays an AI agent's plan out as a timeline. Pause mid-run, open any step, rewrite the words, and watch only downstream work go stale. Finished steps before the edit stay put. Later steps run again.

## Why

Most agent screens show a spinner, then a wall of text. Step two of six goes sideways, and the only move left is starting over. Splice treats a plan as clay instead of a verdict.

## Feel

A card turns into an editor right where the card sits. No modal, no lost place. Stale steps go dashed and dim, a quiet hint instead of a surprise bill. Re-running waits for Space.

## Honesty

Recorded runs say so. Editing a recording replays the recorded output, and the label says as much. Live mode hands the same run to Claude, with real web research behind each step.

## Under the hood

One store, one pure reducer. Epoch stamps on every event make pause race-free: a late chunk from a stopped run gets dropped on arrival. Drivers swap freely, and the interface cannot tell replay from live. Share links pack the run into the URL hash, so no server ever sees a run.

Built with Next.js, TypeScript, Tailwind CSS, Framer Motion, the Vercel AI SDK, zod and LZ-string.

Made by [marnggo](https://github.com/marnggo).

## License

MIT. Full text in [LICENSE](LICENSE).
