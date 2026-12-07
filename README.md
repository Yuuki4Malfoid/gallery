# Gallery

A simple photo and video gallery. The site is built from the files in this repo and published with GitHub Pages.

## Adding media (phone or computer)

1. Open this repo on github.com (the mobile browser works well).
2. Open the `images` folder (for pictures) or the `videos` folder (for clips).
3. Tap **Add file** → **Upload files**, choose your files, then tap **Commit changes**.

The site rebuilds by itself a minute or two later, with the newest uploads first. Nothing else is required: no titles, dates or other fields.

## Optional: titles

To give a picture or clip a title, add a line to `captions.txt` in the top folder:

```
IMG_7673.jpg | Sunset at the lake
DRW3oDZH0lKQHRvM.mp4 | The dance
```

The file name must match exactly. Files without a line simply show without a title.

## Removing media

Open the file in `images` or `videos` and use the trash icon to delete it, then commit.

## Setup (one time, for the repo owner)

Settings → Pages → Build and deployment → Source: **GitHub Actions**.
