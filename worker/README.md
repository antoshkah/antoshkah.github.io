# feed api (Cloudflare Worker)

The backend for `/feed` and `/post`. It stores the media files in R2, keeps moments in D1, and
checks the admin token on uploads. Everything is set up in the Cloudflare dashboard, so you don't need
to install anything.

Free tier limits: 10 GB of R2 storage, 100k Worker requests a day, and 5 GB of D1. A personal feed
stays well inside all of them.

## 1. Account and storage
1. Make a free account at <https://dash.cloudflare.com>.
2. **R2 Object Storage** → enable R2. It asks for a card even on the free plan; you're only charged
   if you go past 10 GB. Then **Create bucket** → name it `feed-media` → create.
3. **Storage & Databases → D1 SQL Database** → **Create** → name it `feed` → create.
   Open it → **Console** → paste everything in [`schema.sql`](schema.sql) → **Execute**.

## 2. The Worker
1. **Compute (Workers) → Workers & Pages → Create → Worker** → start from "Hello World".
   Name it `feed-api` → **Deploy**.
2. **Edit code** → delete everything → paste the whole of [`worker.js`](worker.js) → **Deploy**.
3. In the Worker, open **Settings → Bindings** and add:
   - **R2 bucket**: variable name `MEDIA`, bucket `feed-media`
   - **D1 database**: variable name `DB`, database `feed`
4. **Settings → Variables and Secrets**, and add:
   - **Secret** `ADMIN_TOKEN`: a long random password. To make one, run this in PowerShell:
     `-join ((48..57)+(97..122) | Get-Random -Count 40 | % {[char]$_})`
     Save it in your password manager. It's the only thing that lets someone post as you.
   - **Text** `ALLOWED_ORIGINS`: `https://apalmeirim.github.io`
5. Deploy again if the dashboard asks you to.

Check it worked: open `https://feed-api.<your-subdomain>.workers.dev/feed`. You should see
`{"moments":[]}`.

## 3. Connect the site
1. In [`public/feed/config.js`](../public/feed/config.js), set `api` to the Worker's address
   (no trailing slash), then commit and push.
2. On your phone, open `https://apalmeirim.github.io/post/` → ⚙ → paste the api address and the token →
   **test** → **save**. The token is stored only on that phone.
3. Add it to your home screen. On iPhone: Share → *Add to Home Screen*. On Android: ⋮ → *Add to Home screen*.

## Updating an existing setup
When `worker.js` changes, paste it into **Edit code** again and **Deploy**.
If your database was created before the "blurred cover background" option, run this once in the D1 console:
`ALTER TABLE moments ADD COLUMN backdrop INTEGER NOT NULL DEFAULT 0;`

For likes and the archive: paste the whole of [`schema.sql`](schema.sql) into the D1 console again and
**Execute** (it only adds what's missing, nothing is lost), then redeploy `worker.js`. Until then the feed still
works, but likes aren't saved and the archive stays empty.

Stereo is album reviews: each album has its Spotify and Apple Music links, a score out of 10 (in halves) for every
song and one for the album, and the day it was reviewed. They're kept in the `stereo_albums`
table, which the Worker makes by itself the first time it's needed, so redeploying `worker.js` is enough. The
Worker reads each album's name, artist, year, cover and songs from Apple's public lookup (else from Spotify's player
page), and the page's colour from Spotify's player. Stereo used to be a list of genres, kept in the `settings` table:
that list is left there, unused.

Stereo also has a song of the day (a Spotify song for any day, or none) and a full length set (one YouTube video),
both set on `/post`. The days are kept in the `stereo_days` table, which the Worker makes by itself too; the set is
a row in `settings`.

Anyone on the feed can recommend an album, anonymously, in the box under stereo's albums; `/post` lists them under
its covers until they're removed. They're kept in the `stereo_recommendations` table, which the Worker also makes by itself.
One sender can send 5 an hour (told apart by a hash of their address, wiped after the hour) and at most 500 can be
waiting at once.

Monologue (folders of writing) keeps its folders and entries in two more tables. To turn it on: paste the whole of
[`schema.sql`](schema.sql) into the D1 console again and **Execute**, then redeploy `worker.js`. Until then the feed's
monologue is empty, and adding a folder on `/post` says the tables are missing.

Folders can sit inside other folders. A database made before that gets the column it needs (`parent`, on
`monologue_folders`) from the Worker itself the first time the feed is loaded, so redeploying `worker.js` is enough.

## Video tips
- The /post page compresses videos before uploading them: anything bigger than 1080p, or over 25 MB, is
  re-encoded to 1080p H.264 mp4 at about 6 Mbps (roughly 45 MB a minute). 4K clips from a phone shrink
  about 5×, and HEVC clips come out as H.264, which plays everywhere. This needs a browser with WebCodecs
  (current Chrome, Edge and Safari); in others, the original file is uploaded.
- Uploads are capped at 95 MB after compression, which is about 2 minutes of video.
- Photos are resized to 2048px WebP or JPEG, and location data is removed.
