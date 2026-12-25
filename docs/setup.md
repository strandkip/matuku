# Deploying matuku

This takes matuku from nothing to the trial run, as korimako, kereru
and rootchanges went. It is done once. After that, every push to `main`
that passes the tests is deployed by GitHub Actions.

Cloudflare's dashboard changes often, so expect the odd menu to have
moved.

## 1. A placeholder Worker called matuku

In https://dash.cloudflare.com, **Compute**, **Workers & Pages**,
**Create application**, **Start with Hello World!**, named exactly
`matuku`. The first deploy from GitHub replaces its code.

## 2. The CZDS username and password

In the `matuku` Worker, **Settings**, **Variables and Secrets**, **Add**,
type **Secret**, twice:

- `CZDS_USERNAME`: the e-mail address you sign in to
  https://czds.icann.org with.
- `CZDS_PASSWORD`: its password.

Then **Deploy**. They go nowhere else: not into GitHub, nor into a chat.
Secrets added in the dashboard survive wrangler's deploys. If the
password changes, change it here too.

## 3. The deploy token

Your profile (top right), **API Tokens**, **Create Token**, and the
**Edit Cloudflare Workers** template. Of its permissions, only this one
is needed, and one has to be added:

- Account, **Workers Scripts**: Edit
- Account, **Containers**: Edit

The others can be removed. Account resources: the Strandkip account
only. Zone resources: none are needed. Name it `matuku GitHub Actions
deploy`, and copy it: it is shown once.

## 4. The repository's secrets

At https://github.com/strandkip/matuku/settings/secrets/actions, on the
**Secrets** tab, add two repository secrets:

- `CLOUDFLARE_API_TOKEN`: the token from step 3.
- `CLOUDFLARE_ACCOUNT_ID`: the 32 hexadecimal digits after
  `dash.cloudflare.com/` in the address bar.

## 5. Merge, and watch it deploy

Merge the pull request. Under the repository's **Actions** tab, the
**CI** run's **test** job runs, then **deploy**, which builds the
Container's image and sends it to Cloudflare. The first time can take
several minutes.

## 6. Read the results

The Worker wakes at 17 minutes past each hour from 07:17 to 23:17 UTC,
and does its day's work the first time it can. In the `matuku` Worker,
open **Observability** (it may be called **Logs**). In order, expect:

- `checked in`, with how many zones CZDS offers the account, and any
  zone wanted for the trial that is not among them;
- `started the Container`;
- `read a zone`, for `museum` within minutes, and for `com` perhaps an
  hour later, with its counts;
- `finished`, with the CPU time used.

If it says `check-in failed`, it says why: HTTP 401 means that the
username or password is wrong. It tries three times a day and then waits
for the next, so as not to lock the account. A zone that could not be
read is tried again a day later, three times in all. Once both zones have
been read, it goes on checking in each day, and downloads nothing.

The zones to read are `ZONES` in `wrangler.jsonc`.
