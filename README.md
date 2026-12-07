# Gallery

A photo and video gallery. The site is built from the files in this repo and published with GitHub Pages:
https://yuuki4malfoid.github.io/gallery/

## Managing the gallery from a phone

Open **https://yuuki4malfoid.github.io/gallery/admin/** in the phone's browser (and use *Share → Add to Home Screen* to keep it
like an app). From there you can:

- **Upload** pictures and clips straight from the phone. Choose as many as you like; every field is optional.
- **Edit details** of anything already in the gallery: title, tags, date, description, tool, prompt, link.
  Anything left empty is simply not shown on the site.
- **Delete** a picture or clip.

Each action is saved to GitHub and the site updates by itself about a minute later. Clips can be up to 90 MB each.

### First time on a phone: sign in with a token

The page changes the gallery through GitHub, so it needs an access token that only you hold. It stays on that phone only
(sign out on the page to remove it). The page itself is public but does nothing without a token.

1. While signed in to GitHub as `Yuuki4Malfoid`, open <https://github.com/settings/personal-access-tokens/new>.
2. Token name `gallery`, expiration: the longest offered.
3. Repository access: **Only select repositories** → `gallery`.
4. Repository permissions → **Contents: Read and write**.
5. **Generate token**, copy it, paste it on the manage page, **Sign in**.

When the token expires, make a new one the same way.

## Without the manage page

The GitHub website works too (the GitHub mobile app can browse and edit text files, but it cannot upload pictures; use the
manage page or the website in the phone's browser):

- Add: open the `images` or `videos` folder → **Add file → Upload files → Commit changes**.
- Remove: open the file → trash icon → commit.
- Details: edit `info.json`, one entry per file name, for example

```json
{
  "IMG_7673.jpg": {
    "title": "Sunset at the lake",
    "date": "2026-12-01",
    "tags": ["christmas", "cozy"],
    "description": "Anything you want to say about it.",
    "tool": "Grok Imagine",
    "prompt": "The prompt that made it",
    "link": "https://x.com/Yuuki4Malfoid/status/1234567890"
  }
}
```

The gallery is ordered newest first (by `date`, or by the upload date when there is none). If `info.json` has a typo the
site keeps showing the last good version and the **Actions** tab shows a red cross with the reason.

## Setup (one time, for the repo owner)

Settings → Pages → Build and deployment → Source: **GitHub Actions**. Already done.

## Layout

```
images/        pictures
videos/        clips
info.json      optional details per file (written by the manage page)
site/          the page: index.html, style.css, app.js, and admin/ (the manage page)
scripts/build_site.py   builds the site into _site/ (Python standard library only)
```
