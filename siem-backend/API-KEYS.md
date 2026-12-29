# API keys (VirusTotal and Shodan)

This file contains no keys. It explains where they go.

## Two ways to run the backend

| Mode | `OSINT_MOCK` | Keys needed | What you get |
|------|--------------|-------------|--------------|
| Mock (default) | `true` | None | Made-up VirusTotal / Shodan results. Good for a demo. |
| Real | `false` | Both | Real lookups for every IP you investigate. |

## Setup

1. Copy `.env.example` to a new file named `.env` in this folder.
2. Mock mode: nothing else to do. Run `npm start`.
3. Real mode: open `.env` and set

   ```
   VT_API_KEY=<your VirusTotal key>
   SHODAN_API_KEY=<your Shodan key>
   OSINT_MOCK=false
   ```

   then run `npm start`.

## Where to get a key

- VirusTotal: sign in, then <https://www.virustotal.com/gui/my-apikey>
- Shodan: sign in, then <https://account.shodan.io>

Both have a free plan. The free plans allow only a small number of lookups,
so real mode can hit the limit quickly on a busy dashboard.

## Keep the keys private

- `.env` holds the real keys and is listed in `.gitignore`. Never commit or
  upload it.
- GitHub's drag-and-drop upload ignores `.gitignore`. Check that `.env` is
  not in the folder you drag.
- `.env.example` must only ever hold placeholders.
- Never put a key in a README, a screenshot or source code.

## If a key was exposed

Anyone who has the key can make lookups on your account until the free
quota is used up, and the service may suspend the account for abuse.
Deleting the key from the file is not enough, because the old version
stays in the repository history. Reset the key on the site above so the
old one is cancelled, then put the new one in `.env`. If the site shows no
reset option, ask its support to cancel the old key.
