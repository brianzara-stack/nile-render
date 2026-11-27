# nile-render

Renders [The Nile](https://www.thenileapp.com)'s 9:16 real-video podcast clips with Remotion
(`video/`, `scripts/clip-robot.mjs`), on GitHub's free runners for public repos.

- Batches live in `batches/<name>/` as AES-256 ciphertext only; the workflow decrypts them
  with the `FOOTAGE_KEY` secret. Nothing readable from a batch is in this repo.
- Finished clips are uploaded to The Nile's storage through its `vj-upload` function
  (`VJ_TOKEN` secret, expiring) and recorded as `drafted` or `rendered`.
- Run: Actions → *Render video clips* → batch name.

The main app lives in a private repo; this repo holds only the renderer.
