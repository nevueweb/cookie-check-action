# Cookies before you click

A GitHub Action that opens your page in Chrome, clicks nothing, waits a few seconds and lists the cookies it finds. If there are more than you allow, the build fails.

Cookies tend to arrive with somebody else's script. A chat widget here, a video there, and one day your cookie banner is asking about cookies that were set before it appeared. This tells you on the pull request.

```yaml
name: Cookies
on: [pull_request]
jobs:
  cookies:
    runs-on: ubuntu-latest
    steps:
      - uses: nevueweb/cookie-check-action@v1
        with:
          url: https://example.com
          max-cookies: 2
```

The run's summary shows a table like this one, from notion.com on December 29, 2026:

| Cookie | Set for | Lasts |
|---|---|---|
| notion_check_cookie_consent | notion.com | 1 day |
| __cf_bm | notion.com | less than a day |

## Settings

| Name | What it does | If you leave it out |
|---|---|---|
| `url` | The page to open. Put several on separate lines | Required |
| `max-cookies` | How many cookies a page may set before a click | `0` |
| `ignore` | Names that do not count, separated by commas. `session_*` matches everything that starts with `session_` | None |
| `wait` | Seconds to wait after the page has loaded, up to 60 | `8` |

Two results can be used by later steps: `cookies`, the highest count of all pages, and `report`, everything it found as JSON.

To check a preview on your own machine, start it in an earlier step and give `http://localhost:3000` as the `url`.

## Without GitHub

You need Node 20 or newer and Chrome.

```sh
npx github:nevueweb/cookie-check-action https://example.com --max 2
```

## What it cannot tell you

- **It is one visit, from one place.** Many sites treat visitors from Europe differently, and GitHub does not promise where its machines are.
- **Some sites turn robots away.** A page that answers 403 fails the check. It never counts as a page without cookies.
- **It counts cookies and nothing else.** Local storage and fingerprinting are not looked at.
- **A cookie is not a verdict.** Some are needed for the page to work. Which ones need consent is a question for your lawyer.

## Where this comes from

We counted the cookies that 31 well-known websites set before anybody clicks. The median was 59. [The study](https://nevue.io/research/cookies-before-you-click) has the table and how we counted.

Made by [Nevue](https://nevue.io), web analytics that shows where your customers come from and sets no cookies. For a quick look at one page without installing anything, there is a [free check](https://nevue.io/tools/site-check).

MIT license.
