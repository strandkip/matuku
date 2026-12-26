#
# Copyright (c) 2026 Joe Abley
#
# Permission to use, copy, modify, and distribute this software for any
# purpose with or without fee is hereby granted, provided that the above
# copyright notice and this permission notice appear in all copies.
#
# THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
# WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
# MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
# ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
# WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
# ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
# OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
#
# Where any part of this software is not protected by copyright, the
# author claims no rights in it, and anyone may use, copy, modify and
# distribute it for any purpose without restriction. The disclaimer
# above applies to it too.
#
# zone.awk: count a TLD zone's delegations, and those whose DS records
# use each pair of algorithm and digest type.
#
# usage: awk -v zone=com [-v below='med.pro org.ee'] -f zone.awk <com.zone
# The root zone is zone=. The names in below are zones below a TLD in which
# names are registered. Their own NS and DS records are a registry's doing,
# and no sign of what it accepts from others, so they are not counted.
#
# The input is one record a line with every field present, as in CZDS's
# files and as kdig prints: owner, TTL, class, type, RDATA. All the records of one
# owner and type come together. The output is lines of
# "key<TAB>value"; "pair<TAB>algorithm<TAB>digest type<TAB>count"; and
# "names<TAB>algorithm<TAB>digest type", then up to eight names with that
# pair, for the Worker to look up in the DNS and forget. No other name is
# printed.
#
# Three keys say whether the file is as described, so that the counts
# can be believed: odd_lines, lines not in that form; odd_ds, DS records
# that make no sense; and descents, lines whose owner sorts before the
# one above, which should be none if the file is in plain text order (the
# zone's own name, at the top and perhaps the end, is left out).
# first_soa and last_soa say whether the first and last lines are the
# zone's own SOA, with the same serial; a file cut short has no last
# one, if the registry puts one there. For a file that ends some other way,
# last is what its last line is: a record's type, or "empty", "comment" or
# "odd"; soas is how many SOAs of the zone's own the file has; lines_after is
# how many lines come after the last of them; and last_serial is its serial,
# if it is the last line and that is not the first one's.

function isoctet(s)
{
	return s ~ /^[0-9]+$/ && length(s) <= 3 && s + 0 <= 255
}

BEGIN {
	apex = zone == "." ? "." : zone "."
	n = split(tolower(below), list, " ")
	for (i = 1; i <= n; i++)
		if (substr(list[i], length(list[i]) - length(zone)) == "." zone) {
			skip[list[i] "."] = 1
			skipping = 1
		}
}

{
	bytes += length($0) + 1
	last_is_soa = 0
}

NF < 5 || ($3 != "IN" && $3 != "in") || $2 !~ /^[0-9]+$/ {
	odd_lines++
	type = NF == 0 ? "empty" : $1 ~ /^;/ ? "comment" : "odd"
	next
}

# The empty string makes owner a string, whatever it looks like.
{
	owner = $1 ""
	if (owner != apex) {
		if (owner < previous)
			descents++
		previous = owner
	}
	type = $4
}

# These go before a DS is looked at: what is not counted is not checked.
skipping && type ~ /^(NS|ns|DS|ds)$/ && (tolower(owner) in skip) {
	next
}

type == "NS" || type == "ns" {
	if (owner != ns_owner) {
		ns_owner = owner
		if (tolower(owner) != apex)
			delegations++
	}
	next
}

type == "DS" || type == "ds" {
	if (!isoctet($6) || !isoctet($7) || $8 !~ /^[0-9A-Fa-f]+$/) {
		odd_ds++
		next
	}
	if (owner != ds_owner) {
		ds_owner = owner
		signed++
	}
	# A delegation with several DS records using a pair counts once.
	pair = ($6 + 0) "\t" ($7 + 0)
	if (seen[pair] != owner) {
		seen[pair] = owner
		if (++count[pair] <= 8)
			names[pair] = names[pair] "\t" owner
	}
	next
}

type == "SOA" || type == "soa" {
	if (tolower(owner) != apex)
		next
	soas++
	soa_at = NR
	if (NR == 1) {
		first_soa = 1
		serial = $7
	} else if ($7 == serial)
		last_is_soa = 1
	else
		last_serial = $7
}

END {
	# printf's %.0f, since a count may not fit in 32 bits.
	printf "lines\t%.0f\n", NR
	printf "bytes\t%.0f\n", bytes
	printf "odd_lines\t%.0f\n", odd_lines
	printf "odd_ds\t%.0f\n", odd_ds
	printf "descents\t%.0f\n", descents
	printf "first_soa\t%d\n", first_soa
	printf "last_soa\t%d\n", last_is_soa
	if (serial ~ /^[0-9]+$/)
		printf "serial\t%s\n", serial
	if (NR > 0 && !last_is_soa) {
		if (type !~ /^(empty|comment|odd)$/)
			type = type ~ /^[A-Za-z0-9]+$/ ? toupper(type) : "odd"
		printf "last\t%s\n", type
		printf "soas\t%.0f\n", soas
		if (soas > 0)
			printf "lines_after\t%.0f\n", NR - soa_at
		if (soa_at == NR && last_serial ~ /^[0-9]+$/)
			printf "last_serial\t%s\n", last_serial
	}
	printf "delegations\t%.0f\n", delegations
	printf "signed\t%.0f\n", signed
	for (pair in count) {
		printf "pair\t%s\t%.0f\n", pair, count[pair]
		printf "names\t%s%s\n", pair, names[pair]
	}
}
