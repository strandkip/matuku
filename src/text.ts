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
 * The pages as plain text, and as JSON.
 */

import { key, type Data, type Pair, type ProofRow, type Sighting, type Tld,
    type Value } from "./data.ts";
import type { Stored } from "./site.ts";
import { atTime, CONTACT, count, DRAFT, fromWhom, invitation, inWords, kindOf,
    levels, LICENCE, many, METHOD, noData, offerOf, offerWords, pairName, pairPath, PRIVATE_USE,
    proofPath, readTlds, ruling, said, seenWords,
    SITE, speakOf, tally, whereSaid, whereSeen, why, zoneName, zonePath, zoneState } from "./words.ts";

// Columns lined up, the first to the left and the others too, with no
// blanks at the ends of lines.
function table(rows: string[][]): string {
	const widths = rows[0]!.map((_, i) =>
	    Math.max(...rows.map((r) => r[i]!.length)));
	return rows.map((r) => r.map((c, i) => c.padEnd(widths[i]!)).join("  ")
	    .trimEnd()).join("\n") + "\n";
}

function wrap(text: string): string {
	const lines = [""];
	for (const word of text.split(" ")) {
		const line = lines.at(-1)!;
		if (line !== "" && line.length + 1 + word.length > 72)
			lines.push(word);
		else
			lines[lines.length - 1] = line === "" ? word :
			    `${line} ${word}`;
	}
	return lines.join("\n") + "\n";
}

const verdict = (data: Data, p: Pair): string => {
	const denied = data.registries.denies(p);
	return denied.length === 0 ? "accept" : `deny: ${why(denied)}`;
};

const names = (data: Data, p: Pair): string[] => [String(p.algorithm),
    data.registries.value("algorithms", p.algorithm).name,
    String(p.digestType), data.registries.value("digests", p.digestType).name];

const TERMS_LINE = `CC BY 4.0, ${LICENCE}\n`;

export function front(data: Data): string {
	const there = data.there;
	const pairs = [...tally(data.sightings).values()].sort((a, b) =>
	    a.algorithm - b.algorithm || a.digestType - b.digestType);
	return `DS parameters across the TLDs\n${SITE}/\n\n` + wrap(
	    `The ${many(readTlds(data), "TLD")} whose zones we have read` +
	    `${there === null ? "" : `, of ${count(there)}`}, and in ` +
	    "how many of them each pair of algorithm and digest type is seen; " +
	    "and whether the proposed rules would have registries accept it. " +
	    "Method: " +
	    `${SITE}/method.txt`) + "\n" + table([["ALG", "NAME", "DIGEST",
	    "NAME", "TLDS", "FIRST", "PROPOSED"], ...pairs.map((p) =>
		[...names(data, p), String(p.tlds), p.first, verdict(data, p)])]) +
	    "\nTo be accepted, but not observed anywhere:\n" +
	    [...data.registries.accepted("algorithms"),
		...data.registries.accepted("digests")].filter((v) =>
		!data.sightings.some((s) => (v.which === "algorithms" ?
		    s.algorithm : s.digestType) === v.value))
		.map((v) => `  ${kindOf(v)} ${v.value} ${v.name}\n`).join("") +
	    `\nThe proposed rules: ${DRAFT}\n` +
	    `One TLD: ${SITE}/ds/tld/com.txt\n${TERMS_LINE}`;
}

export function everyTld(data: Data): string {
	const list = (s: number[]) => [...new Set(s)].sort((a, b) => a - b)
	    .join(",") || "-";
	const seen = new Map<string, Sighting[]>();
	for (const s of [...data.root?.sightings ?? [], ...data.sightings])
		seen.set(s.tld, [...seen.get(s.tld) ?? [], s]);
	return `All TLDs, and what we have seen in each\n\n` + table([["TLD",
	    "LAST READ", "DELEGATIONS", "SIGNED", "ALGORITHMS", "DIGEST TYPES"],
	    ...[...data.root === null ? [] : [data.root.zone],
		...data.tlds].map((t) => {
		const s = seen.get(t.tld) ?? [];
		return [t.tld, t.lastRead ?? "never",
		    String(t.delegations ?? "-"), String(t.signed ?? "-"),
		    list(s.map((x) => x.algorithm)),
		    list(s.map((x) => x.digestType))];
	    })]) + (data.statements.length === 0 ? "" :
	    "\nWhat registries say they accept for new keys\n\n" +
	    table([["TLD", "ALGORITHMS", "DIGEST TYPES"],
		...data.statements.flatMap((x) => x.tlds.map((tld) => [tld,
		    list(x.accepts.algorithms), list(x.accepts.digests)]))])) +
	    `\n${TERMS_LINE}`;
}

function statements(data: Data): string {
	return data.statements.map((s) => "What the registry says, and not what " +
	    "we have seen\n\n" + said(data, s).map(({ title, values }) =>
	    `${title}:\n` + [...values.algorithms, ...values.digests].map((v) =>
		`  ${kindOf(v)} ${v.value} ${v.name}\n`).join("")).join("\n") +
	    "\n" + wrap(`${s.kind === "message" ? "Message" : "Documentation"
	    } from ${s.by}: ${s.title}${whereSaid(s)}`) + `${s.url}\n\n` +
	    wrap(`\u201c${s.quotation}\u201d`) + (s.translation === undefined ? "" :
	    wrap(`Our translation: ${s.translation}`)) + "\n").join("");
}

export function oneTld(data: Data, t: Tld, proofs: ProofRow[]): string {
	const proved = new Map(proofs.map((p) => [key(p), p]));
	const offer = offerOf(t);
	return `${zoneName(t.tld)}\n${SITE}${zonePath(t.tld)}\n\n` +
	    wrap(zoneState(t, data.asked).join(" ")) + "\n" +
	    statements(data) +
	    (noData(t) ? invitation(t.tld).map((p) => `${wrap(p)}\n`).join("") +
		`${CONTACT}\n\n` : "") +
	    (offer === null ? "" : `${wrap(offerWords(offer))}${offer.offered}\n\n`) +
	    (data.sightings.length === 0 ? "Nothing observed.\n" :
	    table([["ALG", "NAME", "DIGEST", "NAME", "DELEGATIONS", "FIRST",
		"LAST", "PROOF", "PROPOSED"], ...data.sightings.map((s) => {
		const p = proved.get(key(s));
		return [...names(data, s), count(s.delegations), s.first, s.last,
		    p === undefined ? "-" :
		    new Date(p.lastAt).toISOString().slice(0, 10),
		    verdict(data, s)];
	    })])) + `\nProofs: ${SITE}${proofPath(t.tld, "ALG-DIGEST")}.txt\n` +
	    TERMS_LINE;
}

export function oneValue(data: Data, v: Value): string {
	const mine = data.sightings.filter((s) => (v.which === "algorithms" ?
	    s.algorithm : s.digestType) === v.value);
	return `${kindOf(v)} ${v.value}, ${v.name}\n`.replace(/^./, (c) =>
	    c.toUpperCase()) + "\n" + wrap(`IANA: ${v.description}; ${levels(v)
	    .map(([what, level]) => `${what} ${level ?? "no level"}`)
	    .join(", ")}. ` + (v.deny.length === 0 ?
	    "The proposed rules would have registries accept it." :
	    `The proposed rules would have registries deny it: ${why([v])}.`)) + "\n" +
	    (mine.length === 0 ? "Not observed.\n" : table([["TLD", "ALG", "NAME",
		"DIGEST", "NAME", "FIRST", "LAST"], ...mine.map((s) =>
		[s.tld, ...names(data, s), s.first, s.last])])) +
	    (["accepts", "refuses"] as const).map((stand) => {
		const tlds = speakOf(data, v, stand);
		return tlds.length === 0 ? "" : "\n" + wrap(
		    `Registries that say they ${stand === "accepts" ?
			"accept it" : "no longer accept it for new keys"}: ${
			tlds.map((t) => t === "." ? "the root zone" : t)
			    .join(", ")}.`);
	    }).join("") + `\n${TERMS_LINE}`;
}

export function onePair(data: Data, p: Pair, proofs: Map<string, ProofRow>):
    string {
	const seen = whereSeen(data, p);
	return `${pairName(data.registries.value("algorithms", p.algorithm),
	    data.registries.value("digests", p.digestType))}\n${SITE}${
	    pairPath(p)}\n\n` + wrap(`${seen.length === 0 ? "Not observed." :
	    seenWords(data, seen)} The proposed rules ${ruling(data, p)}`) + "\n" +
	    (seen.length === 0 ? "" : table([["TLD", "DELEGATIONS", "FIRST",
		"LAST", "PROOF"], ...seen.map((s) => {
		const proof = proofs.get(s.tld);
		return [s.tld, count(s.delegations), s.first, s.last,
		    proof === undefined ? "-" :
		    `${SITE}${proofPath(s.tld, key(p))}.txt`];
	    })]) + "\n") + TERMS_LINE;
}

export function proof(data: Data, tld: string, p: Pair, first: Stored,
    latest: Stored): string {
	const { registries } = data;
	const shown = (s: Stored, title: string) => `${title}: ${atTime(s.at)}\n` +
	    `From: ${fromWhom(s.server)}\nVerdict: ${s.verdict}\n\n` +
	    `${s.records.join("\n")}\n\n`;
	return `${zoneName(tld)}: ${pairName(registries.value("algorithms", p.algorithm),
	    registries.value("digests", p.digestType))}\n\n${
	    wrap(latest.notice)}\n${shown(latest, "Latest proof")}${
	    first.at === latest.at ? "" : shown(first, "First proof")
	    }Every answer: ${SITE}${proofPath(tld, key(p))}/latest.json\n`;
}

export function method(): string {
	return METHOD.map(([title, text]) => `${title}\n\n${wrap(text)}`)
	    .join("\n") + `\nThe proposed rules: ${DRAFT}\n`;
}

// JSON

const about = { source: SITE, licence: LICENCE,
    notObserved: "does not mean not supported" };

const valueJson = (v: Value) => ({ value: v.value, name: v.name,
    description: v.description,
    ...Object.fromEntries(levels(v).map(([w, l]) => [w, l])),
    proposed: v.deny.length === 0 ? "accept" : "deny", because: v.deny });

export function frontJson(data: Data): unknown {
	const { registries } = data;
	const seen = (which: Value["which"]) => {
		const values = new Set([...registries.accepted(which)
		    .map((v) => v.value), ...PRIVATE_USE, ...data.sightings.map((s) =>
			which === "algorithms" ? s.algorithm : s.digestType)]);
		return [...values].sort((a, b) => a - b)
		    .map((v) => valueJson(registries.value(which, v)));
	};
	return { ...about, asked: data.asked, tldsInRootZone: data.there,
	    tldsRead: readTlds(data),
	    iana: { algorithms: registries.algorithms.updated,
		digestTypes: registries.digests.updated },
	    algorithms: seen("algorithms"), digestTypes: seen("digests"),
	    pairs: [...tally(data.sightings).values()].map((p) => ({ ...p,
		proposed: registries.denies(p).length === 0 ? "accept" : "deny" })),
	    tlds: data.tlds.map((t) => ({ tld: t.tld, lastRead: t.lastRead,
		source: t.source, lastOffered: t.lastOffered,
		delegations: t.delegations,
		signed: t.signed })),
	    statements: data.statements };
}

const proofJson = (s: Sighting, p: ProofRow | undefined) =>
    p === undefined ? null : { first: new Date(p.firstAt).toISOString(),
	latest: new Date(p.lastAt).toISOString(), verdict: p.lastVerdict,
	url: `${SITE}${proofPath(s.tld, key(s))}/latest.json` };

export function oneTldJson(data: Data, t: Tld, proofs: ProofRow[]): unknown {
	const proved = new Map(proofs.map((p) => [key(p), p]));
	return { ...about, ...t, offer: offerOf(t), statements: data.statements,
	    pairs: data.sightings.map((s) => {
		const { tld: _, ...rest } = s;
		const p = proved.get(key(s));
		return { ...rest,
		    proposed: data.registries.denies(s).length === 0 ? "accept" :
			"deny",
		    proof: proofJson(s, p) };
	}) };
}

export function onePairJson(data: Data, p: Pair,
    proofs: Map<string, ProofRow>): unknown {
	return { ...about, algorithm: valueJson(data.registries.value(
	    "algorithms", p.algorithm)), digestType: valueJson(
	    data.registries.value("digests", p.digestType)),
	    proposed: data.registries.denies(p).length === 0 ? "accept" : "deny",
	    seen: whereSeen(data, p).map((s) => ({ tld: s.tld, first: s.first,
		last: s.last, delegations: s.delegations,
		proof: proofJson(s, proofs.get(s.tld)) })) };
}

export function oneValueJson(data: Data, v: Value): unknown {
	return { ...about, ...valueJson(v),
	    registriesSayAccepted: speakOf(data, v, "accepts"),
	    registriesSayNoLonger: speakOf(data, v, "refuses"), seen: data.sightings.filter((s) =>
	    (v.which === "algorithms" ? s.algorithm : s.digestType) ===
	    v.value) };
}
