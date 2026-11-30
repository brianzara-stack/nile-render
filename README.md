# nile-render

Renders [The Nile](https://www.thenileapp.com)'s 9:16 real-video podcast clips with Remotion
(`video/`, `scripts/clip-robot.mjs`), on GitHub's free runners for public repos.

- Batches live in `batches/<name>/` as AES-256 ciphertext only; the workflow fetches the key at run time
  from The Nile's `vj-upload` function, which only answers this repo's own runs. Nothing readable from a batch is in this repo.
- Finished clips are uploaded to The Nile's storage through its `vj-upload` function
  (authenticated with GitHub's OIDC token, no stored secrets) and recorded as `drafted` or `rendered`.
- Run: Actions → *Render video clips* → batch name.

The main app lives in a private repo; this repo holds only the renderer.

## Also runs here (free)

Moved from the private app repo on 2026-11-30, because public-repo runners cost nothing:

- **Clip robot** (`clip-robot.yml`): daily audio-clip videos for the website and app.
- **App clips** (`app-clips.yml`): Clips-tab clips from the top 100 shows, twice a day.
- **Clip finder** (`clip-finder.yml`): our own clips (Whisper transcription plus moment picking), no Particle needed.

These three need the repo secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and skip themselves until those exist.
Clip robot and App clips also need Particle credits.
