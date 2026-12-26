# Legal and support text

**These are drafts.** They describe what the app does today, but no lawyer has reviewed them and they are not legal advice. Have them reviewed before you publish the app.

One source, three places: `npm run site` turns these files into the website pages and into `apps/mobile/src/config/legal.json`, which the app shows offline.

Before publishing, fill in `site.config.json` in the repository root: your legal name or company, support email, website address, postal address (if needed) and governing law. The build warns while any of them is empty, and `npm run site -- --release` refuses to build.

Change these pages whenever the app's behaviour changes, especially when you add an SDK or start collecting something new.

| File | Page |
| --- | --- |
| privacy.md | Privacy Policy |
| terms.md | Terms of Use (includes the license, premium and ads terms) |
| acceptable-use.md | Content rules and how to report |
| copyright.md | Copyright and other rights complaints |
| advertising.md | How ads work, and rules for sponsors |
| support.md | Help, FAQ and contact |

No separate EULA is included. Apple applies its standard EULA when you do not supply one; the Terms link to it.
