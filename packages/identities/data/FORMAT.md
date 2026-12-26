# Identity data format

One file per area (`*.txt`), UTF-8. `scripts/build.mjs` validates, merges and compiles them.

```
# a comment
@ nba                      <- base categories for the lines that follow (comma separated)
Stephen Curry | e |  | 2010,2020 | Golden State Warriors guard and record three-point shooter
Shaquille O'Neal | e | tv_personalities | 1990,2000 | Dominant NBA center turned TV analyst
```

Columns: `Name | difficulty | extra categories | decades | description`

- **Name**: the name most people use. No nicknames in brackets.
- **difficulty**: `e` easy (almost everyone at a US family party knows them), `m` medium, `h` hard.
  It is rated independently of the category: an NHL star that only hockey fans know is `h`.
- **extra categories**: comma separated ids beyond the `@` base, or empty.
- **decades**: decade(s) of peak fame from `1950,1960,1970,1980,1990,2000,2010,2020`, or empty
  (always empty for people whose fame predates 1950). For characters: decade of debut or peak.
- **description**: 3 to 12 words, factual, stable, no `|`. Shown as a hint, so never include the name.
  No claims that go stale ("current", "now", "is alive", "youngest ever", net worth).

The same person may appear in several files: the build merges them (union of categories and
decades, first description, easiest difficulty). Two different people or characters with one
name must be written differently.

Category ids:
nba wnba nfl mlb nhl college_basketball college_football soccer golf tennis olympics combat
all_athletes(only for sports with no category of their own, e.g. racing, skateboarding)
actors movie_stars tv_personalities movie_characters tv_characters comedians reality_tv
pop rappers country rock groups all_musicians(only for musicians with no category of their own)
youtubers influencers streamers social_media entrepreneurs public_figures
historical presidents world_leaders scientists inventors
fictional disney video_games superheroes cartoons
