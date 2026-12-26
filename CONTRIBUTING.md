# Contributing

Corrections, new countries, translations and code are all welcome. For anything larger than a
correction, open an issue first, so that no work is done twice or in vain.

## Report something

[Open an issue](https://github.com/meshno/meshno/issues/new/choose) for a wrong region, name, channel
or setting, or for something that does not work. No GitHub account? Use the email address on the
site's `About` page.

**Never post a password, a private key, or the position of someone's repeater.** A security problem goes
by the way in [SECURITY.md](SECURITY.md).

## Make a pull request

1. Fork the repository, and make a branch.
2. `npm ci`, and once `npx playwright install chromium`.
3. `npm run dev` shows the site. With `?simulate` it has a simulated radio (see the [README](README.md)).
4. Make the change, with its test, and change the chapter in `spec/` that it belongs to.
5. `npm run check` runs the checks; the same runs on the pull request. Changed a screen? Run its file in `e2e/` too, as `npx playwright test e2e/sheet.spec.ts`.

One subject for each pull request. Say what it changes and why, and add a picture if it changes what
people see. If it touches what is sent to a radio, say which radio and firmware you tried it on, or that
you did not. The rules for the code are in the [README](README.md).

## Correct a country

What a country has chosen is in `countries/<id>.json`: its regions, names, channels, settings and links.
The schema, `countries/country.schema.json`, says what each part means.

**In the browser**, with nothing to install: under `Something wrong?` on the country's page of the
site, `Correct it in the editor` opens the file as a form, says what is not valid, and leads you to a pull
request. If the check then fails on the recorded lists in `test/`, its summary shows what would change
in them; if that is what you meant, we record it.

**In a copy of the repository**, `npm run dev` and `/countries/editor.html` open the same editor.

- Every setting and distance has a `source`. Say where the new value comes from.
- These files are what a country's community has agreed on. Link to where it was discussed, or ask
  there first.
- A changed region, channel or setting shows up in the recorded lists in `test/`. `npx vitest run -u`
  records it, and the difference is then part of the pull request: check that it is what you meant.
- Files in `countries/<id>/` are generated. Change what makes them, in `tools/data/`, not the files.

## Add a country

It takes data and no change to the site's code. Open an issue first: the community has to agree on the
regions, and we can help with the rest. [Chapter 03](spec/03-countries.md) has it all.

1. **Agree on the convention**: which levels of regions there are, broad to narrow, what they are called
   on air, and how far outside one a repeater still carries it. Region names have at most 30 letters,
   digits or `-`, and are shared by every country on the site, so begin them with the country's code.
2. **Find the data**: areas, coast, territory and place names, from an official source or
   OpenStreetMap, under a licence that allows this. Note the licence and what it asks for.
3. **Make the data**: a script in `tools/data/`, as `se.ts` is for Sweden, that downloads it and
   writes `countries/<id>/`.
4. **Write the country's file**, `countries/<id>.json`; the editor can start one. Frequency,
   bandwidth, spreading factor and duty cycle have no default, and need a source.
5. **List it** in `countries/index.json`, and make the airports again: `node tools/data/airports.ts`.
6. **Record the names**: `npx vitest run -u`, and read the lists through.
7. `npm run check` says in plain words what is missing or wrong.

A country's file has no personal names, accounts, addresses or positions of private operators.

## Translate

Every text of the site is in `src/text/`. There is no translation yet; open an issue if you want to
make the first in your language.

## Licence

What you contribute is under the licence of the project, the [GNU AGPL, version 3 only](LICENSE), and
data under that of its source. By making a pull request you say that you have the right to give it.
Your name and email in a commit are public: GitHub can
[keep your email private](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address).

Be kind: the [code of conduct](CODE_OF_CONDUCT.md) holds here.
