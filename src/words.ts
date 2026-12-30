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
 * The words that the pages and their text twins share: days, shares, what
 * is known of a TLD's zone, why a pair would be denied, and the method.
 */

import { RESOLVER } from "./proof.ts";
import { ROOT, TRANSFERS, type Transfer } from "./transfers.ts";
import { key, tldOf, type Data, type Pair, type ProofRow, type Sighting,
    type Tld, type Value, type Watched } from "./data.ts";
import { WAYS } from "./examples.ts";
import type { Reason, Which } from "./iana.ts";
import type { Stand, Statement } from "./statements.ts";

export const SITE = "https://tldparams.org";
export const SOURCE = "https://github.com/strandkip/matuku";
export const DRAFT_NAME = "draft-jabley-regext-allowable-dnssec-parameters";
export const DRAFT = `https://datatracker.ietf.org/doc/${DRAFT_NAME}/`;
export const LICENCE = "https://creativecommons.org/licenses/by/4.0/";

// The post-quantum algorithms, a term of RFC 9794. IANA's registry does not
// say which they are.
export const POST_QUANTUM = new Set([18, 19]);
// PRIVATEDNS and PRIVATEOID (RFC 4034, appendix A.1.1), which could be of
// either kind. The same two numbers are for private use as digest types (RFC
// 9904).
export const PRIVATE_USE = new Set([253, 254]);

const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

// A day, YYYY-MM-DD, in words.
export function inWords(day: string): string {
	const [y, m, d] = day.split("-").map(Number);
	return `${d} ${MONTHS[m! - 1]} ${y}`;
}

export function atTime(ms: number): string {
	const s = new Date(ms).toISOString();
	return `${inWords(s.slice(0, 10))}, ${s.slice(11, 16)} UTC`;
}

export function count(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+$)/g, ",");
}

// A number short enough for a small box: 950, 3.1 k, 48 k, 2.1 M.
export function rough(n: number): string {
	for (const [size, unit] of [[1e6, "M"], [1e3, "k"]] as const) {
		// 999,950 and more would be written as 1,000 k.
		if (n < size * (size === 1e6 ? 0.9995 : 1))
			continue;
		const x = n / size;
		return `${x < 9.95 ? x.toFixed(1) : count(Math.round(x))} ${unit}`;
	}
	return String(n);
}

export function many(n: number, one: string, more = `${one}s`): string {
	return `${count(n)} ${n === 1 ? one : more}`;
}

// A share, as a whole per cent. The rarest pairs matter as much as any, and
// one never becomes 0%, nor all but one 100%.
export function share(n: number, of: number): string {
	if (n * 100 < of)
		return "<1%";
	return `${n === of ? 100 : Math.min(99, Math.round(100 * n / of))}%`;
}

export const kindOf = (v: Value): string =>
    v.which === "algorithms" ? "algorithm" : "digest type";

export const pairName = (algorithm: Value, digest: Value): string =>
    `${algorithm.value} ${algorithm.name} with ${digest.name}`;

const REASONS: Record<Reason, (v: Value) => string> = {
	"not-for-zone-signing": (v) =>
	    `${kindOf(v)} ${v.value} is not marked for zone signing`,
	"must-not-validate": (v) =>
	    `${kindOf(v)} ${v.value} MUST NOT be used for validation`,
	"must-not-delegate": (v) =>
	    `${kindOf(v)} ${v.value} MUST NOT be used for delegation`,
	"no-level": (v) =>
	    `${kindOf(v)} ${v.value} has no requirement level`,
};

export function why(denied: Value[]): string {
	return denied.flatMap((v) => v.deny.map((r) => REASONS[r](v)))
	    .join("; ");
}

// What IANA says of a value's use, as facts.
export function levels(v: Value): [string, string | null][] {
	return [[v.which === "algorithms" ? "signing" : "delegation", v.use],
	    ["validation", v.validate]];
}

// Whether we have no way to read a TLD's zone, and never have had.
export const noData = (t: Tld): boolean => t.lastOffered === null &&
    t.lastTried === null && t.lastRead === null;

// What a TLD's page asks of its registry, if we have no zone data.
// Joe chose this address for it (25 December 2026).
export const CONTACT = "jabley@strandkip.nl";
export const invitation = (tld: string): string[] => [
    `If you run ${zoneName(tld)}, please help us to fill in this page. You can let us ` +
    "read the zone, or count it yourself and send us only the totals."];

// How a registry can contribute: paragraphs, and commands or files to copy. In
// a paragraph, `this` is code and **this** matters most.
export const SCRIPT = `${SOURCE}/blob/main/container/ds-report.py`;
const RAW = "https://raw.githubusercontent.com/strandkip/matuku/main/" +
    "container/ds-report.py";
export type Part = string | { code: string };
export const CONTRIBUTE: { title: string; parts: Part[] }[] = [
	{ title: "Four ways", parts: [
	    "If you run a TLD, you can help us to show which DS algorithms and " +
	    "digest types it takes. Give us its zone through CZDS, or by a zone " +
	    "transfer, or count it yourself and send us the totals. The first two " +
	    "are best, since we can then prove what we show from the DNS. " +
	    "However we get it, we keep only totals and, for each pair of " +
	    "algorithm and digest type, one domain that proves it. The fourth way " +
	    "is for anyone with a domain."] },
	{ title: "1. CZDS", parts: [
	    "If your zone is in ICANN\u2019s Centralized Zone Data Service, " +
	    "https://czds.icann.org, please approve our request for it. If you " +
	    "cannot find one, write to us. We download each zone once a day."] },
	{ title: "2. A zone transfer (AXFR)", parts: [
	    "Let us transfer the zone once a day, some time after 07:17 UTC. " +
	    "Please use a TSIG key and not a list of addresses, since ours " +
	    "change. Write to us with the names of the servers, and the name and " +
	    "algorithm of the key. Do not send the secret by e-mail: we will agree " +
	    "a safe way."] },
	{ title: "3. Count it yourself", parts: [
	    `Our script, ${SCRIPT}, counts the DS records in a zone. It needs ` +
	    "Python 3.6 or later and nothing else, and it is short enough to read " +
	    "before you run it. We use it ourselves for every zone that we read.",
	    { code: `curl -O ${RAW}` },
	    "This prints the totals and sends nothing. Use whichever suits you, a " +
	    "transfer or a zone file:",
	    { code: "dig @server example axfr | python3 ds-report.py\n" +
		"named-compilezone -s full -o - example example.zone |\n" +
		"    python3 ds-report.py" },
	    "No domain name is in the output unless you add `--names`, which gives " +
	    "one example for each pair. With that, we can look it up and show the " +
	    "proof. Without it, we say that the totals are yours."] },
	{ title: "Sending the totals", parts: [
	    "Make a token:",
	    { code: "python3 ds-report.py --new-token token" },
	    "**The token is random. It is made on your own machine, and stored " +
	    "in the file `token` there and nowhere else.** What the script " +
	    "prints is its SHA-256, which is no secret.",
	    "Send us the SHA-256 and the names of your zones by e-mail, or in a " +
	    "pull request that adds them to " +
	    `${SOURCE}/blob/main/reporters.json, which is public:`,
	    { code: "{\n  \"by\": \"Example Registry\",\n" +
		"  \"zones\": [\"example\"],\n" +
		"  \"sha256\": \"the 64 digits that it printed\"\n}" },
	    "Once we have said yes, run this once a day, from cron for example. It " +
	    "sends exactly what it prints, with the token, over HTTPS. We check " +
	    "the token against its SHA-256 and do not store it:",
	    { code: "dig @server example axfr |\n" +
		"    python3 ds-report.py --zone example --send token" }] },
	{ title: "If you have several zones", parts: [
	    "If names are registered in zones below your TLD too, such as " +
	    "com.example, edu.example and org.example, list them all beside the " +
	    "one token, and report on each. `--skip` leaves your own zones out of " +
	    "the TLD\u2019s totals, so that only your registrants\u2019 names " +
	    "are counted:",
	    { code: "below='com.example edu.example org.example'\n" +
		"for zone in example $below\ndo\n" +
		"  dig @server \"$zone\" axfr |\n" +
		"      python3 ds-report.py --zone \"$zone\" --skip $below " +
		"--send token\ndone" },
	    "Each of them has a page here, and the TLD\u2019s own page adds them " +
	    "up."] },
	{ title: "4. Show us a domain", parts: [
	    "Do you have a domain whose DS record has an algorithm or a digest " +
	    "type that is rare in its TLD? Please send us a pull request that " +
	    "adds it to the list that we look up every day, " +
	    `${SOURCE}/blob/main/examples.json:`,
	    { code: "{\n  \"domain\": \"interesting.example\",\n" +
		"  \"how\": \"other\",\n" +
		"  \"notes\": \"Optional: how it got there, or anything else\",\n" +
		"  \"owner\": {\n    \"name\": \"Your Name\",\n" +
		"    \"email\": \"you@interesting.example\",\n" +
		"    \"credit\": false\n  }\n}" },
	    "`how` is how your DS record got into the registry\u2019s zone: " +
	    "`registrar`, `cds`, `cdnskey`, `other` or `unknown`. `notes` are in " +
	    "your own words, such as how it got there if it was in some other " +
	    "way. This site has them in its JSON only.",
	    "Set `credit` to true if you want us to thank you by name here. If " +
	    "not, this site shows neither your name nor your address, but " +
	    "**anyone can read the list on GitHub**, so leave out `email` if " +
	    "you would rather.",
	    "A reverse zone will do too, if its DS record is in a zone that a " +
	    "Regional Internet Registry runs.",
	    "Please add only domains of your own. If you would rather not use " +
	    "GitHub, write to us."] },
];

// The same without the marks, for plain text.
export const unmarked = (text: string): string => text.replace(/`|\*\*/g, "");

export const KINDS: Record<Statement["kind"], string> = {
    documentation: "Documentation", message: "Message", software: "Manual" };

// What a registry's statement says of the values, as titles and lists. What it
// does not mention, of those that the proposed rules would accept, is a list
// too: we read nothing into it, but it is worth seeing.
export function said(data: Data, s: Statement):
    { title: string; stand: Stand | null; values: Record<Which, Value[]> }[] {
	const { registries } = data;
	// The software's default is no word of the registry's on any value.
	if (s.kind === "software")
		return [];
	const lists = (of: (which: Which) => Value[]) => ({
	    algorithms: of("algorithms"), digests: of("digests") });
	const since = s.refuses?.since;
	return [
		{ title: "Accepted for new keys", stand: "accepts" as const,
		    values: lists((w) => s.accepts[w]
			.map((v) => registries.value(w, v))) },
		{ title: "No longer accepted for new keys" + (since === undefined ?
		    "" : `, since ${inWords(since)}`), stand: "refuses" as const,
		    values: lists((w) => (s.refuses?.[w] ?? [])
			.map((v) => registries.value(w, v))) },
		{ title: "Not mentioned", stand: null,
		    values: lists((w) => registries.accepted(w).filter((v) =>
			!s.accepts[w].includes(v.value) &&
			!s.refuses?.[w].includes(v.value))) },
	].filter((g) => g.values.algorithms.length + g.values.digests.length > 0);
}

// Where a statement is, after its title.
export const whereSaid = (s: Statement): string =>
    [s.section, ...(s.language === undefined ? [] : [`in ${s.language}`])]
	.filter((x) => x !== undefined).map((x) => `, ${x}`).join("") + "." +
    (s.dated === undefined ? "" : ` Dated ${inWords(s.dated)}.`) +
    ` We last checked it on ${inWords(s.checked)}.`;

// Registries that speak of a value, as the TLDs they speak for.
export const speakOf = (data: Data, v: Value, stand: Stand): string[] =>
    [...new Set(data.statements.filter((s) =>
	s[stand]?.[v.which].includes(v.value)).flatMap((s) => s.tlds))].sort();

// What is known of a TLD's zone, in sentences.
export function zoneState(t: Tld, asked: string | null): string[] {
	const said: string[] = [];
	if (noData(t))
		said.push("We have no zone data for it" + (isBelow(t.tld) ? "." :
		    ": CZDS has never offered us its zone, and we have no " +
		    "other way to read it."));
	else if (t.lastRead === null)
		said.push("Its zone has not been read yet.");
	else
		said.push(t.source === "registry" ?
		    "Its registry counts these itself, and last told us on " +
		    `${inWords(t.lastRead)}.` :
		    `Zone last read on ${inWords(t.lastRead)}.`);
	return [...said, ...troubles(t, asked)];
}

function troubles(t: Tld, asked: string | null): string[] {
	const said: string[] = [];
	if (t.lastTried !== null && t.why !== null)
		said.push(`On ${inWords(t.lastTried)} it could not be read.`);
	if (asked !== null && t.source === "czds" && t.lastOffered !== null &&
	    t.lastOffered < asked)
		said.push("CZDS has not offered it to us since " +
		    `${inWords(t.lastOffered)}.`);
	return said;
}

// Whether a TLD's page adds up what we have read in several zones, or in one
// that is not its own.
export const isSum = (data: Data): boolean =>
    data.zones.some((z) => isBelow(z.tld) && z.lastRead !== null) &&
    !isBelow(data.tlds[0]!.tld);

// The same as zoneState() of what a TLD's or a zone's page is about, with how
// many zones we have read.
export function state(data: Data): string[] {
	const t = data.tlds[0]!;
	if (!isSum(data))
		return zoneState(t, data.asked);
	const read = data.zones.filter((z) => z.lastRead !== null);
	const theirs = read.filter((z) => z.source === "registry").length;
	return [`We have read ${count(read.length)} of its ${
	    many(data.zones.length, "zone")}, last on ${inWords(t.lastRead!)}.`,
	    ...(theirs === 0 ? [] : [theirs === read.length ?
		"Its registry counts them itself." :
		`Its registry counts ${count(theirs)} of them itself.`]),
	    ...troubles(t, data.asked)];
}

// The proof to show for a pair in a TLD: its own zone's, or that of the largest
// zone that has one.
export const proofIn = (data: Data, proofs: ProofRow[], p: Pair):
    ProofRow | undefined => data.zones.map((z) => proofs.find((r) =>
	r.tld === z.tld && key(r) === key(p))).find((r) => r !== undefined);

// The registry's offer of a zone that we read by transfer, whose licence may
// want it to be credited.
export const offerOf = (t: Tld): Transfer | null => t.source !== "axfr" ?
    null : TRANSFERS.find((x) => x.zone === t.tld) ?? null;

export const offerWords = (x: Transfer): string =>
    "We read it by a zone transfer, which " + x.by + " offers" +
    (x.licence === undefined ? "" : `, under ${x.licence}`) + ".";

// A domain that we watch: how its DS records got in, and whose it is.
export const credit = (w: Watched): string => w.credit === null ? "" :
    ` Thanks to ${w.credit}.`;
// The zone that it is in, and who runs that if it is one for addresses.
export const whereIn = (w: Watched): string => w.zone === null ?
    "A reverse zone" : zoneName(w.zone) +
	(w.runBy === null ? "" : `, run by ${w.runBy}`);
export const wayIn = (w: Watched): string => `${whereIn(w)}. ${
    WAYS[w.how]}.${credit(w)}`;
export const WATCHED_PATH = "/ds/domains";
export const watchedProof = (name: string, p: Pair): string =>
    `/ds/domain/${name}/${key(p)}`;

// The proof of a pair that only domains that we watch have shown: the newest.
export const watchedProofIn = (data: Data, p: Pair, zone?: string):
    string | undefined => data.watched
	.filter((w) => zone === undefined || w.zone === zone)
	.flatMap((w) => w.spans.filter((s) => key(s) === key(p))
	    .map((s) => ({ at: s.provedAt, path: watchedProof(w.domain, s) })))
	.sort((a, b) => b.at - a.at)[0]?.path;

export const WATCHED_WORDS = "Each is looked up in the DNS every day. A bar is " +
    "a pair of algorithm and digest type that was there, and a bare line is a " +
    "time with no DS record.";
export const WATCHED_TERMS = "Names of domains here may not be used for " +
    "marketing.";
export const seenInWords = (zone: string, n: number): string =>
    `We look ${n === 1 ? "this domain" : "these domains"} up in the DNS each ` +
    `day. ${n === 1 ? "It shows" : "They show"} what ${zoneName(zone)} has ` +
    "published, and nothing about how common it is.";

// What to call a zone, and where its page and its proofs are.
export const isBelow = (zone: string): boolean => tldOf(zone) !== zone;
export const zoneName = (zone: string): string => zone === ROOT ?
    "The root zone" : isBelow(zone) ? zone : `.${zone}`;
export const zonePath = (zone: string): string => zone === ROOT ?
    "/ds/root" : `/ds/${isBelow(zone) ? "zone" : "tld"}/${zone}`;
export const pairPath = (p: Pair): string =>
    `/ds/pair/${p.algorithm}-${p.digestType}`;

// The zones in which a pair is seen, those with most of it first. The root zone is there if
// it has it, and is not a TLD.
export const whereSeen = (data: Data, p: Pair): Sighting[] =>
    [...data.root?.sightings ?? [], ...data.byZone, ...data.seenInWatched]
	.filter((s) => s.algorithm === p.algorithm &&
	    s.digestType === p.digestType)
	.sort((a, b) => b.delegations - a.delegations ||
	    (a.tld < b.tld ? -1 : 1));

// The reverse zones in which a pair is seen, and who runs each.
export const whereReverse = (data: Data, p: Pair):
    (Sighting & { runBy: string })[] => data.seenInReverse
	.filter((s) => key(s) === key(p))
	.map((s) => ({ ...s, runBy: data.watched.find((w) =>
	    w.zone === s.tld)!.runBy! }))
	.sort((a, b) => a.tld < b.tld ? -1 : 1);

export const REVERSE_WORDS = "Zones for IP addresses, each run by a Regional " +
    "Internet Registry (RIR). They count in no number of TLDs.";

// What the proposed rules would have a registry do with a pair.
export const ruling = (data: Data, p: Pair): string => {
	const denied = data.registries.denies(p);
	return denied.length === 0 ? "would have registries accept it." :
	    `would have registries deny it: ${why(denied)}.`;
};

// In how many TLDs a pair is seen.
export function seenWords(data: Data, p: Pair): string {
	const seen = whereSeen(data, p);
	if (seen.length === 0)
		return whereReverse(data, p).length === 0 ? "Not observed." :
		    "Not observed in any TLD.";
	const read = readTlds(data);
	const n = new Set(seen.map((s) => tldOf(s.tld))
	    .filter((t) => t !== ROOT)).size;
	return `Seen in ${count(n)} of ${data.there === null ?
	    `the ${many(read, "TLD")} read` : `the ${many(data.there, "TLD")
	    }, of which we have read ${count(read)}`}${
	    seen.some((s) => s.tld === ROOT) ? ", and in the root zone" : ""}.`;
}

export const proofPath = (tld: string, pair: string): string =>
    tld === ROOT ? `/ds/root/proof/${pair}` : `/ds/proof/${tld}/${pair}`;

export interface Tally extends Pair {
	tlds: number;
	// The first day it was seen anywhere.
	first: string;
}

// In how many TLDs each pair has been seen.
export function tally(sightings: Sighting[]): Map<string, Tally> {
	const all = new Map<string, Tally>();
	for (const s of sightings) {
		const k = `${s.algorithm}-${s.digestType}`;
		const t = all.get(k);
		if (t === undefined)
			all.set(k, { algorithm: s.algorithm,
			    digestType: s.digestType, tlds: 1, first: s.first });
		else {
			t.tlds++;
			if (s.first < t.first)
				t.first = s.first;
		}
	}
	return all;
}


export const readTlds = (data: Data): number =>
    data.tlds.filter((t) => t.lastRead !== null).length;

// Where an answer came from.
export const fromWhom = (server: string, zone: string): string =>
    server === RESOLVER ? `The public resolver ${server}` :
    `The ${isBelow(zone) ? "zone" : "TLD"}'s own server at ${server}`;

export type Passage = [string, string];

export const SEEN: Passage = ["What \u201cseen\u201d means",
    "A delegation in the TLD\u2019s zone had a DS record with that " +
    "algorithm and digest type, on at least one day that we read it. That " +
    "shows that the registry publishes it, not that it would accept a new " +
    "one today. \u201cNot observed\u201d does not mean \u201cnot " +
    "supported\u201d."];

export const RULES: Passage = ["What the proposed rules would accept and deny",
    `The proposed rules are those of section 5.2 of ${DRAFT_NAME}. By ` +
    "them, a registry should accept an algorithm if the IANA registry shows " +
    "it to be allowed for zone signing and does not say that it MUST NOT be " +
    "used for validation. A registry should accept a digest type if IANA " +
    "gives it a requirement level for both delegation and validation, and " +
    "neither is MUST NOT. Records in the IANA registries are refreshed when " +
    "zone data is retrieved, so what we show should be current guidance."];

export const SOURCES: Passage = ["Where the data comes from",
    "Once a day we read each zone that ICANN\u2019s Centralized Zone Data " +
    "Service (CZDS) offers us, keep the totals, and extract an example " +
    "domain name for each (algorithm, digest type, TLD) that we " +
    "subsequently look up in the DNS for the proof. Our access to zone data " +
    "through CZDS comes and goes over time. A TLD whose zone we have never " +
    "read shows as \u201cno information\u201d, unless its registry has said " +
    "what it accepts. Most country-code TLDs are " +
    "not in CZDS. Some registries offer their zones by zone transfer, and we " +
    "read those once a day too: each one\u2019s page says so. The root zone is " +
    "one of them, but it is not counted as a TLD. A registry may also count its " +
    "own zone and send us the totals, and its page says that too. IANA\u2019s list says " +
    "which TLDs there are. Some registries register names in zones below their " +
    "TLD too, such as com.example. A TLD counts once in every share, with all " +
    "of its zones that we have read added up, and its page shows them one by " +
    "one."];

export const WATCHED: Passage = ["Domains that we watch",
    "We look up a few domains by name each day, chosen by hand because their " +
    "owners made them public for this or agreed. It is the same proof as for " +
    "any other pair, and a pair that it shows counts as seen in the TLD. It " +
    "adds nothing to the number of domains, or of TLDs whose zones we have " +
    "read, and what it does not show stays as it was. We choose domains that " +
    "are unusual, so they say nothing of what is common. One may be a reverse " +
    "zone, for IP addresses. We show that under the zone that has its DS " +
    "record and the Regional Internet Registry that runs that zone, and it is " +
    "in no count of TLDs. If addresses have moved from one of those to " +
    "another, the DS record may have come from the other."];

export const STATED: Passage = ["What a registry says",
    "Some registries say which algorithms and digest types they accept, in " +
    "their documentation or in public messages. We show that apart from what " +
    "we have seen, with a link and a quotation, and it is never counted in a " +
    "total or a share. A registry\u2019s list of algorithms and its list of " +
    "digest types say nothing of which pairs it accepts, so neither do we."];

export const PROOFS: Passage = ["What a proof is",
    "For each (algorithm, digest type) pair seen in a TLD, we ask one of " +
    "the TLD\u2019s own servers for the SOA record of one domain name that " +
    "has it, as a resolver might. The server answers with a referral, which " +
    "has the signed DS records, and we validate those from the root " +
    "zone\u2019s keys. A server that also has the domain\u2019s own zone " +
    "gives no referral, so we ask it for the DS records. A Worker at " +
    "Cloudflare cannot reach some servers, and then we ask a public resolver " +
    "for the DS records, and the proof says so. We keep the first proof and " +
    "the latest, each with every answer needed to validate it again, so " +
    "nobody has to trust us or CZDS. A pair has no proof if the DS had gone " +
    "by the time we asked, or if no answer validated. " +
    "\u201cUnsupported\u201d means that a signature on the way has an " +
    "algorithm that we cannot check."];

export const TERMS: Passage = ["Terms",
    "Visualisations, analysis and totals are under CC BY 4.0: credit " +
    "tldparams.org. The proofs are not, since they name domains: they may " +
    "not be used for marketing or solicitation."];

export const METHOD: Passage[] = [SEEN, WATCHED, STATED, RULES, SOURCES, PROOFS,
    TERMS];
