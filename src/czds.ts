/*
 * Copyright (c) 2026 Joe Abley
 *
 * Permission to use, copy, modify, and distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * Where any part of this software is not protected by copyright, the
 * author claims no rights in it, and anyone may use, copy, modify and
 * distribute it for any purpose without restriction. The disclaimer
 * above applies to it too.
 */

/*
 * CZDS, ICANN's Centralized Zone Data Service: getting a token with the
 * account's username and password, and the list of zones the account may
 * download. Its API is version 1.0.9 of
 * https://raw.githubusercontent.com/icann/czds-api-client-java/master/docs/ICANN_CZDS_api.pdf
 * The zones themselves are fetched by the Container.
 */

export const AUTHENTICATE = "https://account-api.icann.org/api/authenticate";
export const LINKS = "https://czds-api.icann.org/czds/downloads/links";

// CZDS turns away requests without one of the form product/version.
export const USER_AGENT = "matuku/0.1 (+https://github.com/strandkip/matuku)";

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

// Something CZDS said or did that ends a check-in. Its message never
// holds the credentials, the token or what CZDS sent.
export class CzdsError extends Error {
}

const MAX_BODY = 1024 * 1024;

async function ask(fetch: Fetch, what: string, url: string,
    init: RequestInit): Promise<unknown> {
	let answer: Response;
	let text: string;
	try {
		// Redirects are not followed: none is expected, and the
		// credentials must not go anywhere else.
		answer = await fetch(url, { ...init, redirect: "manual",
		    signal: AbortSignal.timeout(60_000) });
		if (answer.status !== 200) {
			await answer.body?.cancel();
			throw new CzdsError(`${what}: HTTP ${answer.status}`);
		}
		text = await answer.text();
	} catch (e) {
		if (e instanceof CzdsError)
			throw e;
		throw new CzdsError(`${what}: no answer`);
	}
	if (text.length > MAX_BODY)
		throw new CzdsError(`${what}: the answer is too long`);
	try {
		return JSON.parse(text);
	} catch {
		throw new CzdsError(`${what}: the answer is not JSON`);
	}
}

// A new token, good for 24 hours.
export async function authenticate(fetch: Fetch, username: string,
    password: string): Promise<string> {
	const answer = await ask(fetch, "authentication", AUTHENTICATE, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"Accept": "application/json",
			"User-Agent": USER_AGENT,
		},
		body: JSON.stringify({ username, password }),
	});
	const token = (answer as { accessToken?: unknown } | null)?.accessToken;
	// The characters of a bearer token, RFC 6750 section 2.1.
	if (typeof token !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/.test(token))
		throw new CzdsError("authentication: no token in the answer");
	return token;
}

// The zones the account may download, by TLD, each with its URL.
export async function offered(fetch: Fetch, token: string):
    Promise<Map<string, string>> {
	const answer = await ask(fetch, "the list of zones", LINKS, {
		headers: {
			"Authorization": `Bearer ${token}`,
			"Accept": "application/json",
			"User-Agent": USER_AGENT,
		},
	});
	if (!Array.isArray(answer))
		throw new CzdsError("the list of zones: not a list");
	const zones = new Map<string, string>();
	for (const link of answer) {
		const zone = typeof link === "string" ? zoneOf(link) : null;
		// One link we cannot read means that we do not understand
		// the list, and would report zones as gone that are not.
		if (zone === null)
			throw new CzdsError("the list of zones: " +
			    "a link that is not to a zone");
		zones.set(zone, link);
	}
	// More likely a fault than every approval ending at once.
	if (zones.size === 0)
		throw new CzdsError("the list of zones: empty");
	return zones;
}

// The TLD that a download link is for, or null if it is not a link to
// ICANN's own servers, where alone the token may go.
export function zoneOf(link: string): string | null {
	const m = /^https:\/\/([a-z0-9-]+\.)+icann\.org\/[A-Za-z0-9/_-]*\/([a-z0-9-]{1,63})\.zone$/
	    .exec(link);
	return m === null ? null : m[2]!;
}
