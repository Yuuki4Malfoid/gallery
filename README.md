# Gallery

A photo and video gallery. The site is built from the files in this repo and published with GitHub Pages.

## Adding media (phone or computer)

1. Open this repo on github.com (the mobile browser works well).
2. Open the `images` folder (for pictures) or the `videos` folder (for clips).
3. Tap **Add file** → **Upload files**, choose your files, then tap **Commit changes**.

The site rebuilds by itself a minute or two later, with the newest uploads first. Nothing else is required: no titles, dates or other fields.

## Optional: titles, tags and other details

Every field is optional, and so is the whole file. To describe a picture or clip, open `info.yaml` in the top folder
(it has an example in the comments) and add an entry with the exact file name:

```yaml
IMG_7673.jpg:
  title: Sunset at the lake
  date: 2026-12-01
  tags: [christmas, cozy]
  description: Anything you want to say about it.
  tool: Grok Imagine
  prompt: The prompt that made it
  link: https://x.com/Yuuki4Malfoid/status/1234567890
```

Use only the fields you want: anything left out is not shown on the site. The gallery is ordered newest first (by `date`,
or by the upload date when there is none). If `info.yaml` has a typo, the site keeps showing the last good version and
the **Actions** tab shows a red cross with the reason.

## Removing media

Open the file in `images` or `videos` and use the trash icon to delete it, then commit.

## Setup (one time, for the repo owner)

Settings → Pages → Build and deployment → Source: **GitHub Actions**.
