#!/bin/sh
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
# Tests for the collector, container/collect, results and zone.awk, on
# made-up zones, with stand-ins for curl and kdig. TAP output.
#
# usage: [SH=shell] [AWK=awk] sh tests/run-tests.sh

set -u
LC_ALL=C
export LC_ALL

cd "${0%/*}/.." || exit 2
top=$(pwd)
sh=${SH:-sh}
AWK=${AWK:-awk}
export AWK

tmp=$(mktemp -d "${TMPDIR:-/tmp}/matuku.XXXXXXXXXX") || exit 2
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

n=0
failed=0

# is GOT WANTED NAME
is()
{
  n=$((n + 1))
  if [ "$1" = "$2" ]
  then
    echo "ok $n - $3"
  else
    failed=$((failed + 1))
    echo "not ok $n - $3"
    printf '%s\n' "$1" | sed 's/^/# got:    /'
    printf '%s\n' "$2" | sed 's/^/# wanted: /'
  fi
}

# count ZONE: what zone.awk prints for the zone on standard input, with
# the pairs, which come in any order, sorted.
count()
{
  $AWK -v zone="$1" -f container/zone.awk >"$tmp/counted" || echo "awk failed"
  grep -v -e '^pair' -e '^names' "$tmp/counted"
  grep '^pair' "$tmp/counted" | sort
}

# value KEY: that key's value in the last count.
value()
{
  $AWK -v key="$1" -F '\t' '$1 == key { print $2 }' "$tmp/counted"
}

# record OWNER TYPE RDATA
record()
{
  printf '%s\t86400\tin\t%s\t%s\n' "$1" "$2" "$3"
}

soa()
{
  record "$1" soa "a.nic.$1 hostmaster.nic.$1 2026122500 1800 900 604800 86400"
}

digest=0123456789abcdef

# A signed TLD. dup has two DS records with one pair, and one with
# another.
zone()
{
  soa example.
  record example. dnskey '257 3 13 AAAA'
  record example. ns a.nic.example.
  record example. ns b.nic.example.
  record a.nic.example. a 192.0.2.1
  record bare.example. ns ns1.bare.example.
  record dup.example. ds "1 8 2 $digest"
  record dup.example. ds "2 8 2 $digest"
  record dup.example. ds "2 13 2 $digest"
  record dup.example. ns ns1.example.net.
  record dup.example. ns ns2.example.net.
  record dup.example. rrsig 'ds 13 2 86400 20270101000000 20261220000000 1 example. AAAA'
  record one.example. ds "3 13 4 $digest"
  record one.example. ns ns1.example.net.
  record two.example. ds "4 13 2 $digest"
  record two.example. ns ns1.example.net.
}

{ zone; soa example.; } >"$tmp/example"
lines=$(wc -l <"$tmp/example" | tr -d ' ')
bytes=$(wc -c <"$tmp/example" | tr -d ' ')
is "$(count example <"$tmp/example")" "$(
  printf 'lines\t%s\nbytes\t%s\nodd_lines\t0\nodd_ds\t0\n' "$lines" "$bytes"
  printf 'descents\t0\nfirst_soa\t1\nlast_soa\t1\nserial\t2026122500\n'
  printf 'delegations\t4\nsigned\t3\n'
  printf 'pair\t13\t2\t2\npair\t13\t4\t1\npair\t8\t2\t1\n'
)" 'a zone is counted'

tr '[:lower:]' '[:upper:]' <"$tmp/example" | count example >/dev/null
is "$(value delegations) $(value signed) $(value first_soa)" '4 3 1' \
    'a zone in capitals is counted the same'

# dup.example has both of the pairs with algorithm 8.
for case in cat 'tr [:lower:] [:upper:]'
do
  $case <"$tmp/example" | $AWK -v zone=example \
      -v below='one.other Dup.Example example one.exampl' -f container/zone.awk \
      >"$tmp/counted"
  is "$(value delegations) $(value signed) $(grep -c '^pair.*8	2' "$tmp/counted") $(
      grep -ci 'dup\.example' "$tmp/counted")" \
      '3 2 0 0' "a zone below that names are registered in is not counted ($case)"
done

zone | count example >/dev/null
is "$(value first_soa) $(value last_soa)" '1 0' \
    'a zone with no SOA at the end says so'

{ zone; soa example. | sed s/2026122500/2026122501/; } | count example >/dev/null
is "$(value last_soa)" 0 'a last SOA with another serial does not count'
is "$(value last) $(value soas) $(value lines_after) $(value last_serial)" \
    'SOA 2 0 2026122501' 'and its serial is given'

# How a zone ends, if not with its SOA. The one line that is added:
# what the last line is said to be.
while IFS='|' read -r line is
do
  { zone; soa example.; printf '%b\n' "$line"; } | count example >"$tmp/ending"
  is "$(value last) $(value soas) $(value lines_after) $(value last_serial)" \
      "$is 2 1 " "a last line that is $is is said to be"
  is "$(grep -c 'secret' "$tmp/ending")" 0 'and nothing of it is printed'
done <<'EOF'
|empty
; secret|comment
secret.example.\t60\tin|odd
secret.example.\t60\tin\tsecret.\tx|odd
secret.example.\t60\tin\trrsig\tsoa 13 1 60 1 1 1 example. AAAA|RRSIG
EOF

{ soa other.; zone; soa other.; } | count example >/dev/null
is "$(value first_soa) $(value last_soa)" '0 0' \
    "another zone's SOA does not count"

{
  soa example.
  echo '; a comment'
  echo ''
  echo '$TTL 86400'
  printf 'short.example.\tin\tns\tns1.example.net.\n'
  soa example.
} | count example >/dev/null
is "$(value odd_lines) $(value delegations)" '4 0' \
    'lines not in the format are counted as odd, and nothing else'

{
  soa example.
  record a.example. ds "1 256 2 $digest"
  record b.example. ds "1 8 x $digest"
  record c.example. ds '1 8 2'
  record d.example. ds "1 008 02 $digest"
  record e.example. ds "1 8 2 $digest"
} | count example >"$tmp/odd"
is "$(value odd_ds) $(value signed) $(grep -c '^pair' "$tmp/odd") $(
    grep '^pair' "$tmp/odd" | tr '\t' ' ')" '3 2 1 pair 8 2 2' \
    'DS records that make no sense are not counted as pairs'

{ soa example.; record b.example. ns n.; record a.example. ns n.; } |
    count example >/dev/null
is "$(value descents)" 1 'an owner out of order is noticed'

: | count example >/dev/null
is "$(value lines) $(value first_soa) $(value delegations) $(value last)" \
    '0 0 0 ' 'an empty file has nothing in it'

is "$(count example <"$tmp/example" | grep -c 'example')" 0 \
    'no name is printed but those to look up'
is "$(grep '^names' "$tmp/counted" | sort | tr '\t' ' ')" \
    'names 13 2 dup.example. two.example.
names 13 4 one.example.
names 8 2 dup.example.' 'each pair has names to look up'

{
  soa example.
  for i in 1 2 3 4 5 6 7 8 9
  do
    record "$i.example." ds "1 8 2 $digest"
  done
} | count example >/dev/null
is "$(grep '^names' "$tmp/counted" | wc -w | tr -d ' ')" 11 \
    'and no more than eight'

# collect, from start to finish.

SERVE=$tmp/serve
MATUKU_OUT=$tmp/out
MATUKU_IDLE=0
export SERVE MATUKU_OUT MATUKU_IDLE
mkdir "$SERVE" "$MATUKU_OUT"

gzip -c <"$tmp/example" >"$SERVE/example.zone.gz"
gzip -c <"$tmp/example" | dd bs=100 count=1 2>/dev/null >"$SERVE/cut.zone.gz"
cp "$SERVE/example.zone.gz" "$SERVE/dropped.zone.gz"
echo 18 >"$SERVE/dropped.zone.exit"

is "$($sh container/results)" '' 'there are no results before the first'

base=https://czds.example/czds/downloads
before=$(date +%s)
PATH=$top/tests/stubs:$PATH TOKEN=abc.DEF-123 \
    ZONES_0="example=$base/example.zone missing=$base/missing.zone" \
    ZONES_1="cut=$base/cut.zone ../evil=$base/example.zone" \
    ZONES_2="dropped=$base/dropped.zone" \
    ZONES_4="unread=$base/example.zone" $sh container/collect 2>"$tmp/errors"
is "$?" 0 'collect succeeds'
is "$(cat "$tmp/errors")" 'collect: a zone name that is not a TLD' \
    'a zone name that is not a TLD is refused'

$sh container/results >"$tmp/results"
is "$(tail -n 1 "$tmp/results")" 'done' 'the results end with done'
is "$(grep -c '^cpu	[0-9].*m.*s [0-9].*s$' "$tmp/results")" 1 \
    'the results say how much CPU was used'
is "$(grep '^end' "$tmp/results" | cut -f 2 | sort | tr '\n' ' ')" \
    'cut dropped example missing ' 'every zone has a whole result'

# result ZONE KEY
result()
{
  $AWK -F '\t' -v zone="$1" -v key="$2" '
    $1 == "zone" { on = $2 == zone }
    on && $1 == key { print $2 }' "$tmp/results"
}

is "$(result example curl) $(result example gzip) $(result example awk) $(
    result example http) $(result example delegations)" '0 0 0 200 4' \
    'a zone read whole says so'
after=$(date +%s)
is "$(expr "$(result example started)" '>=' "$before") $(
    expr "$(result dropped started)" '<=' "$after")" '1 1' \
    'a result says when its download began'
whole=$(($(grep -n '^end	missing' "$tmp/results" | cut -d : -f 1)))
is "$($sh container/results "$whole")" \
    "$(tail -n +$((whole + 1)) "$tmp/results")" \
    'results already taken in are left out'
is "$(result example modified)" 'Fri, 25 Dec 2026 00:10:00 GMT' \
    "the file's date is kept, without its carriage return"
is "$(result missing curl) $(result missing http)" '22 404' \
    'a zone that cannot be had says why'
is "$(result missing gzip | sed 's/^[1-9][0-9]*$/bad/')" bad \
    'nothing is not a gzip file'
is "$(result cut curl) $(result cut gzip | sed 's/^[1-9][0-9]*$/bad/')" \
    '0 bad' 'a gzip file cut short is noticed'
is "$(result dropped curl) $(result dropped gzip)" '18 0' \
    'a transfer that failed is noticed even if its bytes unpack'

is "$(cat "$SERVE/config")" 'header = "Authorization: Bearer abc.DEF-123"' \
    'the token reaches curl on standard input'
is "$(grep -c abc.DEF-123 "$SERVE/args"; cat "$SERVE/leaked" 2>/dev/null)" 0 \
    'the token is not in arguments or the environment'
is "$(ls "$MATUKU_OUT" | tr '\n' ' ')" \
    'done results ' \
    'nothing else is left behind'
is "$(cat "$MATUKU_OUT"/* | grep -v '^names' | grep -c 'example\.')" 0 \
    'no name is written but those to look up'

PATH=$top/tests/stubs:$PATH TOKEN='abc"
url = "x' ZONES_0="example=$base/example.zone" \
    $sh container/collect 2>"$tmp/errors"
is "$? $(cat "$tmp/errors")" '1 collect: the token has characters no token has' \
    'a token that could change what curl does is refused'

PATH=$top/tests/stubs:$PATH ZONES_0="example=$base/example.zone" \
    $sh container/collect 2>"$tmp/errors"
is "$? $(cat "$tmp/errors")" '1 collect: no token for the zones from CZDS' \
    'zones from CZDS need a token'

# Zone transfers.

{ zone; soa example.; } >"$SERVE/example@192.0.2.2"
cp "$SERVE/example@192.0.2.2" "$SERVE/broken@192.0.2.1"
soa short. >"$SERVE/short@192.0.2.1"
record one.short. ns ns1.example.net. >>"$SERVE/short@192.0.2.1"
{ cat "$SERVE/short@192.0.2.1"; soa short.; } >"$SERVE/short@192.0.2.2"
zone >"$SERVE/broken@192.0.2.1"
echo 1 >"$SERVE/broken@192.0.2.1.exit"
{ soa ch.; record one.ch. ns ns1.example.net.; soa ch.; } >"$SERVE/ch@192.0.2.1"
{
  soa .
  record . ns a.root-servers.net.
  record example. ns ns.example.
  record example. ds "1 13 2 $digest"
  soa .
} >"$SERVE/.@192.0.2.1"

PATH=$top/tests/stubs:$PATH TRANSFERS='.|192.0.2.1| ch|192.0.2.1|' \
    $sh container/collect 2>"$tmp/errors"
is "$? $(cat "$tmp/errors")" '0 ' 'transfers alone need no token'
$sh container/results >"$tmp/results"
is "$(grep '^end' "$tmp/results") $(result . kdig) $(tail -n 1 "$tmp/results")" \
    "$(printf 'end\t.\nend\tch 0 done')" 'transfers alone are read'
is "$(result ch kdig) $(result ch delegations)" '0 1' \
    'ch is a zone, not the class CHAOS'

PATH=$top/tests/stubs:$PATH TOKEN=abc ZONES_0="example=$base/example.zone" \
    BELOW='bare.example two.example' TRANSFERS='.|192.0.2.1| example|192.0.2.1,192.0.2.2|hmac-sha512:k:c2VjcmV0
broken|192.0.2.1| none|192.0.2.1,192.0.2.3| short|192.0.2.1,192.0.2.2| ../x|192.0.2.1| a|-k;x|' \
    $sh container/collect 2>"$tmp/errors"
is "$?" 0 'collect with transfers succeeds'
$sh container/results >"$tmp/results"
is "$(grep '^end' "$tmp/results" | cut -f 2 | tr '\n' ' ')" \
    'example . example broken none short ' "transfers come after CZDS's zones"
is "$(cat "$tmp/errors")" 'collect: a zone name that is not a TLD
collect: a server that is not a name or an address' \
    'transfers that make no sense are refused'
is "$(result . kdig) $(result . delegations) $(result . signed) $(
    result . first_soa) $(result . last_soa) $(result . curl)" '0 1 1 1 1 ' \
    'the root zone is read, and is not its own delegation'
is "$(result example kdig) $(result example delegations | tail -n 1)" '0 2' \
    'the second server is asked if the first fails'
is "$(result example delegations | tr '\n' ' ')" '2 2 ' \
    'the zones below are left out, however the zone is read'
is "$(result short kdig) $(result short last_soa)" '0 1' \
    'the second server is asked if the first stops short without failing'
is "$(result broken kdig) $(result none kdig)" '1 1' \
    'a transfer that fails says so'
is "$(cat "$SERVE/key")" 'hmac-sha512:k:c2VjcmV0' 'the key reaches kdig in a file'
is "$(grep -c c2VjcmV0 "$SERVE/kdig-args"; grep -c -e '-k' "$SERVE/kdig-args"
    cat "$SERVE/leaked" 2>/dev/null)" "$(printf '0\n2')" \
    'the key is not in arguments or the environment, nor used for other zones'
is "$(ls "$MATUKU_OUT" | tr '\n' ' ')" 'done results ' \
    'the key is not left behind'

echo "1..$n"
[ "$failed" -eq 0 ]
