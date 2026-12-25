# Deploying matuku

This takes matuku from nothing to collecting zones, as korimako, kereru
and rootchanges went. It is done once. After that, every push to `main`
that passes the tests is deployed by GitHub Actions.

Cloudflare's dashboard changes often, so expect the odd menu to have
moved.

## 1. A placeholder Worker called matuku

In https://dash.cloudflare.com, **Compute**, **Workers & Pages**,
**Create application**, **Start with Hello World!**, named exactly
`matuku`. The first deploy from GitHub replaces its code.

The site's address is a custom domain on this Worker: **Settings**,
**Domains & Routes**, **Add**, **Custom domain**, `tldparams.org`, which
has to be a zone in the same account. Deploys leave it alone.

## 2. The CZDS username and password

In the `matuku` Worker, **Settings**, **Variables and Secrets**, **Add**,
type **Secret**, twice:

- `CZDS_USERNAME`: the e-mail address you sign in to
  https://czds.icann.org with.
- `CZDS_PASSWORD`: its password.

CZDS's API takes these alone, even for an account that needs a one-time
code to sign in on the web, so leave multi-factor authentication on. Its
documents do not say so, but it was tried on 25 December 2026.

Then **Deploy**. They go nowhere else: not into GitHub, nor into a chat.
Secrets added in the dashboard survive wrangler's deploys. If the
password changes, change it here too.

### Keys for zone transfers

Some registries want a TSIG key for a zone transfer. `transfers.json` has
each key's name and algorithm, and the name of the Worker secret that
holds the rest. Add each as a **Secret**, as above. The value is the key's
secret alone, in base64, without quotation marks:

- `TSIG_CH` and `TSIG_LI`: Switch publishes both, in the `secret` lines of
  the two key files at https://portal.switch.ch/pub/open-data/.

Until a secret is there, its zone is left out, and the log says `some
transfers wait for their secrets`.

## 3. The bucket and the database

In https://dash.cloudflare.com, under **Storage & databases**:

- **R2 object storage**, **Create bucket**, named exactly `matuku`,
  location automatic, storage class Standard. Leave public access off.
- **D1 SQL database**, **Create database**, named exactly `matuku`. Its
  page shows a **Database ID**, a UUID. It is not a secret: it goes into
  `wrangler.jsonc` as `database_id`.

## 4. The deploy token

These are Cloudflare's
[own steps](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
as they were in December 2026.

1. Your profile icon (top right), **Settings**, **User settings**,
   **API credentials**, **API tokens**, then **Create token**.
2. Name it `matuku GitHub Actions deploy`.
3. Under **Policies**, **Start from scratch**, then **Start with an
   Account policy**, for the Strandkip account only.
4. Set these four permissions, and no others:
   - **Workers Scripts**: Edit
   - **Containers**: Edit
   - **D1**: Edit
   - **Workers R2 Storage**: Edit
5. Choose a **Token expiration**. When it expires, deploys fail until
   there is a new one.
6. **Continue to summary**, check it, then **Create token**. Copy the
   token: it is shown once.

## 5. The repository's secrets

At https://github.com/strandkip/matuku/settings/secrets/actions, add two
with **New repository secret**:

- `CLOUDFLARE_API_TOKEN`: the token from step 4.
- `CLOUDFLARE_ACCOUNT_ID`: in Cloudflare's dashboard, press Cmd-K or
  Ctrl-K, type `Copy account ID`, and select the result.

## 6. Merge, and watch it deploy

Merge the pull request. Under the repository's **Actions** tab, the
**CI** run's **test** job runs, then **deploy**, which applies the
database's schema, builds the Container's image and sends it to
Cloudflare. The first time can take several minutes.

## 7. Watch it work

The Worker wakes at 17 minutes past each hour from 07:17 to 23:17 UTC,
and does its day's work the first time it can. In the `matuku` Worker,
open **Observability** (it may be called **Logs**). In order, expect:

- `checked in`, with how many zones CZDS offers the account, and which
  have arrived and left;
- `started the Container`;
- `could not read a zone`, for each that could not be, and why;
- `finished`, with how many zones were read, how many were not, and the
  CPU time used.

If it says `check-in failed`, it says why: HTTP 401 means that the
username or password is wrong. It tries three times a day and then waits
for the next, so as not to lock the account. A zone that could not be
read is tried again the next day, and that day is a gap.
