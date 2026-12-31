# Public site and SquareSpace migration (#59)

Tracks what is left before the new public site can replace `pechakuchaavl.org`. Update it as
requirements turn up.

## The new site

`website/` is a React app on Tailwind CSS 4, using Catalyst components and Application UI block
layouts. (The local Tailwind Plus copy has no Marketing blocks.) It reads the public API only.

| Path | Shows | Comes from |
| --- | --- | --- |
| `/` | Next night, the format, past nights, sponsors | Events, Sponsors |
| `/events` | Upcoming nights and a searchable archive by year | Events |
| `/events/{slug}` | Poster, times, venue, visitor notes, lineup | Event, Venues, Presenters |
| `/about` | What is PechaKucha? | Fixed text |
| `/be-a-presenter` | Invitation and the proposal form | Fixed text |
| `/sponsors` | Levels, prices and current sponsors | Fixed text, Sponsors |
| `/organizers` | Everyone with organizer or admin access | User profiles |
| anything else | A redirect from CloudFront, or "Page not found" | Website: Redirects |

An event appears only after **Publish Program**. A confirmed presenter appears unless hidden from the
program, with their bio and headshot for that event (else their profile photo).

The fixed text was copied from the live site on 2026-12-31. Change it in `website/src/pages/`.

Organizers are listed from their own profiles: name, bio and photo. No pronouns, social links or
contact details are published for organizers or presenters. To leave someone off, they must not hold organizer or admin access.

### Added on the management side

- No talk titles or descriptions appear before a show. Afterwards, a talk's title is shown once the
  presenter has supplied it for the YouTube video.
- Food truck and accessibility notes are now public. **Check existing values before publishing.**
- Venue address is shown, matched from the venue by name. Venue notes stay private.
- The Website screen manages redirects only. The page editor and the sponsor list are gone from it:
  sponsors already stored still show on the website, and the API for them remains.
- A ticket link or public description can now be removed.

## Dev preview

`https://dev.pechakuchaavl.org`, deployed by the dev workflows. **Not live until the branch is first
deployed**: run Manual Deploy to Dev with `backend` and `frontend` selected (it applies Terraform
first). That first apply also replaces dev's CloudFront certificate to add the new name.

## Cutover checklist

- [ ] Run the data migration (below) and have an organizer review it.
- [ ] Have each organizer fill in their profile bio and photo. The live organizers page has text for
      Jay, Kate and Megan.
- [ ] Enter the redirects (below).
- [ ] Apply Terraform: the apex distribution now serves `index.html` for unknown paths, which the
      site's addresses depend on.
- [ ] Handle `www.pechakuchaavl.org`. The certificate and distribution cover only the apex.
- [ ] Enable the apex Route 53 alias, with a rollback plan (point DNS back at SquareSpace).
- [ ] Keep SquareSpace running until images are copied and the new site is checked.

## Not built yet

- [ ] **Link previews and search.** The site renders in the browser, so shared links show the same
      title and description for every page, with no image. SquareSpace gives each event its own.
      Needs prerendering at build or publish time, or an edge function. Also add `sitemap.xml`.
      **Decide before cutover.**
- [ ] Analytics, if anyone uses SquareSpace's today.

## Redirects

Managed on the Website screen, one row each: From, To and Temp (a 302 in place of a 301).
CloudFront answers them with real 301s and 302s before the site loads. As on SquareSpace,
addresses are case-sensitive, a trailing slash and any query string are dropped, and the website's
own pages can't be redirected. SquareSpace's `[name]` placeholder is not supported.

- [ ] Export SquareSpace's full list (Developer Tools → URL Mappings). Only these could be found from
      outside:

| Address | Goes to |
| --- | --- |
| `/apply`, `/present` | `https://docs.google.com/forms/d/e/1FAIpQLSdRiK9HGXSLJb1V2AVy2_gP3ililgQaiyHs2z07gghzIzCGNw/viewform` |
| `/tickets`, `/attend` | `https://www.universe.com/pkn_avl` |
| `/slides` | `https://forms.gle/JUc3j33ncMdV1Zbq7` |
| `/video` | `https://www.youtube.com/@pknavl/videos` |

## Data migration

Not started. Figures below are from the live site on 2026-12-30.

### What is there

| Content | Amount | Notes |
| --- | --- | --- |
| Event pages | 33 | Volumes 10–43; no 28 in the sitemap, and nothing before 10 |
| Images on event pages | about 280 | Posters, headshots, a few others |
| Presenter bios | at least 114 | Older pages use other markup and need their own parsing |
| Current sponsors | 1 | `/our-current-sponsors` |
| Sponsorship levels | 3 | `/sponsors`: Community, Organizing, Presenting, with prices |
| Organizers | 3 | Photo and bio each, to enter on their profiles |

### Organizers' own records

The organizers have a spreadsheet or Google Form responses with the details presenters supplied for
past events. Use it alongside the site: it can fill in Volume 39, whose page was never updated (the
night did happen), and may hold talk titles, emails and lineups the site lacks.

- [ ] Get an export and check its columns and which volumes it covers.
- [ ] Decide which source wins where the two disagree.
- It will hold personal details. Keep it out of this repository.

### How to extract

- `https://pechakuchaavl.org/sitemap.xml` lists the pages and their images.
- SquareSpace returns JSON for `?format=json`, but `robots.txt` disallows it to crawlers. As the
  site's owners we can choose to use it, or use SquareSpace's XML export (check that it includes
  events), or parse the HTML.
- Markup differs by era: map links for the venue (8 pages), names as `h2` headings or plain
  paragraphs, poster filenames with no convention.
- Copy every image into the uploads bucket under `public/`. Nothing may keep pointing at
  `images.squarespace-cdn.com`.

### Field mapping

| SquareSpace | New record |
| --- | --- |
| URL's last segment | `Event.slug`, unchanged so old links work |
| Title, e.g. "Volume 29 : Craft Edition" | `name`, `volumeNumber`, `isVolume` |
| Publish date | `date` (stored at noon UTC). **Verify it is the show date** |
| Venue and address in the body | `venueName`; a `VenueRecord` holding the address |
| "Doors", "Show" lines | `doorsTime`, `eventStartTime` (24-hour) |
| Food truck line | `foodTruckInfo` |
| Intro, musical guest, intermission text | `publicDescription` (plain text) |
| Posters | `posters[]` slots; also `posterImageUrl` from the landscape one |
| Presenter name, headshot, bio | A user with status `contact`, and a `PresenterOnEvent` |
| Order on the page | `orderIndex` (zero-padded) |
| Talk title, where the bio names it | `Presentation.title`, 100 characters at most (by hand) |
| Sponsor blocks | `SponsorRecord` |

### Rules the importer must follow

- Write through the repository, **not** the app API. Creating an event there generates tasks and
  reminders, and confirming a presenter creates an account and emails them.
- Set `programPublishedAt`, `status: completed`, `pipelineStatus: confirmed` and
  no `hiddenFromProgram` on past events. Do not copy a ticket link.
- A scheduled job asks active users to title their talk for 30 days after a night. Contacts are not
  asked, but if a recent night is imported, expect it to create tasks for anyone with an account.
- **Do not publish email addresses.** Eight older pages print presenters' addresses (45 in all).
  Strip them from bios.
- Bios are limited to 900 characters by the app. At least 12 are longer. The importer can store
  them, but the next edit would be refused: raise the limit or shorten them.
- **Past presenters appear on the Contacts page.** Import them as contacts and do not set
  `archivedAt`, which would hide them. Their history shows as "Presented at …". Adding an email to
  one later does not invite them to past nights.
- One person often presented more than once. Match by name (and email where known), and have a
  person review the matches.
- Be safe to run again: derive IDs from the source, so a rerun updates instead of duplicating.
- Offer a dry run that reports what it could not parse.

### Old addresses built into the site

`/home`, `/what-is-pecha-kucha`, `/our-current-sponsors`, `/sponsors-2`, and dated event addresses such
as `/events/2017/11/30/volume-18`. `/events`, `/events/{slug}`, `/be-a-presenter`, `/sponsors` and
`/organizers` keep their paths. Some slugs are odd (`tonights-event` is Volume 29); they are kept so
links survive.

## Questions for the organizers

1. Did Volume 28, and Volumes 1–9, happen? Is there material for them elsewhere?
2. Are the sponsorship prices current?
