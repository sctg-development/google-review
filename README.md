# @sctg/google-review

Interactive helper to **archive the Google reviews of a business listing that YOU own or manage**:
review text, ratings, approximate dates, owner replies, and the author avatars / attached photos
converted to WebP.

> [!CAUTION]
> ## ⚠️ READ THIS FIRST — OWN LISTINGS ONLY
>
> **This tool is meant for the manager of a Google Business Profile who wants a backup or a copy of
> the reviews of their OWN listing, for example to display them on their own website.**
>
> - ❌ **Do NOT use it on listings you do not own or manage.** Not on a competitor, not on a
>   client's listing without their written consent, not "just to try".
> - ❌ **Do NOT use it to collect reviews at scale**, build a review database, feed a dataset,
>   monitor competitors, resell or republish other people's content.
> - ❌ **Do NOT use it to harass, profile, track or identify reviewers**, nor to manipulate,
>   filter or fake reviews in a misleading way (for example showing only the 5-star ones while
>   claiming to show them all).
> - ❌ **Do NOT try to make it stealthier** (headless mode, proxies, anti-detection, CAPTCHA
>   solvers). It is deliberately attended and slow, see [How it works](#how-it-works).
>
> **You are solely responsible for how you use it.** The authors and contributors accept no
> liability for misuse, account suspension, legal claims or any other consequence
> (see the [License](#license)).

## Responsible use

### 1. Google's Terms of Service

Automated reading of Google Maps **may violate Google's Terms of Service**, even for your own
listing. The tool works on the public Maps page, not through an official API, so Google may block
your IP, show CAPTCHAs, or take action against the Google account used in the browser.
Use it rarely (a one-off backup, then occasional refreshes), never in a loop or on a schedule.

**Check the official alternatives first**, they are the right tool when they cover your need:

| Option | Reviews returned | Notes |
|---|---|---|
| [Google Business Profile API](https://developers.google.com/my-business) | **All** reviews of listings you manage, with exact dates and owner replies | Needs an access request to Google and OAuth. The recommended long-term source. |
| [Places API (New)](https://developers.google.com/maps/documentation/places/web-service) | At most 5 reviews, plus the overall rating and count | Billing must be enabled; the `reviews` field is a higher-priced SKU. |
| This tool | All reviews visible on Maps, with **approximate** dates | Unofficial, fragile, attended. |

### 2. Personal data (GDPR and equivalent laws)

The output contains **personal data**: reviewers' names, their profile pictures and photos they
took. If you or your users are in the EU/UK (or under a similar law) you need a lawful basis,
you must be transparent with visitors, limit retention, and honour deletion requests
(a reviewer who deletes their review on Google expects it to disappear from your site too:
refresh your archive regularly and drop the missing ones).

- Keep the output folder **out of version control** and out of public buckets until you have
  decided what you will actually publish.
- Do not combine the data with other sources to identify people.

### 3. Copyright and attribution

Review texts and photos belong to their authors, and Google holds rights on its content.
Displaying reviews of your own business next to a clear attribution ("Reviews from Google") is
common practice; **redistributing them as a dataset is not**. This tool does not grant you any
right over the content it reads.

### 4. No affiliation

This project is **not affiliated with, endorsed by or sponsored by Google LLC**. "Google",
"Google Maps" and "Google Business Profile" are trademarks of Google LLC.

### 5. Fragile by design

Google Maps changes its HTML without notice. The tool prints warnings when it cannot read
ratings or dates, and when it finds 0 reviews. **Never trust the output blindly:** open it and
compare the review count with the one shown on the listing.

## How it works

`google-review harvest` opens **your installed Google Chrome**, visibly (headful), on the page of
the listing. **You** then:

1. accept the cookie consent and solve any CAPTCHA Google shows,
2. open the reviews tab and sort by the newest,
3. press Enter in the terminal.

Only then does the tool scroll the list, expand the truncated texts, read the cards, download
each avatar / photo once, convert it to WebP and write everything to a folder. It never bypasses
Google's checks: there is deliberately **no headless mode, no proxy, no stealth plugin and no
CAPTCHA solver**, and **only one place id per run**.

## Install

Requires Node.js 20+ and Google Chrome installed on the machine.

```sh
npm install --save-dev @sctg/google-review
```

## Command line

```sh
npx google-review harvest \
  --place-id ChIJXXXXXXXXXXXXXXXXXXXXXXX \
  --i-own-this-listing \
  --out ./google-reviews-data \
  --lang fr
```

| Option | Description |
|---|---|
| `--place-id` | Google place id of **your** listing (`ChIJ...`). Required. |
| `--i-own-this-listing` | Attestation that you manage the listing. Required for `harvest` (or set `GOOGLE_REVIEW_I_OWN_THIS_LISTING=yes`). Read [Responsible use](#responsible-use) before using it. |
| `--out` | Output folder, default `./google-reviews-data`. |
| `--lang` | Google Maps language, `fr` (default) or `en`. Relative dates are only understood in these two. |
| `--profile-dir` | Chrome profile folder reused between runs (remembers the cookie choice). Default `~/.cache/sctg-google-review-profile`. |

`google-review images --place-id ... --out ...` re-runs only the image archiving on an existing
JSON, without opening a browser. Images already archived are not downloaded again.

## Library

```ts
import { harvestReviews, archiveImages } from "@sctg/google-review";
import fs from "node:fs/promises";

const seed = await harvestReviews({
  placeId: "ChIJXXXXXXXXXXXXXXXXXXXXXXX",
  confirmOwnership: true, // required: you attest that you manage this listing
  language: "fr",
  // selectors: { stars: "..." },  // override a selector when Google changes its HTML
});
const data = await archiveImages(seed, "./google-reviews-data");
await fs.writeFile("./google-reviews-data/reviews.json", JSON.stringify(data, null, 2));
```

## Output

```
google-reviews-data/
├── google-reviews-<placeId>.json   # see GoogleReviewsData in src/types.ts
└── images/
    ├── 31ccadd0839e0603.webp       # one file per picture, named after its id
    └── ...
```

```jsonc
{
  "placeId": "ChIJ...",
  "rating": 4.9,                // overall rating shown on the listing (null if unreadable)
  "userRatingCount": 299,       // total ratings shown on the listing (null if unreadable)
  "updatedAt": "2026-12-03T07:29:41.841Z",
  "images": {
    "31ccadd0839e0603": { "id": "31ccadd0839e0603", "kind": "avatar", "width": 192, "height": 192, "bytes": 3412, "sourceUrl": "https://lh3.googleusercontent.com/..." }
  },
  "reviews": [
    {
      "id": "Ci9DQUlR...",              // Google's review id: use it to deduplicate
      "author": "Jane D.",
      "authorImage": "31ccadd0839e0603", // key of "images"
      "photos": ["a1b2c3d4e5f60718"],    // keys of "images" (only the thumbnails Maps displays)
      "rating": 5,
      "text": "...",
      "publishedAt": "2026-09-01T00:00:00.000Z",
      "approximateDate": true,           // Google only shows "3 months ago"
      "ownerReply": "...",
      "source": "scrape"
    }
  ]
}
```

- **Dates are approximate** (precise to about one month): Google Maps only displays relative dates.
- **Images are archived, never hot-linked.** Avatars are stored as 192×192 squares, photos are
  shrunk to fit 1280×1280, both as WebP (quality 80). The image id is a hash of the source URL
  without its size parameters, so the same picture always gets the same file name, which makes
  the files safe to serve with a long immutable cache lifetime.
- Photos: only the thumbnails shown in each review card are captured (Maps hides the others
  behind a "+N" badge).

## Versioning

Releases are numbered by **date**, as valid semver: `YYYY.M.D` (UTC date of the release,
no leading zeros because semver forbids them), for example `2026.12.3`. A second release on the
same day is `2026.12.3-1`, then `2026.12.3-2`. The version in `package.json` of the repository is
only a placeholder: the publish workflow computes the real one.

Because Google Maps can break the tool at any time, **pin the exact version you validated** and
test after upgrading.

## Development

```sh
npm ci
npm test        # build + unit tests
```

Releases are published by the manual **Publish** GitHub Actions workflow (needs the `NPM_TOKEN`
repository secret). The npm provenance attestation is only generated there (`--provenance`);
a local `npm publish` works but is published without provenance. Contributions that make the tool easier to misuse (stealth, bulk mode,
CAPTCHA bypass, multi-listing crawling) will not be accepted.

## License

[MIT](LICENSE) — Copyright (c) 2026 SCTG Development - Ronan Le Meillat.

The MIT license covers the **source code of this tool only**. It grants no right whatsoever over
the reviews, photos or any other content of Google or of its users.
