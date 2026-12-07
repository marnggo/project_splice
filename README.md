<img src="app/icon.svg" width="72" alt="Splice logo, two pixel strands joined by a slash">

# Splice

Agents deserve better than a spinner.

Splice lays an AI agent's plan out as an interactive timeline. You can pause mid-run, open any step, and rewrite the prompt—causing only the downstream work to go stale. Everything completed before your edit stays intact, while the steps that follow automatically prepare to run again.

Most agent interfaces give you a loading spinner followed by a wall of text. If step two of six goes sideways, your only real option is to start over from scratch. Splice treats an agent's plan like clay you can reshape rather than a final verdict.

The state is managed by a single store and one pure reducer. Every event carries an epoch stamp to make pausing completely race-free, ensuring any late-arriving chunks from a stopped run are safely dropped on arrival. Because execution drivers swap out cleanly, the interface doesn't have to care whether it's running a replay or a live session—and share links pack the entire run into the URL hash so your data never touches a server.

Built with Next.js, TypeScript, Tailwind CSS, Framer Motion, the Vercel AI SDK, zod and LZ-string.

Made by [marnggo](https://github.com/marnggo).

## License

MIT. Full text in [LICENSE](LICENSE).
