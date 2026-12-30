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
 * IANA's registries of DNSSEC algorithm numbers and DS digest types: the
 * names, the references and the requirement levels that the pages show
 * beside what is observed. They change, so they are fetched, not written
 * down here, and each version is kept. Those of IP addresses say which RIR
 * runs a reverse zone (decision 0009).
 */

import { kid, kids, parseXml, XmlError, type Element } from "./xml.ts";

export type Which = "algorithms" | "digests";

export const REGISTRIES: Record<Which, { url: string; table: string }> = {
	algorithms: {
		url: "https://www.iana.org/assignments/dns-sec-alg-numbers/dns-sec-alg-numbers.xml",
		table: "dns-sec-alg-numbers-1",
	},
	digests: {
		url: "https://www.iana.org/assignments/ds-rr-types/ds-rr-types.xml",
		table: "ds-rr-types-1",
	},
};

/*
 * Why a registry should deny a value, by the rules of section 5.2 of
 * draft-jabley-regext-allowable-dnssec-parameters-03. An algorithm is
 * accepted only if:
 * - its "Zone Signing" is "Y" ("not-for-zone-signing" if not); and
 * - its "Use for DNSSEC Validation" is not "MUST NOT"
 *   ("must-not-validate").
 * A digest type is accepted only if "Use for DNSSEC Delegation" and "Use
 * for DNSSEC Validation" both have a requirement level ("no-level") and
 * neither is "MUST NOT" ("must-not-delegate", "must-not-validate").
 *
 * The site follows the draft exactly, since showing how its rules meet
 * what registries do is what the site is for. So these are its rules and
 * no others: algorithms that MUST NOT be used for signing but are still
 * validated are accepted. When the draft changes, change this, and name
 * the new revision here.
 */
export type Reason = "not-for-zone-signing" | "must-not-validate" |
    "must-not-delegate" | "no-level";

export interface Entry {
	from: number;
	to: number;
	description: string;
	mnemonic: string | null;
	// The "Use for" columns, signing or delegation and then validation,
	// as IANA has them: "MUST NOT", "MAY" and so on, or null if blank.
	use: string | null;
	validate: string | null;
	// Every reason to deny it. It is to be accepted if there is none.
	deny: Reason[];
	references: { type: string; data: string }[];
}

export interface Registry {
	// The registry's own date for its last change.
	updated: string;
	entries: Entry[];
}

export class IanaError extends Error {
}

// The requirement levels of RFC 2119, as RFC 9904 uses them. Another is
// refused, so that a new one is seen rather than passed over.
const LEVELS = new Set(["MUST", "MUST NOT", "RECOMMENDED",
    "NOT RECOMMENDED", "MAY"]);

export function parseRegistry(which: Which, xml: string): Registry {
	const root = rootOf(which, xml);
	const updated = updatedOf(which, root);
	const table = kids(root, "registry").find(
	    (r) => r.attrs.id === REGISTRIES[which].table);
	if (table === undefined)
		throw new IanaError(`${which}: no table`);
	const entries = kids(table, "record").map((r) => entry(which, r));

	// Every value has one entry, from 0 to 255, in order.
	let next = 0;
	for (const e of entries) {
		if (e.from !== next || e.to < e.from)
			throw new IanaError(`${which}: no one entry for ${next}`);
		next = e.to + 1;
	}
	if (next !== 256)
		throw new IanaError(`${which}: no one entry for ${next}`);
	return { updated, entries };
}

function rootOf(which: string, xml: string): Element {
	try {
		return parseXml(xml);
	} catch (e) {
		if (e instanceof XmlError)
			throw new IanaError(`${which}: ${e.message}`);
		throw e;
	}
}

function updatedOf(which: string, root: Element): string {
	const updated = words(root, "updated");
	if (updated === null || !/^\d{4}-\d\d-\d\d$/.test(updated))
		throw new IanaError(`${which}: no date`);
	return updated;
}

// Every TLD in the root zone, as IANA lists them: a comment with the zone's
// serial, and then a name a line, in capitals.
export const TLD_LIST = "https://data.iana.org/TLD/tlds-alpha-by-domain.txt";
// There were 1,435 in December 2026, so a list this short is not whole.
const FEWEST_TLDS = 1000;

export function parseTlds(list: string): string[] {
	const [first, ...names] = list.trimEnd().split(/\r?\n/);
	if (!/^# Version \d{10}, Last Updated /.test(first!))
		throw new IanaError("TLDs: no version");
	const tlds = names.map((n) => n.toLowerCase());
	if (!tlds.every((t) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(t)))
		throw new IanaError("TLDs: a line that is not a TLD");
	if (new Set(tlds).size !== tlds.length || tlds.length < FEWEST_TLDS)
		throw new IanaError(`TLDs: ${tlds.length} is not all of them`);
	return tlds;
}

// Who has which addresses. IANA delegates a reverse zone to whoever has them.
export type Family = "ipv4" | "ipv6";

export const ADDRESSES: Record<Family, { url: string; who: string }> = {
	ipv4: {
		url: "https://www.iana.org/assignments/ipv4-address-space/ipv4-address-space.xml",
		who: "designation",
	},
	ipv6: {
		url: "https://www.iana.org/assignments/ipv6-unicast-address-assignments/ipv6-unicast-address-assignments.xml",
		who: "description",
	},
};

const RIRS = ["AFRINIC", "APNIC", "ARIN", "LACNIC", "RIPE NCC"];

// Addresses that an RIR has.
export interface Block {
	family: Family;
	// Its prefix in binary, like "00000001" for 1/8.
	bits: string;
	by: string;
}

export interface Blocks {
	updated: string;
	blocks: Block[];
}

// Only the blocks that are an RIR's.
export function parseBlocks(family: Family, xml: string): Blocks {
	const root = rootOf(family, xml);
	const blocks: Block[] = [];
	for (const r of kids(root, "record")) {
		const prefix = words(r, "prefix");
		const bits = prefix === null ? null : bitsOf(family, prefix);
		if (bits === null)
			throw new IanaError(`${family}: a record without a prefix`);
		// Old blocks that an RIR looks after are "Administered by" it.
		const by = words(r, ADDRESSES[family].who)
		    ?.replace(/^Administered by /, "");
		if (by !== undefined && RIRS.includes(by))
			blocks.push({ family, bits, by });
	}
	if (!RIRS.every((r) => blocks.some((b) => b.by === r)))
		throw new IanaError(`${family}: an RIR has nothing`);
	return { updated: updatedOf(family, root), blocks };
}

// "001/8" or "2001:600::/23" in binary, or null.
function bitsOf(family: Family, prefix: string): string | null {
	const m = (family === "ipv4" ? /^(\d{1,3})\/(8)$/ :
	    /^((?:[0-9a-f]{1,4}:){1,7}):\/(\d{1,3})$/i).exec(prefix);
	if (m === null)
		return null;
	const [groups, base, width] = family === "ipv4" ?
	    [[m[1]!], 10, 8] as const :
	    [m[1]!.split(":").filter((g) => g !== ""), 16, 16] as const;
	return groups.map((g) => parseInt(g, base).toString(2)
	    .padStart(width, "0")).join("").padEnd(128, "0")
	    .slice(0, Number(m[2]));
}

// The RIR with all of a reverse zone's addresses, or null.
export function rirOf(blocks: Block[], zone: string): string | null {
	const m = /^(.+)\.(in-addr|ip6)\.arpa$/.exec(zone);
	if (m === null)
		return null;
	const family = m[2] === "ip6" ? "ipv6" : "ipv4";
	const [label, base, width] = family === "ipv6" ?
	    [/^[0-9a-f]$/, 16, 4] as const :
	    [/^(0|[1-9]\d{0,2})$/, 10, 8] as const;
	const labels = m[1]!.split(".").reverse();
	if (!labels.every((l) => label.test(l)))
		return null;
	const bits = labels.map((l) => parseInt(l, base).toString(2)
	    .padStart(width, "0")).join("");
	return blocks.find((b) => b.family === family &&
	    bits.startsWith(b.bits))?.by ?? null;
}

// The entry for a value from 0 to 255.
export function lookup(registry: Registry, value: number): Entry {
	const found = registry.entries.find(
	    (e) => e.from <= value && value <= e.to);
	if (found === undefined)
		throw new RangeError(`${value} is not an octet`);
	return found;
}

function entry(which: Which, record: Element): Entry {
	const value = words(record, which === "algorithms" ? "number" : "value");
	const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(value ?? "");
	const description = words(record, "description");
	if (m === null || description === null)
		throw new IanaError(`${which}: a record without a value or name`);
	const use = level(which, record,
	    which === "algorithms" ? "usesigning" : "usedeleg");
	const validate = level(which, record, "usevalid");

	const deny: Reason[] = [];
	if (which === "algorithms") {
		if (words(record, "signing") !== "Y")
			deny.push("not-for-zone-signing");
	} else {
		if (use === null || validate === null)
			deny.push("no-level");
		if (use === "MUST NOT")
			deny.push("must-not-delegate");
	}
	if (validate === "MUST NOT")
		deny.push("must-not-validate");

	return {
		from: Number(m[1]), to: Number(m[2] ?? m[1]), description,
		mnemonic: words(record, "mnemonic"), use, validate, deny,
		references: kids(record, "xref")
		    .filter((x) => x.attrs.type !== "text")
		    .map((x) => ({ type: x.attrs.type ?? "",
			data: x.attrs.data ?? "" })),
	};
}

function level(which: Which, record: Element, column: string): string | null {
	const s = words(record, column);
	if (s !== null && !LEVELS.has(s))
		throw new IanaError(`${which}: an unknown requirement level`);
	return s;
}

// The text of a child element, or null if it is blank or not there.
function words(el: Element, name: string): string | null {
	const text = (kid(el, name)?.children ?? [])
	    .filter((c) => typeof c === "string").join("")
	    .replace(/\s+/g, " ").trim();
	return text === "" ? null : text;
}
