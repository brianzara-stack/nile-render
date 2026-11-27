# nile-render

Renders [The Nile](https://www.thenileapp.com)'s 9:16 real-video podcast clips with Remotion
(`video/`, `scripts/clip-robot.mjs`), on GitHub's free runners for public repos.

- Batches live in `batches/<name>/` as AES-256 ciphertext only; the workflow fetches the key at run time
  from The Nile's `vj-upload` function, which only answers this repo's own runs. Nothing readable from a batch is in this repo.
- Finished clips are uploaded to The Nile's storage through its `vj-upload` function
  (authenticated with GitHub's OIDC token, no stored secrets) and recorded as `drafted` or `rendered`.
- Run: Actions → *Render video clips* → batch name.

The main app lives in a private repo; this repo holds only the renderer.
